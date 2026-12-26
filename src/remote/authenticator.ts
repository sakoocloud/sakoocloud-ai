import { createHash } from "node:crypto";
import { createApiClient } from "./api-client.js";
import type { Settings } from "./settings.js";
import { readUpstreamError } from "./upstream-error.js";

const MACHINE_KEY_HEADER = /^Bearer (sakoo_sk_mu_[0-9a-f]{64})$/;
const ALLOWED_TTL_MS = 60_000;
const REFUSED_TTL_MS = 5_000;
const MAX_CACHED_KEYS = 10_000;

export type AccessDecision = "allowed" | "invalid-key" | "not-enabled" | "unavailable";

interface CachedDecision {
  decision: Promise<AccessDecision>;
  expiresAt: number;
}

/** The key of a request that carries exactly one well-formed Authorization header, otherwise null. */
export function readMachineKey(rawHeaders: readonly string[]): string | null {
  const values = rawHeaders.filter((_, index) => index % 2 === 1 && rawHeaders[index - 1]?.toLowerCase() === "authorization");
  return values.length === 1 ? (MACHINE_KEY_HEADER.exec(values[0] ?? "")?.[1] ?? null) : null;
}

export const hashKey = (key: string): string => createHash("sha256").update(key).digest("hex");

/** Asks the API who a key belongs to, and remembers the answer for a short time under the key's hash. */
export class Authenticator {
  private readonly cache = new Map<string, CachedDecision>();

  constructor(private readonly settings: Settings) {}

  check(key: string, keyHash: string): Promise<AccessDecision> {
    const cached = this.cache.get(keyHash);
    if (cached && cached.expiresAt > Date.now()) return cached.decision;

    // Stored while still pending, so parallel requests with one key share a single lookup.
    const entry: CachedDecision = { decision: this.lookUp(key), expiresAt: Infinity };
    this.cache.delete(keyHash);
    if (this.cache.size >= MAX_CACHED_KEYS) {
      const [oldest] = this.cache.keys();
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(keyHash, entry);
    void entry.decision.then((decision) => {
      entry.expiresAt = Date.now() + (decision === "allowed" ? ALLOWED_TTL_MS : REFUSED_TTL_MS);
    });
    return entry.decision;
  }

  private async lookUp(key: string): Promise<AccessDecision> {
    try {
      const identity = await createApiClient(key, this.settings).getMachineIdentity();
      const isMachine = typeof identity?.machine_id === "string" && identity.machine_id !== "";
      return isMachine && identity.remoteMcp === true ? "allowed" : "not-enabled";
    } catch (error) {
      const status = readUpstreamError(error)?.status;
      if (status === 401) return "invalid-key";
      if (status === 403) return "not-enabled";
      return "unavailable";
    }
  }
}
