import { SakooCloudClient } from "@sakoocloud/sdk";
import type { Settings } from "./settings.js";

/** Plain path segments only: no dots, percent signs, backslashes, queries, or absolute URLs. */
const SAFE_PATH = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;

interface OutgoingRequest {
  url?: string;
  baseURL?: string;
  signal?: unknown;
  maxRedirects?: number;
  maxContentLength?: number;
  maxBodyLength?: number;
  proxy?: unknown;
}

interface HttpPlane {
  interceptors: { request: { use: (onRequest: (request: OutgoingRequest) => OutgoingRequest) => unknown } };
}

type ClientSettings = Pick<Settings, "apiUrl" | "upstreamTimeoutMs" | "maxUpstreamBytes">;

/**
 * An SDK client for one key that can only reach the configured API: no redirects, no proxy, bounded time and size.
 * `signal` ends its requests together with the incoming one.
 */
export function createApiClient(key: string, settings: ClientSettings, signal?: AbortSignal): SakooCloudClient {
  const { apiUrl, upstreamTimeoutMs, maxUpstreamBytes } = settings;
  const client = new SakooCloudClient({ apiUrl, accountUrl: apiUrl, token: key, requestTimeoutMs: upstreamTimeoutMs });

  const restrict = (request: OutgoingRequest): OutgoingRequest => {
    assertAllowedTarget(request, apiUrl);
    const deadline = AbortSignal.timeout(upstreamTimeoutMs);
    request.signal = signal ? AbortSignal.any([signal, deadline]) : deadline;
    request.maxRedirects = 0;
    request.maxContentLength = maxUpstreamBytes;
    request.proxy = false;
    return request;
  };
  for (const plane of ["http", "account"]) httpPlane(client, plane).interceptors.request.use(restrict);
  return client;
}

export function assertAllowedTarget({ url, baseURL }: OutgoingRequest, apiUrl: string): void {
  if (baseURL !== apiUrl || url === undefined || !SAFE_PATH.test(url) || url.split("/").includes("internal")) {
    throw new Error("Refused an upstream path.");
  }
}

// The SDK has no option for these limits. Reading its HTTP instances by name fails loudly when the SDK changes,
// and the server builds one client at start, so such a change can never go live unprotected.
function httpPlane(client: SakooCloudClient, name: string): HttpPlane {
  const plane: unknown = Reflect.get(client, name);
  if (!isHttpPlane(plane)) throw new Error("This version of @sakoocloud/sdk cannot be restricted.");
  return plane;
}

function isHttpPlane(value: unknown): value is HttpPlane {
  if (typeof value !== "function" || !("interceptors" in value)) return false;
  const { interceptors } = value;
  if (typeof interceptors !== "object" || interceptors === null || !("request" in interceptors)) return false;
  const { request } = interceptors;
  return typeof request === "object" && request !== null && "use" in request && typeof request.use === "function";
}
