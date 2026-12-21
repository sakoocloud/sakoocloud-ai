import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("a token refresh saves the new tokens and keeps the login file private", { skip: process.platform === "win32" }, async (t) => {
  const environment = { ...process.env };
  const umask = process.umask(0o022);
  const home = mkdtempSync(join(tmpdir(), "sakoo-ai-"));
  const api = createServer((request, response) => {
    const refresh = request.url === "/v1/auth/refresh";
    const allowed = refresh || request.headers.authorization === "Bearer new";
    response.writeHead(allowed ? 200 : 401, { "content-type": "application/json" });
    response.end(JSON.stringify({ data: refresh ? { access_token: "new", refresh_token: "new-refresh" } : [], status: 200 }));
  }).listen(0, "127.0.0.1");
  t.after(() => {
    api.close();
    process.env = environment;
    process.umask(umask);
    rmSync(home, { recursive: true, force: true });
  });
  await once(api, "listening");

  // conf reads the home directory once, when it loads, so it and config.js are imported only after the change.
  process.env.HOME = home;
  process.env.XDG_CONFIG_HOME = join(home, "config");
  process.env.SAKOOCLOUD_API_URL = process.env.SAKOOCLOUD_ACCOUNT_URL = `http://127.0.0.1:${api.address().port}`;
  delete process.env.SAKOOCLOUD_API_KEY;
  delete process.env.SAKOOCLOUD_TOKEN;

  // What `sakoo login` leaves behind.
  const { default: Conf } = await import("conf");
  const login = new Conf({ projectName: "sakoocloud", configFileMode: 0o600 });
  assert.ok(login.path.startsWith(home));
  // Only a three-part (JWT) token is refreshed; an API key never is.
  login.set({ token: "o.l.d", refreshToken: "old-refresh" });

  const { createClient } = await import("../dist/config.js");
  await createClient().getProjects();

  assert.equal(login.get("token"), "new");
  assert.equal(login.get("refreshToken"), "new-refresh");
  assert.equal(statSync(login.path).mode & 0o777, 0o600);
});
