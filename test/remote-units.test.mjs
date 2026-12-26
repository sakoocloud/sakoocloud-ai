import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import net from "node:net";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { clientAddress } from "../dist/remote/client-address.js";
import { RateLimiter } from "../dist/remote/rate-limiter.js";
import { loadSettings } from "../dist/remote/settings.js";
import { KEY, callOf, send, startApi } from "./remote-helpers.mjs";

test("the client address is the one the outermost trusted proxy saw", () => {
  assert.equal(clientAddress("10.0.0.1", "6.6.6.6, 1.1.1.1", 0), "10.0.0.1");
  assert.equal(clientAddress("10.0.0.1", "6.6.6.6, 1.1.1.1", 1), "1.1.1.1");
  assert.equal(clientAddress("10.0.0.1", "6.6.6.6, 1.1.1.1, 10.0.0.2", 2), "1.1.1.1");
  assert.equal(clientAddress("10.0.0.1", "1.1.1.1", 2), "10.0.0.1");
  assert.equal(clientAddress("10.0.0.1", "garbage", 1), "10.0.0.1");
  assert.equal(clientAddress("10.0.0.1", undefined, 1), "10.0.0.1");
  assert.equal(clientAddress("::ffff:1.2.3.4", undefined, 0), "1.2.3.4");
  assert.equal(clientAddress("2001:db8:0:1::5", undefined, 0), clientAddress("2001:0db8:0000:0001:ffff::1", undefined, 0));
  assert.notEqual(clientAddress("2001:db8:0:1::5", undefined, 0), clientAddress("2001:db8:0:2::5", undefined, 0));
  assert.equal(clientAddress("::1", undefined, 0), "0:0:0:0::/64");
});

test("the limiter counts per window and stays bounded", () => {
  const limiter = new RateLimiter(2, 2);
  assert.deepEqual([limiter.take("a", 0), limiter.take("a", 0), limiter.take("a", 1000)], [0, 0, 59]);
  assert.equal(limiter.take("a", 60_000), 0);
  limiter.take("b", 60_001);
  limiter.take("c", 60_002);
  assert.equal(limiter.windows.size, 2);
});

test("bad configuration stops the start and names every problem", () => {
  assert.equal(loadSettings({}).apiUrl, "https://api.sakoocloud.ir/v1");
  assert.equal(loadSettings({ SAKOOCLOUD_API_URL: "https://api.example/v1/" }).apiUrl, "https://api.example/v1");
  assert.equal(loadSettings({ SAKOOCLOUD_API_URL: "http://sakoocloud-api:3001" }).apiUrl, "http://sakoocloud-api:3001/v1");
  assert.deepEqual([...loadSettings({ MCP_ALLOWED_ORIGINS: "https://a.example, https://b.example" }).allowedOrigins], ["https://a.example", "https://b.example"]);
  for (const [name, value] of [
    ["PORT", "0"], ["PORT", "80a"], ["PORT", "-1"], ["PORT", "1e3"],
    ["SAKOOCLOUD_API_URL", "http://api.example"], ["SAKOOCLOUD_API_URL", "http://10.0.0.1"], ["SAKOOCLOUD_API_URL", "http://[fd00::1]"], ["SAKOOCLOUD_API_URL", "https://u:p@api.example"], ["SAKOOCLOUD_API_URL", "nonsense"], ["SAKOOCLOUD_API_URL", "https://api.example/internal"],
    ["MCP_ALLOWED_ORIGINS", "*"], ["MCP_ALLOWED_ORIGINS", "https://a.example/"], ["MCP_ALLOWED_ORIGINS", "null"],
    ["MCP_TRUSTED_PROXY_HOPS", "11"], ["MCP_KEY_REQUESTS_PER_MINUTE", "0"], ["MCP_REQUEST_TIMEOUT_MS", "5"],
  ]) assert.throws(() => loadSettings({ [name]: value }), new RegExp(name), `${name}=${value}`);
  const account = { SAKOOCLOUD_ACCOUNT_INTERNAL_URL: "http://sakoocloud-account:3006", MCP_TO_ACCOUNT_INTERNAL_API_KEY: "internal-secret" };
  assert.equal(loadSettings({}).signIn, null);
  assert.equal(loadSettings({}).addressRequestsPerMinute, 1200);
  assert.deepEqual(loadSettings(account).signIn, {
    resourceUrl: "https://mcp.sakoocloud.ir/mcp",
    authorizationServer: "https://account.sakoocloud.ir",
    accountUrl: "http://sakoocloud-account:3006/v1",
    accountKey: "internal-secret",
  });
  assert.equal(loadSettings({ ...account, SAKOOCLOUD_ACCOUNT_INTERNAL_URL: "http://sakoocloud-account:3006/v1" }).signIn.accountUrl, "http://sakoocloud-account:3006/v1");
  for (const name of Object.keys(account)) assert.throws(() => loadSettings({ ...account, [name]: "" }), /must be set together/, name);
  for (const [name, value] of [
    ["SAKOOCLOUD_ACCOUNT_INTERNAL_URL", "http://account.example"], ["SAKOOCLOUD_ACCOUNT_INTERNAL_URL", "https://u:p@account.example"], ["SAKOOCLOUD_ACCOUNT_INTERNAL_URL", "nonsense"],
    ["MCP_RESOURCE_URL", "http://mcp.example/mcp"], ["MCP_RESOURCE_URL", "https://mcp.example"], ["MCP_RESOURCE_URL", "https://mcp.example/mcp?x=1"],
    ["MCP_AUTHORIZATION_SERVER", "http://account.example"], ["MCP_AUTHORIZATION_SERVER", "https://account.example/v1"],
    ["MCP_TO_ACCOUNT_INTERNAL_API_KEY", "internal secret\n"],
  ]) {
    assert.throws(() => loadSettings({ ...account, [name]: value }), (error) => error.message.includes(name) && !error.message.includes("internal secret"), `${name}=${value}`);
  }
  assert.throws(() => loadSettings({ PORT: "x", MCP_ALLOWED_ORIGINS: "x" }), /PORT[\s\S]*MCP_ALLOWED_ORIGINS/);
});

