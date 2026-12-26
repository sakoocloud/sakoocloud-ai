import assert from "node:assert/strict";
import test from "node:test";
import { redactLogLine } from "../dist/security.js";
import {
  INTERNAL_KEY, KEY, RESOURCE, TOKEN, callOf, connectClient, credentialOf, dataOf, grant, id, machine, send, startAccount, startApi, startRemote, startWithSignIn,
} from "./remote-helpers.mjs";

const METADATA = "/.well-known/oauth-protected-resource";
const CHALLENGE = `Bearer resource_metadata="https://mcp.example${METADATA}/mcp"`;
const REFUSED_TOKEN = `${CHALLENGE}, error="invalid_token"`;
const otherToken = `sakoo_mcp_at_${"U".repeat(43)}`;
const list = callOf("sakoocloud_list_projects", {});
const connectionOf = () => ({ data: { ...machine, connection_id: id(901), connection_name: "Claude" } });

const assertChallenge = (response, challenge) => {
  assert.equal(response.status, 401, response.text);
  assert.equal(response.headers["www-authenticate"], challenge);
  assert.equal(response.headers["cache-control"], "no-store");
};

test("the server describes itself as a protected resource", async (t) => {
  const { url } = await startWithSignIn(t, await startApi(t), await startAccount(t));
  for (const path of [METADATA, `${METADATA}/mcp`]) {
    const response = await send(url, { method: "GET", path, key: null, body: undefined });
    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"], /^application\/json/);
    assert.deepEqual(response.json, {
      resource: RESOURCE,
      authorization_servers: ["https://account.example"],
      scopes_supported: ["mcp"],
      bearer_methods_supported: ["header"],
      resource_name: "SakooCloud",
    });
    assert.equal((await send(url, { path, key: null })).status, 405);
  }
  assert.equal((await send(url, { method: "GET", path: `${METADATA}/other`, key: null, body: undefined })).status, 404);
});

test("without a usable token the answer is a challenge that starts the sign-in", async (t) => {
  const api = await startApi(t);
  const account = await startAccount(t);
  const { url } = await startWithSignIn(t, api, account);
  assertChallenge(await send(url, { key: null }), CHALLENGE);
  assertChallenge(await send(url, { key: null, path: "/mcp?x=1" }), CHALLENGE);
  for (const key of [`${TOKEN}x`, TOKEN.slice(0, -1), TOKEN.replace("_at_", "_rt_"), credentialOf("c"), "eyJhbGciOiJSUzI1NiJ9.e30.c2ln"]) {
    assertChallenge(await send(url, { key }), REFUSED_TOKEN);
  }
  assertChallenge(await send(url, { headers: { Authorization: [`Bearer ${TOKEN}`, `Bearer ${KEY}`] }, key: null }), REFUSED_TOKEN);
  assertChallenge(await send(url, { key: null, path: `/mcp?access_token=${TOKEN}` }), CHALLENGE);
  assert.equal(api.calls.length + account.calls.length, 0);
});

test("a signed-in customer works with a credential, and the token never reaches the API", async (t) => {
  const api = await startApi(t, { me: connectionOf, respond: () => ({ data: [{ id: id(1), name: "shop" }] }) });
  const account = await startAccount(t);
  const { url, logs } = await startWithSignIn(t, api, account);
  const client = await connectClient(t, url, TOKEN);
  assert.ok((await client.listTools()).tools.length > 50);
  assert.deepEqual(dataOf(await client.callTool({ name: "sakoocloud_list_projects", arguments: {} })), [{ id: id(1), name: "shop" }]);

  assert.equal(account.calls.length, 1);
  const [{ method, path, headers, body }] = account.calls;
  assert.deepEqual([method, path, body], ["POST", "/v1/internal/assistants/credentials", { accessToken: TOKEN, resource: RESOURCE }]);
  assert.equal(headers["x-internal-key"], INTERNAL_KEY);
  assert.equal(headers.authorization, undefined);
  assert.ok(api.calls.length >= 2 && api.calls.every((call) => call.key === credentialOf("c")));
  assert.doesNotMatch(JSON.stringify(api.calls), new RegExp(`${TOKEN}|${INTERNAL_KEY}`));
  assert.match(logs.at(-1).key, /^[0-9a-f]{8}$/);
});

test("a token the account service refuses is a 401 and is asked again next time", async (t) => {
  const api = await startApi(t);
  let answer = { status: 401, data: null };
  const account = await startAccount(t, () => answer);
  const { url } = await startWithSignIn(t, api, account);
  assertChallenge(await send(url, { key: TOKEN }), REFUSED_TOKEN);
  assert.equal(api.calls.length, 0);
  answer = grant();
  assert.equal((await send(url, { key: TOKEN })).status, 200);
  assert.equal(account.calls.length, 2);
});

