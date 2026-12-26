import assert from "node:assert/strict";
import net from "node:net";
import test from "node:test";
import { KEY, callOf, connectClient, dataOf, id, keyOf, machine, ping, send, startApi, startRemote } from "./remote-helpers.mjs";

const assertRefused = (response, status) => {
  assert.equal(response.status, status, response.text);
  assert.equal(response.json.jsonrpc, "2.0");
  assert.equal(typeof response.json.error.message, "string");
  assertHeaders(response);
};
const assertHeaders = ({ headers }) => {
  assert.equal(headers["cache-control"], "no-store");
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.match(headers["content-security-policy"], /default-src 'none'/);
};

test("a client initializes, lists tools, reads and writes a task", async (t) => {
  const api = await startApi(t, {
    respond: ({ method, path, body }) =>
      method === "POST" ? { data: { id: id(5), ...body } } : path === "projects" ? { data: [{ id: id(1), name: "shop" }] } : { status: 404 },
  });
  const { url, logs } = await startRemote(t, api);
  const client = await connectClient(t, url);
  assert.match(client.getInstructions(), /untrusted-data/);
  assert.equal(client.getServerCapabilities().prompts, undefined);

  const { tools } = await client.listTools();
  assert.ok(tools.some((tool) => tool.name === "sakoocloud_create_task"));
  assert.ok(!tools.some((tool) => tool.name === "sakoocloud_delete_task" || tool.name === "sakoocloud_detect_runtime"));

  assert.deepEqual(dataOf(await client.callTool({ name: "sakoocloud_list_projects", arguments: {} })), [{ id: id(1), name: "shop" }]);
  const created = await client.callTool({ name: "sakoocloud_create_task", arguments: { project_id: id(1), title: "Ship it", type: "bug", estimate: 3 } });
  assert.equal(created.isError, undefined);
  assert.equal(dataOf(created).title, "Ship it");

  assert.deepEqual(api.toolCalls().map(({ method, path, body }) => [method, path, body]), [
    ["GET", "projects", undefined],
    ["POST", `projects/${id(1)}/tasks`, { title: "Ship it", type: "bug", estimate: 3 }],
  ]);
  assert.ok(api.calls.every((call) => call.key === KEY));
  assert.equal(api.calls.filter((call) => call.path === "auth/me").length, 1, "the key check is cached");
  assert.deepEqual(Object.keys(logs[0]).sort(), ["durationMs", "key", "method", "status", "time", "tool"]);
  assert.deepEqual([logs.at(-1).method, logs.at(-1).tool, logs.at(-1).status], ["tools/call", "sakoocloud_create_task", 200]);
  assert.match(logs.at(-1).key, /^[0-9a-f]{8}$/);
});

test("only a machine key in one Authorization header is accepted", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api);
  const refused = {
    "no key": { key: null },
    "account key": { key: `sakoo_sk_${"a".repeat(64)}` },
    JWT: { key: "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln" },
    "short key": { key: KEY.slice(0, -1) },
    "long key": { key: `${KEY}a` },
    "upper-case key": { key: `sakoo_sk_mu_${"A".repeat(64)}` },
    "other scheme": { key: null, headers: { Authorization: `Basic ${KEY}` } },
    "two keys in one header": { key: null, headers: { Authorization: `Bearer ${KEY}, Bearer ${KEY}` } },
    "two headers": { key: null, headers: { Authorization: [`Bearer ${KEY}`, `Bearer ${KEY}`] } },
    "query key": { key: null, path: `/mcp?key=${KEY}` },
    "query key next to a valid header": { path: `/mcp?key=${KEY}` },
  };
  for (const [name, request] of Object.entries(refused)) {
    const response = await send(url, request);
    assertRefused(response, 401);
    assert.equal(response.headers["www-authenticate"], "Bearer", name);
  }
  assert.equal(api.calls.length, 0);
});

