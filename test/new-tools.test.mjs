import assert from "node:assert/strict";
import test from "node:test";
import { connect, accept } from "./helpers.mjs";

const appId = "019b0000-0000-7000-8000-000000000001";
const deployId = "019b0000-0000-7000-8000-000000000002";
const bucketId = "019b0000-0000-7000-8000-000000000003";
const keyId = "019b0000-0000-7000-8000-000000000004";
const dbId = "019b0000-0000-7000-8000-000000000005";

const call = (client, tool, args) => client.callTool({ name: `sakoocloud_${tool}`, arguments: args });
const body = (result) => JSON.parse(result.content[0].text);

// tool, args, SDK method, expected SDK args, class
const cases = [
  ["get_app_diagnosis", { app_id: appId }, "getAppDiagnosis", [appId], "read"],
  ["get_app_replicas", { app_id: appId }, "getAppReplicas", [appId], "read"],
  ["get_runtime_versions", {}, "getRuntimeVersions", [], "read"],
  ["list_storage_regions", {}, "listStorageRegions", [], "read"],
  ["get_storage_pricing", {}, "getStoragePricing", [], "read"],
  ["get_registry_pricing", {}, "getRegistryPricing", [], "read"],
  ["get_bucket_policy", { bucket_id: bucketId }, "getBucketPolicy", [bucketId], "read"],
  ["list_bucket_keys", { bucket_id: bucketId }, "listBucketKeys", [bucketId], "read"],
  ["get_database_tls", { db_id: dbId }, "getDatabaseTls", [dbId], "read"],
  ["list_database_extensions", { db_id: dbId }, "listDatabaseExtensions", [dbId], "read"],
  ["set_bucket_policy", { bucket_id: bucketId, policy: { Version: "1" } }, "setBucketPolicy", [bucketId, { Version: "1" }], "write"],
  ["set_database_tls", { db_id: dbId, enabled: true, required: true }, "setDatabaseTls", [dbId, { enabled: true, required: true }], "write"],
  ["set_database_tls", { db_id: dbId, required: false }, "setDatabaseTls", [dbId, { required: false }], "write"],
  ["enable_database_extension", { db_id: dbId, name: "pg_trgm" }, "enableDatabaseExtension", [dbId, "pg_trgm"], "write"],
  ["upgrade_database_image", { db_id: dbId, enable_after: ["postgis"] }, "upgradeDatabaseImage", [dbId, ["postgis"]], "write"],
  ["upgrade_database_image", { db_id: dbId }, "upgradeDatabaseImage", [dbId, undefined], "write"],
  ["set_app_allowlist", { app_id: appId, sources: ["10.0.0.0/8", "2001:db8::1", "1.2.3.4"] }, "setAppAllowlist", [appId, ["10.0.0.0/8", "2001:db8::1", "1.2.3.4"]], "write"],
  ["set_app_allowlist", { app_id: appId, sources: [] }, "setAppAllowlist", [appId, []], "write"],
  ["delete_bucket_policy", { bucket_id: bucketId }, "deleteBucketPolicy", [bucketId], "destructive"],
  ["delete_bucket_key", { bucket_id: bucketId, key_id: keyId }, "deleteBucketKey", [bucketId, keyId], "destructive"],
  ["disable_database_extension", { db_id: dbId, name: "pg_trgm" }, "disableDatabaseExtension", [dbId, "pg_trgm"], "destructive"],
  ["cancel_deployment", { app_id: appId, deploy_id: deployId }, "cancelDeployment", [appId, deployId], "destructive"],
];

for (const [tool, args, method, expected, kind] of cases) {
  test(`${tool} calls ${method} with the right arguments (${kind})`, async (t) => {
    const calls = [];
    let confirmations = 0;
    const api = {
      async [method](...received) {
        calls.push(received);
        return method === "listBucketKeys" ? [{ id: keyId, name: "ci", permissions: ["read"], secret: "x" }] : {};
      },
    };
    const { client } = await connect(t, api, async () => {
      confirmations++;
      return accept();
    });
    const result = await call(client, tool, args);
    assert.equal(result.isError, undefined, result.content[0].text);
    assert.deepEqual(calls, [expected]);
    assert.equal(confirmations, kind === "read" ? 0 : 1);

    const listed = (await client.listTools()).tools.find((entry) => entry.name === `sakoocloud_${tool}`);
    assert.equal(listed.annotations.readOnlyHint, kind === "read");
    assert.equal(listed.annotations.destructiveHint, kind === "destructive");
  });
}

