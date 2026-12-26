import { once } from "node:events";
import http from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ALLOWED_TOOLS } from "../dist/remote/allow-list.js";
import { createHttpServer } from "../dist/remote/http-server.js";
import { loadSettings } from "../dist/remote/settings.js";

export const keyOf = (digit) => `sakoo_sk_mu_${digit.repeat(64)}`;
export const KEY = keyOf("a");
export const id = (n) => `019b0000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const listen = async (t, server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${server.address().port}`;
};

export const ALL_PERMISSIONS = [...new Set(Object.values(ALLOWED_TOOLS).flatMap(({ permission }) => permission ?? []))];
export const machine = { machine_id: id(900), project_ids: [id(1)], permissions: ALL_PERMISSIONS, remoteMcp: true };

/** A fake API. `respond(request)` returns `{ status?, data?, body?, headers? }`; /auth/me answers with `me`. */
export async function startApi(t, { me = () => ({ data: machine }), respond = () => ({ data: {} }) } = {}) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, "http://api");
    const call = {
      method: req.method,
      path: url.pathname.replace(/^\/v1\//, ""),
      query: Object.fromEntries(url.searchParams),
      key: req.headers.authorization?.replace("Bearer ", ""),
      body: body ? JSON.parse(body) : undefined,
      headers: req.headers,
    };
    calls.push(call);
    const answer = await (call.path === "auth/me" ? me(call) : respond(call));
    res.writeHead(answer.status ?? 200, { "content-type": "application/json", ...answer.headers });
    res.end(answer.body ?? JSON.stringify({ data: answer.data }));
  });
  const url = await listen(t, server);
  return { url, calls, toolCalls: () => calls.filter((call) => call.path !== "auth/me") };
}

export const TOKEN = `sakoo_mcp_at_${"T".repeat(43)}`;
export const INTERNAL_KEY = "internal-key-of-the-tests";
export const RESOURCE = "https://mcp.example/mcp";
export const credentialOf = (letter) => `sakoo_sk_mc_${letter.repeat(43)}`;
export const grant = (credential = credentialOf("c"), lifetimeMs = 600_000, connectionId = id(901)) => ({
  data: { credential, connectionId, expiresAt: new Date(Date.now() + lifetimeMs).toISOString() },
});

/** A fake account service. `respond(request)` returns what the fake API's `respond` does. */
export async function startAccount(t, respond = () => grant()) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const call = { method: req.method, path: req.url, headers: req.headers, body: body ? JSON.parse(body) : undefined };
    calls.push(call);
    const answer = await respond(call);
    res.writeHead(answer.status ?? 200, { "content-type": "application/json", ...answer.headers });
    res.end(answer.body ?? JSON.stringify({ data: answer.data, status: 200 }));
  });
  return { url: await listen(t, server), calls };
}

export const signInEnv = (account) => ({
  MCP_RESOURCE_URL: RESOURCE,
  MCP_AUTHORIZATION_SERVER: "https://account.example",
  SAKOOCLOUD_ACCOUNT_INTERNAL_URL: account.url,
  MCP_TO_ACCOUNT_INTERNAL_API_KEY: INTERNAL_KEY,
});

export const startWithSignIn = (t, api, account, overrides = {}) =>
  startRemote(t, api, { signIn: loadSettings(signInEnv(account)).signIn, ...overrides });

export async function startRemote(t, api, overrides = {}) {
  const logs = [];
  const settings = { ...loadSettings({ SAKOOCLOUD_API_URL: api.url }), ...overrides };
  const server = createHttpServer(settings, (entry) => logs.push(entry));
  const url = await listen(t, server);
  return { url, logs, server };
}

const baseHeaders = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
export const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
export const callOf = (name, args) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });

/** One raw request. A header set to undefined is left out; an array is sent as repeated headers. */
export function send(url, { method = "POST", path = "/mcp", key = KEY, headers = {}, body = ping, chunks } = {}) {
  const all = { ...baseHeaders, ...(key ? { Authorization: `Bearer ${key}` } : {}), ...headers };
  const payload = body === undefined ? undefined : typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const flat = Object.entries(all).flatMap(([name, value]) => (value === undefined ? [] : [value].flat().flatMap((one) => [name, one])));
  const { hostname, port } = new URL(url);
  if (!("Host" in headers)) flat.push("Host", `${hostname}:${port}`);
  if (chunks) flat.push("Transfer-Encoding", "chunked");
  else if (payload !== undefined && !("Content-Length" in headers)) flat.push("Content-Length", String(Buffer.byteLength(payload)));
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, path, method, headers: flat, agent: false }, async (res) => {
      let text = "";
      try {
        for await (const chunk of res) text += chunk;
      } catch (error) {
        return reject(error);
      }
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      resolve({ status: res.statusCode, headers: res.headers, text, json });
    });
    req.on("error", reject);
    if (chunks) for (const chunk of chunks) req.write(chunk);
    else if (payload !== undefined) req.write(payload);
    if (!headers["X-Never-End"]) req.end();
  });
}

export async function connectClient(t, url, key = KEY) {
  const client = new Client({ name: "remote-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
  t.after(() => client.close());
  return client;
}

/** The JSON inside a result, with or without the untrusted wrapper. */
export function dataOf(result) {
  const { text } = result.content[0];
  const inner = /^[^\n]+\n<untrusted-data>\n([\s\S]*)\n<\/untrusted-data>$/.exec(text);
  return JSON.parse(inner ? inner[1] : text);
}