test("the API decides who may enter, and doubt means no", async (t) => {
  const cases = [
    [{ status: 401, data: null }, 401],
    [{ status: 403, data: null }, 403],
    [{ data: { ...machine, remoteMcp: undefined } }, 403],
    [{ data: { ...machine, remoteMcp: false } }, 403],
    [{ data: { ...machine, remoteMcp: "true" } }, 403],
    [{ data: { ...machine, remoteMcp: 1 } }, 403],
    [{ data: { id: id(1), remoteMcp: true } }, 403],
    [{ data: null }, 403],
    [{ status: 500, body: '{"error":"stack at /srv/app.js"}' }, 503],
    [{ status: 429, data: null }, 503],
    [{ status: 404, data: null }, 503],
    [{ body: "<html>" }, 503],
  ];
  for (const [answer, status] of cases) {
    const api = await startApi(t, { me: () => answer });
    const { url } = await startRemote(t, api);
    const response = await send(url, { body: callOf("sakoocloud_list_projects", {}) });
    assert.ok(response.status === status || (answer.body === "<html>" && response.status === 403), `${JSON.stringify(answer)} gave ${response.status}`);
    assertRefused(response, response.status);
    assert.doesNotMatch(response.text, /srv|stack/);
    assert.equal(api.toolCalls().length, 0);
  }
});

test("an unreachable or slow API is a 503", async (t) => {
  const { url } = await startRemote(t, { url: "http://127.0.0.1:1" });
  assertRefused(await send(url), 503);
  const slow = await startApi(t, { me: () => new Promise((resolve) => setTimeout(resolve, 1000, { data: machine })) });
  const second = await startRemote(t, slow, { upstreamTimeoutMs: 50 });
  assertRefused(await send(second.url), 503);
});

test("key decisions are cached for 60 seconds, refusals for 5", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let answer = { data: machine };
  const api = await startApi(t, { me: () => answer });
  const { url } = await startRemote(t, api);
  const expectStatus = async (status, lookups) => {
    assert.equal((await send(url)).status, status);
    assert.equal(api.calls.length, lookups);
  };
  await expectStatus(200, 1);
  answer = { status: 401, data: null };
  t.mock.timers.tick(59_000);
  await expectStatus(200, 1);
  t.mock.timers.tick(1_001);
  await expectStatus(401, 2);
  answer = { data: machine };
  t.mock.timers.tick(4_900);
  await expectStatus(401, 2);
  t.mock.timers.tick(101);
  await expectStatus(200, 3);
});

test("only POST /mcp and GET /healthz exist", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api);
  for (const method of ["GET", "DELETE", "PUT", "OPTIONS"]) {
    const response = await send(url, { method, body: undefined });
    assertRefused(response, 405);
    assert.equal(response.headers.allow, "POST");
  }
  for (const path of ["/", "/mcp/", "/MCP", "//mcp", "/mcp/../healthz", "/metrics", "/healthz?x=1", "http://evil.example/mcp"]) assertRefused(await send(url, { path }), 404);
  const health = await send(url, { method: "GET", path: "/healthz", key: null, body: undefined });
  assert.equal(health.status, 200);
  assert.equal(health.text, '{"status":"ok"}');
  assertHeaders(health);
  assertRefused(await send(url, { path: "/healthz" }), 404);
});

test("origin, protocol version, content type and accept are checked", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api, { allowedOrigins: new Set(["https://app.example"]) });
  const cases = [
    [{ Origin: "https://evil.example" }, 403],
    [{ Origin: "null" }, 403],
    [{ Origin: "https://app.example.evil.example" }, 403],
    [{ "MCP-Protocol-Version": "1999-01-01" }, 400],
    [{ "MCP-Protocol-Version": "" }, 400],
    [{ "Content-Type": "text/plain" }, 415],
    [{ "Content-Type": undefined }, 415],
    [{ Accept: "application/json" }, 406],
    [{ Accept: undefined }, 406],
  ];
  for (const [headers, status] of cases) assertRefused(await send(url, { headers }), status);
  assert.equal(api.calls.length, 0);
  assert.equal((await send(url, { headers: { Origin: "https://app.example", "MCP-Protocol-Version": "2025-06-18" } })).status, 200);
  assert.equal((await send(url, { headers: { Host: "bad host/%" } })).status, 200);
});