test("write and destructive tools refuse without approval", async (t) => {
  let called = false;
  const { client } = await connect(t, { async deleteBucketKey() { called = true; } }, async () => ({ action: "decline" }));
  assert.equal((await call(client, "delete_bucket_key", { bucket_id: bucketId, key_id: keyId })).isError, true);
  assert.equal(called, false);
});

test("bucket key list returns id, name and permissions only", async (t) => {
  const { client } = await connect(t, { async listBucketKeys() { return [{ id: keyId, name: "ci", permissions: ["read"], secret: "x" }]; } });
  assert.deepEqual(body(await call(client, "list_bucket_keys", { bucket_id: bucketId })), { keys: [{ id: keyId, name: "ci", permissions: ["read"] }] });
});

test("inputs are validated at the boundary", async (t) => {
  const { client } = await connect(t, {}, accept);
  const bad = [
    ["set_app_allowlist", { app_id: appId, sources: ["not-an-ip"] }],
    ["set_app_allowlist", { app_id: appId, sources: ["10.0.0.0/33"] }],
    ["set_app_allowlist", { app_id: appId, sources: ["1.2.3.4/8/9"] }],
    ["set_app_allowlist", { app_id: appId, sources: Array(51).fill("1.2.3.4") }],
    ["enable_database_extension", { db_id: dbId, name: "Bad-Name" }],
    ["set_database_tls", { db_id: dbId, enabled: false }],
    ["set_database_tls", { db_id: dbId }],
    ["delete_bucket_key", { bucket_id: "../x", key_id: keyId }],
    ["set_bucket_policy", { bucket_id: bucketId, policy: "text" }],
    ["create_app", { project_id: appId, name: "x", runtime: "cobol" }],
  ];
  for (const [tool, args] of bad) assert.equal((await call(client, tool, args)).isError, true, `${tool} ${JSON.stringify(args)}`);
});

test("a null bucket policy is reported as null", async (t) => {
  const { client } = await connect(t, { async getBucketPolicy() { return null; } });
  assert.deepEqual(body(await call(client, "get_bucket_policy", { bucket_id: bucketId })), { policy: null });
});

test("create_app lists the runtimes and update_app accepts internal_only", async (t) => {
  const seen = [];
  const { client } = await connect(t, {
    async updateApp(...args) { seen.push(args); return {}; },
  }, accept);
  const { tools } = await client.listTools();
  const create = tools.find((tool) => tool.name === "sakoocloud_create_app");
  assert.ok(create.inputSchema.properties.runtime.enum.includes("tanstack-start"));
  assert.match(create.inputSchema.properties.runtime.description, /sakoocloud_detect_runtime/);
  assert.equal((await call(client, "update_app", { app_id: appId, internal_only: true })).isError, undefined);
  assert.deepEqual(seen, [[appId, { internal_only: true }]]);
});

test("bucket size cap is 1024 GB", async (t) => {
  const { client } = await connect(t, { async createBucket() { return {}; } }, accept);
  assert.equal((await call(client, "create_bucket", { project_id: appId, name: "abc", sizeGb: 1024 })).isError, undefined);
  assert.equal((await call(client, "create_bucket", { project_id: appId, name: "abc", sizeGb: 1025 })).isError, true);
});

