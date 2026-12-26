import { createHash } from "node:crypto";
import { CredentialExchange } from "./credential-exchange.js";
import { IdentityLookup } from "./identity-lookup.js";
import { Refusal } from "./refusal.js";
import type { Settings } from "./settings.js";
import { unauthorized } from "./sign-in.js";

const MACHINE_KEY = /^sakoo_sk_mu_[0-9a-f]{64}$/;
const ACCESS_TOKEN = /^sakoo_mcp_at_[A-Za-z0-9_-]{43}$/;

/** `connection` = a customer signed in through the browser; `machine` = a machine user's key. */
export type CallerKind = "connection" | "machine";

/** What a request carries in its Authorization header. */
export interface PresentedSecret {
  kind: CallerKind;
  secret: string;
  hash: string;
}

/** Everything the rest of the server needs to know about who is calling, whatever they sent. */
export interface Caller {
  kind: CallerKind;
  /** The secret for the API, and for nothing else. An access token is never one. */
  apiKey: string;
  /** Names the caller in limits and logs. A connection keeps it when its tokens change. */
  hash: string;
  permissions: ReadonlySet<string>;
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

export class Authenticator {
  private readonly identities: IdentityLookup;
  private readonly exchange: CredentialExchange | null;

  constructor(private readonly settings: Settings) {
    this.identities = new IdentityLookup(settings);
    this.exchange = settings.signIn && new CredentialExchange(settings.signIn, settings.upstreamTimeoutMs);
  }

  /** Accepts exactly one well-formed Authorization header. */
  read(rawHeaders: readonly string[]): PresentedSecret {
    const values = rawHeaders.filter((_, index) => index % 2 === 1 && rawHeaders[index - 1]?.toLowerCase() === "authorization");
    const secret = values.length === 1 ? /^Bearer (\S+)$/.exec(values[0] ?? "")?.[1] : undefined;
    if (secret !== undefined && MACHINE_KEY.test(secret)) return { kind: "machine", secret, hash: sha256(secret) };
    if (secret !== undefined && this.exchange && ACCESS_TOKEN.test(secret)) return { kind: "connection", secret, hash: sha256(secret) };
    throw this.refuseHeader(values.length > 0);
  }

  refuseHeader(tokenWasSent: boolean): Refusal {
    const key = "a machine user's key (sakoo_sk_mu_…) in one Authorization: Bearer header, and nowhere else.";
    return unauthorized(this.exchange ? `Sign in to SakooCloud, or send ${key}` : `Send ${key}`, this.settings.signIn, tokenWasSent);
  }

  async authenticate(presented: PresentedSecret): Promise<Caller> {
    if (presented.kind === "machine") return this.identify(presented, presented.secret, presented.hash);

    const result = (await this.exchange?.exchange(presented.secret, presented.hash)) ?? { outcome: "refused" };
    if (result.outcome === "unavailable") throw notChecked();
    if (result.outcome === "refused") throw this.refuseEnded("connection");
    return this.identify(presented, result.connection.credential, sha256(`connection:${result.connection.connectionId}`));
  }

  /** The API refused the credential of a running request: forgets it, so the next request asks the account service again. */
  async endConnection(presented: PresentedSecret, credential: string): Promise<Refusal> {
    await this.exchange?.drop(presented.hash, credential);
    return this.refuseEnded("connection");
  }

  private async identify(presented: PresentedSecret, apiKey: string, hash: string): Promise<Caller> {
    const { kind } = presented;
    const result = await this.identities.find(apiKey, sha256(apiKey));
    switch (result.decision) {
      case "allowed":
        return { kind, apiKey, hash, permissions: result.permissions };
      case "invalid-key":
        throw kind === "connection" ? await this.endConnection(presented, apiKey) : this.refuseEnded(kind);
      case "not-enabled":
        throw new Refusal(403, "The remote MCP server is not enabled for this account.");
      case "unavailable":
        throw notChecked();
    }
  }

  private refuseEnded(kind: CallerKind): Refusal {
    const message = kind === "connection" ? "The connection has ended. Sign in to SakooCloud again." : "The key is not valid.";
    return unauthorized(message, this.settings.signIn, true);
  }
}

const notChecked = () => new Refusal(503, "Access could not be checked. Try again in a moment.", { "Retry-After": "5" });