async function freePort() {
  const probe = net.createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

const run = (env) => spawn(process.execPath, ["dist/remote/main.js"], { env: { PATH: process.env.PATH, ...env }, stdio: ["ignore", "pipe", "pipe"] });

test("the process refuses to start on a bad value", async () => {
  const child = run({ PORT: "nope" });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  const [code] = await once(child, "close");
  assert.equal(code, 1);
  assert.match(stderr, /PORT must be a whole number/);
  assert.doesNotMatch(stderr, /at .*\.js/);
});

test("SIGTERM lets a running request finish, then the process ends", async (t) => {
  let arrived;
  const upstream = new Promise((done) => (arrived = done));
  const api = await startApi(t, {
    respond: async () => {
      arrived();
      await new Promise((done) => setTimeout(done, 500));
      return { data: [] };
    },
  });
  const port = await freePort();
  const child = run({ PORT: String(port), SAKOOCLOUD_API_URL: api.url });
  t.after(() => child.kill("SIGKILL"));
  let stdout = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; ; attempt++) {
    try {
      await send(url, { method: "GET", path: "/healthz", body: undefined });
      break;
    } catch (error) {
      if (attempt === 100) throw error;
      await new Promise((done) => setTimeout(done, 50));
    }
  }
  const exit = once(child, "close");
  const pending = send(url, { body: callOf("sakoocloud_list_projects", {}) });
  await upstream;
  const stoppedAt = Date.now();
  child.kill("SIGTERM");
  assert.equal((await pending).status, 200);
  assert.deepEqual(await exit, [0, null]);
  assert.ok(Date.now() - stoppedAt < 5000);
  const lines = stdout.trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(lines.at(-1).tool, "sakoocloud_list_projects");
  assert.ok(!stdout.includes(KEY));
});

test("nothing under src/remote reaches the credential store or the local tools", () => {
  const seen = new Map();
  const visit = (file, from) => {
    if (seen.has(file)) return;
    seen.set(file, from);
    const imports = [...readFileSync(file, "utf8").matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/g)].map((match) => match[1]);
    for (const target of imports) {
      if (target.startsWith(".") && !target.endsWith(".json")) visit(resolve(dirname(file), target.replace(/\.js$/, ".ts")), file);
      else seen.set(target, file);
    }
  };
  for (const name of readdirSync("src/remote")) visit(resolve("src/remote", name), "entry");
  assert.ok(seen.has(resolve("src/tools.ts")), "the walk follows imports");
  for (const banned of [resolve("src/config.ts"), resolve("src/tools/local.ts"), resolve("src/detect-runtime.ts"), resolve("src/server.ts"), "conf"]) {
    assert.equal(seen.get(banned), undefined, `${banned} is imported by ${seen.get(banned)}`);
  }
  assert.ok(![...seen.keys()].some((name) => name.startsWith("/") && /\blocalTools\b/.test(readFileSync(name, "utf8"))));
});

test("the npm package leaves the remote server out", () => {
  const [{ files }] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  const paths = files.map((file) => file.path);
  assert.ok(paths.includes("dist/index.js") && paths.includes("dist/mcp-server.js") && paths.includes("dist/tools/tasks.js"));
  assert.deepEqual(paths.filter((path) => /remote|Dockerfile|^src|^test/i.test(path)), []);
});
