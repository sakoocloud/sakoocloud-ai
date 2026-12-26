import { createApiClient } from "./api-client.js";
import { BoundedCache } from "./bounded-cache.js";
import type { Settings } from "./settings.js";
import { readUpstreamError } from "./upstream-error.js";

const ALLOWED_TTL_MS = 60_000;
const REFUSED_TTL_MS = 5_000;
const MAX_CACHED_KEYS = 10_000;

export type IdentityResult =
  | { decision: "allowed"; permissions: ReadonlySet<string> }
  | { decision: "invalid-key" | "not-enabled" | "unavailable" };

interface CachedIdentity {
  result: Promise<IdentityResult>;
  expiresAt: number;
}

/** Asks the API who a key belongs to and what it may do, and remembers the answer for a short time under the key's hash. */
export class IdentityLookup {
  private readonly cache = new BoundedCache<CachedIdentity>(MAX_CACHED_KEYS);

  constructor(private readonly settings: Settings) {}

  find(key: string, keyHash: string): Promise<IdentityResult> {
    const cached = this.cache.get(keyHash);
    if (cached && cached.expiresAt > Date.now()) return cached.result;

    // Stored while still pending, so parallel requests with one key share a single lookup.
    const entry: CachedIdentity = { result: this.request(key), expiresAt: Infinity };
    this.cache.set(keyHash, entry);
    void entry.result.then(({ decision }) => {
      entry.expiresAt = Date.now() + (decision === "allowed" ? ALLOWED_TTL_MS : REFUSED_TTL_MS);
    });
    return entry.result;
  }

  private async request(key: string): Promise<IdentityResult> {
    try {
      // getMachineIdentity knows machine keys only; getMe asks the same route for either kind, because the client has one API.
      const identity = await createApiClient(key, this.settings).getMe();
      const isMachine = typeof identity?.machine_id === "string" && identity.machine_id !== "";
      if (!isMachine || identity.remoteMcp !== true) return { decision: "not-enabled" };
      return { decision: "allowed", permissions: readPermissions(identity.permissions) };
    } catch (error) {
      const status = readUpstreamError(error)?.status;
      if (status === 401) return { decision: "invalid-key" };
      if (status === 403) return { decision: "not-enabled" };
      return { decision: "unavailable" };
    }
  }
}

/** Anything but a list of names grants nothing. */
const readPermissions = (value: unknown): ReadonlySet<string> =>
  new Set(Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []);