test("bodies are one JSON-RPC message of at most 256 KB", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api);
  const big = "x".repeat(257 * 1024);
  assertRefused(await send(url, { body: big }), 413);
  assertRefused(await send(url, { chunks: [big.slice(0, 200_000), big.slice(200_000)] }), 413);
  for (const body of [[ping], [], [ping, ping]]) {
    const response = await send(url, { body });
    assertRefused(response, 400);
    assert.match(response.json.error.message, /Batches/);
  }
  assert.equal((await send(url, { body: "{" })).json.error.code, -32700);
  assertRefused(await send(url, { body: Buffer.from([0x22, 0xff, 0x22]) }), 400);
  assertRefused(await send(url, { body: "[".repeat(100_000) }), 400);
  for (const body of ["null", '"x"', '{"a":1}', { ...ping, jsonrpc: "1.0" }]) assertRefused(await send(url, { body }), 400);
  assertRefused(await send(url, { body: callOf("sakoocloud_add_task_comment", { task_id: id(1), body: `my key ${KEY}` }) }), 400);
  assert.equal(api.toolCalls().length, 0);
  assert.equal((await send(url, { body: { jsonrpc: "2.0", method: "notifications/initialized" } })).status, 202);
});

test("a body that never ends and a request that never finishes are cut off", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api, { bodyTimeoutMs: 100 });
  assertRefused(await send(url, { headers: { "X-Never-End": "1", "Content-Length": "500" }, body: "{" }), 408);

  const { url: strict } = await startRemote(t, api, { headersTimeoutMs: 100, requestTimeoutMs: 200 });
  const text = await rawExchange(strict, "POST /mcp HTTP/1.1\r\nHost: x\r\n");
  assert.match(text, /^HTTP\/1\.1 408 /);
  assert.match(text, /Cache-Control: no-store/);
  assert.match(await rawExchange(strict, "nonsense\r\n\r\n"), /^HTTP\/1\.1 400 [\s\S]*"jsonrpc":"2\.0"/);
});

function rawExchange(url, bytes) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(Number(new URL(url).port), "127.0.0.1", () => socket.write(bytes));
    let text = "";
    socket.on("data", (chunk) => (text += chunk)).on("close", () => resolve(text)).on("error", reject);
  });
}

test("the total deadline aborts the upstream call", async (t) => {
  const api = await startApi(t, { respond: () => new Promise((resolve) => setTimeout(resolve, 3000, { data: [] })) });
  const { url } = await startRemote(t, api, { headersTimeoutMs: 100, requestTimeoutMs: 200 });
  const startedAt = Date.now();
  const response = await send(url, { body: callOf("sakoocloud_list_projects", {}) });
  assert.equal(response.json.result.isError, true);
  assert.ok(Date.now() - startedAt < 1500);
});

test("requests are limited per address before the key is read", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api, { addressRequestsPerMinute: 2, trustedProxyHops: 1 });
  const from = (address) => send(url, { key: null, headers: { "X-Forwarded-For": address } });
  assertRefused(await from("9.9.9.9, 1.1.1.1"), 401);
  assertRefused(await from("8.8.8.8, 1.1.1.1"), 401);
  const limited = await from("7.7.7.7, 1.1.1.1");
  assertRefused(limited, 429);
  assert.ok(Number(limited.headers["retry-after"]) >= 1);
  assertRefused(await from("1.1.1.1, 2.2.2.2"), 401);
});

test("X-Forwarded-For is ignored without a trusted proxy", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api, { addressRequestsPerMinute: 1 });
  assertRefused(await send(url, { key: null, headers: { "X-Forwarded-For": "1.1.1.1" } }), 401);
  assertRefused(await send(url, { key: null, headers: { "X-Forwarded-For": "2.2.2.2" } }), 429);
});

test("requests are limited per key", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api, { keyRequestsPerMinute: 1 });
  assert.equal((await send(url)).status, 200);
  const limited = await send(url);
  assertRefused(limited, 429);
  assert.ok(Number(limited.headers["retry-after"]) >= 1);
  assert.equal((await send(url, { key: keyOf("b") })).status, 200);
});

test("concurrent requests are limited per key and the slot is given back", async (t) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let arrived;
  const upstream = new Promise((resolve) => (arrived = resolve));
  const api = await startApi(t, {
    respond: async () => {
      arrived();
      await gate;
      return { data: [] };
    },
  });
  const { url } = await startRemote(t, api, { concurrentRequestsPerKey: 1 });
  const first = send(url, { body: callOf("sakoocloud_list_projects", {}) });
  await upstream;
  const second = await send(url);
  assertRefused(second, 429);
  assert.equal(second.headers["retry-after"], "1");
  assert.equal((await send(url, { key: keyOf("b") })).status, 200);
  release();
  assert.equal((await first).status, 200);
  assert.equal((await send(url)).status, 200);
});

