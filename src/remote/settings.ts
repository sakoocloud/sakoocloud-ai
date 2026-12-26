export interface Settings {
  port: number;
  /** The only API the server ever talks to, with its /v1 suffix. */
  apiUrl: string;
  allowedOrigins: ReadonlySet<string>;
  /** Proxies in front of the server that append to X-Forwarded-For; 0 = the header is ignored. */
  trustedProxyHops: number;
  addressRequestsPerMinute: number;
  keyRequestsPerMinute: number;
  concurrentRequestsPerKey: number;
  maxBodyBytes: number;
  maxUpstreamBytes: number;
  headersTimeoutMs: number;
  bodyTimeoutMs: number;
  requestTimeoutMs: number;
  upstreamTimeoutMs: number;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Reads and checks the whole configuration, so a bad value stops the start instead of a request. */
export function loadSettings(env: Record<string, string | undefined>): Settings {
  const problems: string[] = [];

  const integer = (name: string, fallback: number, min: number, max: number): number => {
    const raw = env[name];
    if (raw === undefined || raw === "") return fallback;
    const value = Number(raw);
    if (/^\d+$/.test(raw) && value >= min && value <= max) return value;
    problems.push(`${name} must be a whole number from ${min} to ${max}.`);
    return fallback;
  };

  const settings: Settings = {
    port: integer("PORT", 8080, 1, 65_535),
    apiUrl: parseApiUrl(env.SAKOOCLOUD_API_URL || "https://api.sakoocloud.ir", problems),
    allowedOrigins: parseOrigins(env.MCP_ALLOWED_ORIGINS ?? "", problems),
    trustedProxyHops: integer("MCP_TRUSTED_PROXY_HOPS", 0, 0, 10),
    addressRequestsPerMinute: integer("MCP_ADDRESS_REQUESTS_PER_MINUTE", 300, 1, 100_000),
    keyRequestsPerMinute: integer("MCP_KEY_REQUESTS_PER_MINUTE", 120, 1, 100_000),
    concurrentRequestsPerKey: integer("MCP_KEY_CONCURRENT_REQUESTS", 8, 1, 1000),
    maxBodyBytes: 256 * 1024,
    maxUpstreamBytes: integer("MCP_MAX_UPSTREAM_BYTES", 10 * 1024 * 1024, 1024, 100 * 1024 * 1024),
    headersTimeoutMs: 10_000,
    bodyTimeoutMs: 10_000,
    requestTimeoutMs: integer("MCP_REQUEST_TIMEOUT_MS", 30_000, 10_000, 120_000),
    upstreamTimeoutMs: integer("MCP_UPSTREAM_TIMEOUT_MS", 10_000, 100, 60_000),
  };

  if (problems.length > 0) throw new Error(`Invalid configuration:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  return settings;
}

function parseApiUrl(raw: string, problems: string[]): string {
  const url = URL.canParse(raw) ? new URL(raw) : null;
  // A name without a dot is a neighbour on the private network (a cluster service); no public site has one.
  const isPrivateHost = url !== null && (LOOPBACK_HOSTS.has(url.hostname) || !/[.:]/.test(url.hostname));
  const isSecure = url?.protocol === "https:" || (url?.protocol === "http:" && isPrivateHost);
  if (!url || !isSecure || url.username || url.password || url.search || url.hash || !/^\/(v1\/?)?$/.test(url.pathname)) {
    problems.push("SAKOOCLOUD_API_URL must be an https:// address without a path, query or credentials (http:// only for localhost or a cluster service name).");
    return "";
  }
  return `${url.origin}/v1`;
}

function parseOrigins(raw: string, problems: string[]): ReadonlySet<string> {
  const origins = raw.split(",").map((origin) => origin.trim()).filter(Boolean);
  if (origins.some((origin) => !/^https?:/.test(origin) || !URL.canParse(origin) || new URL(origin).origin !== origin)) {
    problems.push("MCP_ALLOWED_ORIGINS must be a comma-separated list of origins such as https://example.com, without a path.");
  }
  return new Set(origins);
}