test("diagnose gathers a failed deployment and redacts log lines", async (t) => {
  const calls = [];
  const { client } = await connect(t, {
    async getApp() { return { id: appId, name: "shop", status: "failed", runtime: "nextjs", url: "https://x", slug: "s", projectId: "p" }; },
    async getAppDiagnosis() { return { state: "image_pull", reason: "ErrImagePull", exitCode: null, restarts: 0, lastTerminatedAt: null, messageFa: null }; },
    async getDeployments(...args) {
      calls.push(["getDeployments", ...args]);
      return { data: [
        { id: "older", status: "running", errorMessage: null, startedAt: "2026-01-01T00:00:00Z", finishedAt: null },
        { id: deployId, status: "failed", errorMessage: "boom password=hunter2", startedAt: "2026-02-01T00:00:00Z", finishedAt: null },
      ], total: 2, page: 1, limit: 10 };
    },
    async getBuildLogs(...args) {
      calls.push(["getBuildLogs", ...args]);
      return { lines: Array.from({ length: 100 }, (_, i) => (i === 99 ? "DB password=hunter2" : `line ${i}`)), cursor: 100, done: true };
    },
    async getRuntimeLogs() { throw new Error("must not be called for a non-crashing app"); },
  }, accept);
  const result = await call(client, "diagnose", { app_id: appId });
  assert.equal(result.isError, undefined, result.content[0].text);
  const out = body(result);
  assert.deepEqual(out.app, { id: appId, name: "shop", status: "failed", runtime: "nextjs" });
  assert.equal(out.diagnosis.state, "image_pull");
  assert.equal(out.deployment.id, deployId);
  assert.equal(out.buildLogTail.length, 80);
  assert.equal(out.buildLogTail.at(-1), "DB [REDACTED]");
  assert.equal(out.runtimeLogTail, null);
  assert.doesNotMatch(result.content[0].text, /hunter2/);
  assert.ok(out.nextSteps.some((step) => /registry credentials/.test(step)));
  assert.deepEqual(calls[1], ["getBuildLogs", appId, deployId, 0]);
});

test("diagnose survives rejected sub-calls and reads runtime logs for a crashing app", async (t) => {
  const { client } = await connect(t, {
    async getApp() { throw new Error("app lookup down"); },
    async getAppDiagnosis() { return { state: "crashing", reason: "Error", exitCode: 1, restarts: 5, lastTerminatedAt: null, messageFa: null }; },
    async getDeployment(app, dep) { assert.deepEqual([app, dep], [appId, deployId]); throw new Error("deployment down"); },
    async getRuntimeLogs(app, lines) {
      assert.deepEqual([app, lines], [appId, 80]);
      return ["starting", "token=abc123"];
    },
  }, accept);
  const result = await call(client, "diagnose", { app_id: appId, deploy_id: deployId });
  assert.equal(result.isError, undefined, result.content[0].text);
  const out = body(result);
  assert.equal(out.app, "unavailable");
  assert.equal(out.deployment, "unavailable");
  assert.deepEqual(out.runtimeLogTail, ["starting", "[REDACTED]"]);
  assert.ok(out.nextSteps.some((step) => /unavailable/.test(step)));
  assert.match(out.nextSteps.at(-1), /Ask the user/);
});

test("diagnose is a confirmed read, not a low-risk one", async (t) => {
  let confirmations = 0;
  const api = { async getApp() { return { id: appId, name: "a", status: "running", runtime: "go" }; }, async getAppDiagnosis() { return { state: "healthy" }; }, async getDeployments() { return { data: [] }; } };
  const { client } = await connect(t, api, async () => { confirmations++; return accept(); });
  const listed = (await client.listTools()).tools.find((tool) => tool.name === "sakoocloud_diagnose");
  assert.deepEqual(listed.annotations, { readOnlyHint: true, destructiveHint: false });
  const out = body(await call(client, "diagnose", { app_id: appId }));
  assert.equal(out.deployment, null);
  assert.equal(confirmations, 1);
});

test("without a login the server starts and every API tool explains how to log in", async (t) => {
  const { client } = await connect(t, null, accept);
  const { tools } = await client.listTools();
  assert.ok(tools.length > 190);
  for (const name of ["sakoocloud_whoami", "sakoocloud_delete_bucket_key", "sakoocloud_diagnose"]) {
    const result = await client.callTool({ name, arguments: { app_id: appId, bucket_id: bucketId, key_id: keyId } });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Not logged in to SakooCloud\. Ask the user to run `npx -y @sakoocloud\/cli login`/);
    assert.match(result.content[0].text, /سرور MCP را دوباره راه‌اندازی کنید/);
  }
});
