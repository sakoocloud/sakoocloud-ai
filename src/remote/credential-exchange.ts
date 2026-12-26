import { BoundedCache } from "./bounded-cache.js";
import type { Settings, SignInSettings } from "./settings.js";

const CREDENTIAL = /^sakoo_sk_mc_[A-Za-z0-9_-]{43}$/;
const MAX_CACHED_TOKENS = 10_000;
const MAX_ANSWER_BYTES = 16 * 1024;
/** A credential is renewed this long before its end, so no request starts with one that is about to stop. */
const RENEW_BEFORE_END_MS = 60_000;

/** What an access token stands for: the credential the API accepts, and the connection it belongs to. */
export interface ConnectionCredential {
  credential: string;
  connectionId: string;
  expiresAt: number;
}

export type ExchangeResult = { outcome: "accepted"; connection: ConnectionCredential } | { outcome: "refused" } | { outcome: "unavailable" };

interface CachedExchange {
  result: Promise<ExchangeResult>;
  usableUntil: number;
}

/** Has the account service turn access tokens into credentials, and keeps each one in memory under its token's hash. */
export class CredentialExchange {
  private readonly cache = new BoundedCache<CachedExchange>(MAX_CACHED_TOKENS);

  constructor(
    private readonly signIn: SignInSettings,
    private readonly timeoutMs: Settings["upstreamTimeoutMs"],
  ) {}

  exchange(token: string, tokenHash: string): Promise<ExchangeResult> {
    const cached = this.cache.get(tokenHash);
    if (cached && cached.usableUntil > Date.now()) return cached.result;

    // Stored while still pending, so parallel requests with one token share a single exchange.
    const entry: CachedExchange = { result: this.request(token), usableUntil: Infinity };
    this.cache.set(tokenHash, entry);
    void entry.result.then((result) => {
      entry.usableUntil = result.outcome === "accepted" ? result.connection.expiresAt - RENEW_BEFORE_END_MS : 0;
      if (entry.usableUntil <= Date.now() && this.cache.get(tokenHash) === entry) this.cache.delete(tokenHash);
    });
    return entry.result;
  }

  /** Forgets a credential the API refused, unless a newer one has taken its place. */
  async drop(tokenHash: string, credential: string): Promise<void> {
    const entry = this.cache.get(tokenHash);
    const result = await entry?.result;
    if (result?.outcome === "accepted" && result.connection.credential === credential && this.cache.get(tokenHash) === entry) {
      this.cache.delete(tokenHash);
    }
  }

  /** Never throws, and never says why it failed: the request carries the token and the internal key. */
  private async request(accessToken: string): Promise<ExchangeResult> {
    const { accountUrl, accountKey, resourceUrl } = this.signIn;
    try {
      const response = await fetch(`${accountUrl}/internal/assistants/credentials`, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", Accept: "application/json", "x-internal-key": accountKey },
        body: JSON.stringify({ accessToken, resource: resourceUrl }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return { outcome: response.status === 401 ? "refused" : "unavailable" };
      }
      const connection = readConnection(await readJson(response));
      return connection ? { outcome: "accepted", connection } : { outcome: "unavailable" };
    } catch {
      return { outcome: "unavailable" };
    }
  }
}

async function readJson(response: Response): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_ANSWER_BYTES) throw new Error("The answer is too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** The account service wraps its answers as `{ data }`. */
function readConnection(answer: unknown): ConnectionCredential | null {
  if (!isRecord(answer) || !isRecord(answer.data)) return null;
  const { credential, connectionId, expiresAt } = answer.data;
  if (typeof credential !== "string" || !CREDENTIAL.test(credential)) return null;
  if (typeof connectionId !== "string" || connectionId === "" || typeof expiresAt !== "string") return null;
  const end = Date.parse(expiresAt);
  return end > Date.now() ? { credential, connectionId, expiresAt: end } : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