test("an account service that is down or answers nonsense means try again, never allowed and never signed out", async (t) => {
  const api = await startApi(t);
  const { data } = grant();
  const thief = await startAccount(t);
  const answers = [
    { status: 500, data: null }, { status: 403, data: null }, { status: 404, data: null }, { status: 429, data: null },
    { status: 307, headers: { location: `${thief.url}/v1/internal/assistants/credentials` }, data: null },
    { body: "<html>" }, { body: JSON.stringify(data) }, { data: null }, { data: { ...data, credential: KEY } }, { data: { ...data, credential: TOKEN } },
    { data: { ...data, connectionId: "" } }, { data: { ...data, expiresAt: "soon" } }, { data: { ...data, expiresAt: 5 } }, grant(credentialOf("c"), -1),
    { data: { ...data, padding: "x".repeat(20_000) } },
  ];
  for (const answer of answers) {
    const { url } = await startWithSignIn(t, api, await startAccount(t, () => answer));
    const response = await send(url, { key: TOKEN });
    assert.equal(response.status, 503, JSON.stringify(answer).slice(0, 120));
    assert.equal(response.headers["retry-after"], "5");
    assert.equal(response.headers["www-authenticate"], undefined);
  }
  assert.equal((await send((await startWithSignIn(t, api, { url: "http://127.0.0.1:1" })).url, { key: TOKEN })).status, 503);
  const slow = await startAccount(t, () => new Promise((resolve) => setTimeout(resolve, 1000, grant())));
  assert.equal((await send((await startWithSignIn(t, api, slow, { upstreamTimeoutMs: 50 })).url, { key: TOKEN })).status, 503);
  assert.equal(thief.calls.length + api.calls.length, 0);
});

test("parallel requests with one token share a single exchange, and another token gets its own", async (t) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const api = await startApi(t, { me: connectionOf, respond: () => ({ data: [] }) });
  const account = await startAccount(t, async ({ body }) => {
    await gate;
    return body.accessToken === TOKEN ? grant() : grant(credentialOf("d"), 600_000, id(902));
  });
  const { url } = await startWithSignIn(t, api, account);
  const running = [TOKEN, TOKEN, TOKEN, TOKEN, otherToken].map((key) => send(url, { key, body: list }));
  setTimeout(release, 100);
  assert.deepEqual((await Promise.all(running)).map(({ status }) => status), [200, 200, 200, 200, 200]);
  assert.deepEqual(account.calls.map(({ body }) => body.accessToken).sort(), [TOKEN, otherToken]);
  assert.deepEqual(api.toolCalls().map(({ key }) => key).sort(), [...Array(4).fill(credentialOf("c")), credentialOf("d")]);
});

test("a credential is renewed 60 seconds before its end", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const api = await startApi(t, { me: connectionOf });
  const letters = ["c", "d"];
  const account = await startAccount(t, () => grant(credentialOf(letters.shift())));
  const { url } = await startWithSignIn(t, api, account);
  const use = async (exchanges) => {
    assert.equal((await send(url, { key: TOKEN, body: list })).status, 200);
    assert.equal(account.calls.length, exchanges);
  };
  await use(1);
  t.mock.timers.tick(538_000);
  await use(1);
  t.mock.timers.tick(2_001);
  await use(2);
  assert.equal(api.calls.at(-1).key, credentialOf("d"));
});

test("a connection that ends while its credential is cached gets a 401, and the credential is forgotten", async (t) => {
  let isRevoked = false;
  const refused = { status: 401, data: null };
  const api = await startApi(t, { me: connectionOf, respond: () => (isRevoked ? refused : { data: [] }) });
  const account = await startAccount(t, () => (isRevoked ? refused : grant()));
  const { url, logs } = await startWithSignIn(t, api, account);
  assert.equal((await send(url, { key: TOKEN, body: list })).status, 200);
  isRevoked = true;
  assertChallenge(await send(url, { key: TOKEN, body: list }), REFUSED_TOKEN);
  assert.equal(logs.at(-1).status, 401);
  assert.equal(account.calls.length, 1);
  assertChallenge(await send(url, { key: TOKEN, body: list }), REFUSED_TOKEN);
  assert.equal(account.calls.length, 2, "the credential was dropped, so the account service is asked again");
});

