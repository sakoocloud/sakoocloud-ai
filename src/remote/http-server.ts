import { STATUS_CODES, createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isJsonContentType } from "@modelcontextprotocol/sdk/shared/mediaType.js";
import { SUPPORTED_PROTOCOL_VERSIONS } from "@modelcontextprotocol/sdk/types.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { createApiClient } from "./api-client.js";
import { Authenticator, hashKey, readMachineKey } from "./authenticator.js";
import type { AccessDecision } from "./authenticator.js";
import { clientAddress } from "./client-address.js";
import { RateLimiter } from "./rate-limiter.js";
import { JSON_RPC, Refusal, SECURITY_HEADERS, refusalBody, sendRefusal } from "./refusal.js";
import { createRemoteMcpServer } from "./remote-mcp-server.js";
import { nameMessage, writeRequestLog } from "./request-log.js";
import type { LogWriter, RequestLog } from "./request-log.js";
import { parseMessage, readBody } from "./request-message.js";
import type { Settings } from "./settings.js";

/** After the request's own deadline its work is aborted; a client that still does not take the answer is cut off. */
const CUT_OFF_GRACE_MS = 2_000;
/** Only for the log: the connection ended before there was an answer. */
const CLIENT_WENT_AWAY = 499;

export function createHttpServer(settings: Settings, writeLog: LogWriter = writeRequestLog): Server {
  createApiClient("startup-check", settings);
  const handler = new McpRequestHandler(settings);
  const busySockets = new WeakSet<Duplex>();

  const onRequest = async (req: IncomingMessage, res: ServerResponse) => {
    const startedAt = Date.now();
    const log: Pick<RequestLog, "method" | "tool" | "key"> = { method: req.method ?? "", tool: null, key: null };
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), settings.requestTimeoutMs);
    const cutOff = setTimeout(() => res.destroy(), settings.requestTimeoutMs + CUT_OFF_GRACE_MS);
    busySockets.add(req.socket);
    res.once("close", () => {
      clearTimeout(timer);
      clearTimeout(cutOff);
      deadline.abort();
      busySockets.delete(req.socket);
      const status = res.headersSent ? res.statusCode : CLIENT_WENT_AWAY;
      writeLog({ time: new Date(startedAt).toISOString(), ...log, status, durationMs: Date.now() - startedAt });
    });

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (!server.listening) res.setHeader("Connection", "close");
    try {
      if (req.url === "/healthz" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" }).end('{"status":"ok"}');
        return;
      }
      await handler.handle(req, res, log, deadline.signal);
    } catch (error) {
      sendRefusal(res, error instanceof Refusal ? error : new Refusal(500, "Internal error.", {}, JSON_RPC.internalError));
    }
  };

  const server = createServer({
    headersTimeout: settings.headersTimeoutMs,
    requestTimeout: settings.requestTimeoutMs,
    connectionsCheckingInterval: 1_000,
    // Longer than the usual idle time of a proxy, so it never reuses a connection this side is closing.
    keepAliveTimeout: 65_000,
    // Node would answer a missing Host itself, without our headers.
    requireHostHeader: false,
  });
  server.on("request", onRequest);
  server.on("checkExpectation", onRequest);
  server.on("clientError", (error: NodeJS.ErrnoException, socket) => {
    if (!socket.writable || busySockets.has(socket)) socket.destroy();
    else socket.end(rawRefusal(error.code));
  });
  return server;
}

/** Stops accepting, lets running requests finish, and cuts whatever is left after `graceMs`. */
export function stopHttpServer(server: Server, graceMs: number): Promise<void> {
  return new Promise((resolve) => {
    const sweep = setInterval(() => server.closeIdleConnections(), 100);
    const cutOff = setTimeout(() => server.closeAllConnections(), graceMs);
    server.close(() => {
      clearInterval(sweep);
      clearTimeout(cutOff);
      resolve();
    });
  });
}

class McpRequestHandler {
  private readonly authenticator: Authenticator;
  private readonly addressLimiter: RateLimiter;
  private readonly keyLimiter: RateLimiter;
  private readonly running = new Map<string, number>();

  constructor(private readonly settings: Settings) {
    this.authenticator = new Authenticator(settings);
    this.addressLimiter = new RateLimiter(settings.addressRequestsPerMinute);
    this.keyLimiter = new RateLimiter(settings.keyRequestsPerMinute);
  }