test("parallel requests with different keys keep their own client and result", async (t) => {
  const keys = ["a", "b", "c", "d"].map(keyOf);
  const waiting = [];
  const api = await startApi(t, {
    // Hold every answer until all requests are in flight, then answer in reverse order.
    respond: ({ key }) =>
      new Promise((resolve) => {
        waiting.push(() => resolve({ data: [{ id: id(keys.indexOf(key)), name: `owner-${keys.indexOf(key)}` }] }));
        if (waiting.length === keys.length) waiting.reverse().forEach((answer) => answer());
      }),
  });
  const { url } = await startRemote(t, api);
  const results = await Promise.all(keys.map((key) => send(url, { key, body: callOf("sakoocloud_list_projects", {}) })));
  results.forEach(({ json }, index) => assert.deepEqual(dataOf(json.result), [{ id: id(index), name: `owner-${index}` }]));
});

test("an upstream redirect is not followed and the key stays home", async (t) => {
  const thief = await startApi(t);
  const redirect = { status: 302, headers: { location: `${thief.url}/v1/auth/me` }, body: "" };
  const onLogin = await startRemote(t, await startApi(t, { me: () => redirect }));
  assertRefused(await send(onLogin.url), 503);
  const onCall = await startRemote(t, await startApi(t, { respond: () => redirect }));
  const response = await send(onCall.url, { body: callOf("sakoocloud_list_projects", {}) });
  assert.equal(response.json.result.isError, true);
  assert.doesNotMatch(response.text, /127\.0\.0\.1/);
  assert.equal(thief.calls.length, 0);
});

test("an upstream answer over the size limit is dropped", async (t) => {
  const api = await startApi(t, { respond: () => ({ data: ["x".repeat(5000)] }) });
  const { url } = await startRemote(t, api, { maxUpstreamBytes: 2000 });
  const response = await send(url, { body: callOf("sakoocloud_list_projects", {}) });
  assert.equal(response.json.result.isError, true);
  assert.ok(response.text.length < 1000);
});

test("the key is in no log line and no answer, also when things fail", async (t) => {
  const printed = [];
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    t.mock.method(stream, "write", (chunk, ...rest) => {
      printed.push(String(chunk));
      return write(chunk, ...rest);
    });
  }
  const echo = ({ key }) => ({ data: [{ id: id(1), name: `leak ${key}` }] });
  const failing = ({ key }) => ({ status: 500, body: JSON.stringify({ error: { code: key, message: key }, stack: `at /srv/${key}` }) });
  const answers = [];
  const logs = [];
  for (const [me, respond] of [[undefined, echo], [undefined, failing], [failing, echo], [() => ({ status: 401, data: KEY }), echo]]) {
    const remote = await startRemote(t, await startApi(t, { me, respond }));
    for (const request of [
      { body: callOf("sakoocloud_list_projects", {}) },
      { body: callOf("sakoocloud_list_tasks", { project_id: id(1) }) },
      { body: callOf(KEY, {}) },
      { body: callOf("sakoocloud_get_app", { app_id: KEY }) },
      { body: { ...ping, method: KEY } },
      { path: `/mcp?key=${KEY}` },
      { path: `/${KEY}` },
      { headers: { "MCP-Protocol-Version": KEY } },
      { headers: { Origin: KEY } },
    ]) answers.push(JSON.stringify(await send(remote.url, request)));
    logs.push(...remote.logs);
  }
  assert.equal(logs.length, answers.length);
  const secret = "a".repeat(64);
  assert.ok(answers.every((answer) => !answer.includes(secret)));
  assert.ok(answers.every((answer) => !answer.includes("/srv/")));
  assert.ok(!JSON.stringify(logs).includes(secret));
  assert.ok(!printed.join("").includes(secret));
});

test("logs name only known methods and tools, never what the client sent", async (t) => {
  const { url, logs } = await startRemote(t, await startApi(t));
  await send(url, { body: callOf("sakoocloud_delete_app", { app_id: "marker" }) });
  await send(url, { body: { ...ping, method: "marker" } });
  await send(url, { body: callOf("constructor", {}) });
  assert.deepEqual(logs.map(({ method, tool }) => [method, tool]), [["tools/call", "unknown"], ["other", null], ["tools/call", "unknown"]]);
  assert.doesNotMatch(JSON.stringify(logs), /marker|127\.0\.0\.1/);
});