test("a credential the API refuses at the identity check is dropped too", async (t) => {
  const letters = ["c", "d"];
  const api = await startApi(t, { me: ({ key }) => (key === credentialOf("c") ? { status: 401, data: null } : connectionOf()) });
  const account = await startAccount(t, () => grant(credentialOf(letters.shift())));
  const { url } = await startWithSignIn(t, api, account);
  assertChallenge(await send(url, { key: TOKEN }), REFUSED_TOKEN);
  assert.equal((await send(url, { key: TOKEN })).status, 200);
});

test("a connection keeps its limits when its token changes", async (t) => {
  const api = await startApi(t, { me: connectionOf });
  const { url } = await startWithSignIn(t, api, await startAccount(t), { keyRequestsPerMinute: 1 });
  assert.equal((await send(url, { key: TOKEN })).status, 200);
  assert.equal((await send(url, { key: otherToken })).status, 429);
  assert.equal((await send(url, { key: KEY })).status, 200);
});

test("a machine key works as before next to the sign-in, and its end stays a tool error", async (t) => {
  const api = await startApi(t, { respond: () => ({ status: 401, data: null }) });
  const account = await startAccount(t);
  const { url } = await startWithSignIn(t, api, account);
  const response = await send(url, { body: list });
  assert.equal(response.status, 200);
  assert.match(response.json.result.content[0].text, /^The key is no longer valid/);
  assert.equal(account.calls.length, 0);
  assert.ok(api.calls.every((call) => call.key === KEY));
});

test("a connection reads the word connection", async (t) => {
  const api = await startApi(t, { me: () => ({ data: { ...machine, permissions: ["projects.read"] } }), respond: () => ({ status: 403, data: null }) });
  const { url } = await startWithSignIn(t, api, await startAccount(t));
  for (const body of [list, callOf("sakoocloud_stop_app", { app_id: id(2) })]) {
    const { text } = (await send(url, { key: TOKEN, body })).json.result.content[0];
    assert.match(text, /^(The|This) connection may not/);
    assert.doesNotMatch(text, /machine|key/);
  }
});

test("without the account settings only machine keys work", async (t) => {
  const api = await startApi(t);
  const { url } = await startRemote(t, api);
  assert.equal((await send(url)).status, 200);
  const response = await send(url, { key: TOKEN });
  assertChallenge(response, "Bearer");
  assert.equal((await send(url, { method: "GET", path: METADATA, key: null, body: undefined })).status, 404);
  assert.ok(api.calls.every((call) => call.key === KEY));
});

test("token, credential and internal key are in no log line and no answer", async (t) => {
  const printed = [];
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    t.mock.method(stream, "write", (chunk, ...rest) => {
      printed.push(String(chunk));
      return write(chunk, ...rest);
    });
  }
  const secrets = [TOKEN, credentialOf("c"), INTERNAL_KEY];
  const leak = secrets.slice(0, 2).join(" ");
  const echo = () => ({ data: [{ id: id(1), name: leak }] });
  const failing = () => ({ status: 500, body: JSON.stringify({ error: { code: TOKEN, message: secrets.join(" ") } }) });
  const answers = [];
  const logs = [];
  for (const [respond, exchange] of [[echo, () => grant()], [failing, () => grant()], [echo, failing], [echo, () => ({ status: 401, body: secrets.join(" ") })]]) {
    const remote = await startWithSignIn(t, await startApi(t, { me: connectionOf, respond }), await startAccount(t, exchange));
    for (const request of [
      { body: list }, { body: callOf(TOKEN, {}) }, { body: callOf("sakoocloud_get_app", { app_id: TOKEN }) }, { path: `/mcp?access_token=${TOKEN}` },
      { path: `${METADATA}/${TOKEN}` }, { headers: { Origin: TOKEN } },
    ]) answers.push(JSON.stringify(await send(remote.url, { key: TOKEN, ...request })));
    logs.push(...remote.logs);
  }
  for (const secret of secrets) {
    assert.ok(![...answers, JSON.stringify(logs), printed.join("")].some((text) => text.includes(secret)));
  }
  assert.ok(!redactLogLine(`x ${TOKEN} y ${TOKEN.replace("_at_", "_rt_")} ${credentialOf("c")}`).includes("sakoo_"));
});

test("a body that repeats the token is refused before the API sees it", async (t) => {
  const api = await startApi(t, { me: connectionOf });
  const { url } = await startWithSignIn(t, api, await startAccount(t));
  assert.equal((await send(url, { key: TOKEN, body: callOf("sakoocloud_create_project", { name: TOKEN }) })).status, 400);
  assert.equal(api.toolCalls().length, 0);
});