  async handle(req: IncomingMessage, res: ServerResponse, log: Pick<RequestLog, "method" | "tool" | "key">, signal: AbortSignal): Promise<void> {
    const [path, query] = splitTarget(req.url);
    if (path !== "/mcp") throw new Refusal(404, "Not found.");
    this.limitAddress(req);
    if (req.method !== "POST") throw new Refusal(405, "Only POST is supported.", { Allow: "POST" });
    this.checkOrigin(req);

    const key = query === undefined ? readMachineKey(req.rawHeaders) : null;
    if (key === null) throw unauthorized("Send a machine user's key (sakoo_sk_mu_…) in one Authorization: Bearer header, and nowhere else.");
    const keyHash = hashKey(key);
    log.key = keyHash.slice(0, 8);
    checkMessageHeaders(req);

    assertAllowed(await beforeDeadline(this.authenticator.check(key, keyHash), signal));
    this.limitKey(keyHash);
    this.occupySlot(keyHash, res);

    const bodySignal = AbortSignal.any([signal, AbortSignal.timeout(this.settings.bodyTimeoutMs)]);
    const message = parseMessage(await readBody(req, this.settings.maxBodyBytes, bodySignal), key);
    Object.assign(log, nameMessage(message));
    await this.answer(req, res, message, key, signal);
  }

  /** A server, a transport and an API client of its own for every request, so nothing can cross between keys. */
  private async answer(req: IncomingMessage, res: ServerResponse, message: JSONRPCMessage, key: string, signal: AbortSignal): Promise<void> {
    const closed = new Promise<void>((resolve) => {
      if (res.closed) resolve();
      else res.once("close", resolve);
    });
    const server = createRemoteMcpServer(createApiClient(key, this.settings, signal));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    // The transport builds a URL from the Host header; the client's value has no use here.
    req.headers.host = "localhost";
    try {
      await server.connect(transport);
      await Promise.race([transport.handleRequest(req, res, message), closed]);
      await closed;
    } finally {
      await server.close();
    }
  }

  private limitAddress(req: IncomingMessage): void {
    const forwardedFor = req.headers["x-forwarded-for"];
    const address = clientAddress(
      req.socket.remoteAddress,
      Array.isArray(forwardedFor) ? forwardedFor.join(",") : forwardedFor,
      this.settings.trustedProxyHops,
    );
    refuseWhenLimited(this.addressLimiter.take(address));
  }

  private limitKey(keyHash: string): void {
    refuseWhenLimited(this.keyLimiter.take(keyHash));
  }

  private occupySlot(keyHash: string, res: ServerResponse): void {
    const running = this.running.get(keyHash) ?? 0;
    if (running >= this.settings.concurrentRequestsPerKey) throw tooManyRequests(1);
    if (res.closed) throw new Refusal(400, "The client went away.");
    this.running.set(keyHash, running + 1);
    res.once("close", () => {
      const left = (this.running.get(keyHash) ?? 1) - 1;
      if (left > 0) this.running.set(keyHash, left);
      else this.running.delete(keyHash);
    });
  }

  private checkOrigin(req: IncomingMessage): void {
    const { origin } = req.headers;
    if (origin !== undefined && !this.settings.allowedOrigins.has(origin)) throw new Refusal(403, "This origin is not allowed.");
  }
}

function splitTarget(url = ""): [path: string, query: string | undefined] {
  const mark = url.indexOf("?");
  return mark === -1 ? [url, undefined] : [url.slice(0, mark), url.slice(mark + 1)];
}

function checkMessageHeaders({ headers }: IncomingMessage): void {
  if (!isJsonContentType(headers["content-type"])) throw new Refusal(415, "Content-Type must be application/json.");
  const accept = headers.accept ?? "";
  if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
    throw new Refusal(406, "Accept must list application/json and text/event-stream.");
  }
  const version = headers["mcp-protocol-version"];
  if (version !== undefined && (typeof version !== "string" || !SUPPORTED_PROTOCOL_VERSIONS.includes(version))) {
    throw new Refusal(400, `Unsupported MCP-Protocol-Version. Supported: ${SUPPORTED_PROTOCOL_VERSIONS.join(", ")}.`);
  }
}

function assertAllowed(decision: AccessDecision): void {
  if (decision === "allowed") return;
  if (decision === "invalid-key") throw unauthorized("The key is not valid.");
  if (decision === "not-enabled") throw new Refusal(403, "The remote MCP server is not enabled for this account.");
  throw new Refusal(503, "The key could not be checked. Try again in a moment.", { "Retry-After": "5" });
}

function beforeDeadline<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new Refusal(504, "The request took too long."));
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

const unauthorized = (message: string) => new Refusal(401, message, { "WWW-Authenticate": "Bearer" });
const tooManyRequests = (seconds: number) => new Refusal(429, "Too many requests.", { "Retry-After": String(seconds) });

function refuseWhenLimited(waitSeconds: number): void {
  if (waitSeconds > 0) throw tooManyRequests(waitSeconds);
}

/** The answer to bytes that never became a request. */
function rawRefusal(code: string | undefined): string {
  const status = code === "ERR_HTTP_REQUEST_TIMEOUT" ? 408 : code === "HPE_HEADER_OVERFLOW" ? 431 : 400;
  const reason = STATUS_CODES[status] ?? "Bad Request";
  const body = refusalBody(new Refusal(status, `${reason}.`));
  const headers = { ...SECURITY_HEADERS, "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)), Connection: "close" };
  return `HTTP/1.1 ${status} ${reason}\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}\r\n`).join("")}\r\n${body}`;
}
