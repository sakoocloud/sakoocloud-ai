import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { requiresUserConfirmation } from "../dist/security.js";
import { createServer } from "../dist/server.js";
import { tools } from "../dist/tools.js";

const projectId = "019b0000-0000-7000-8000-000000000001";
const appId = "019b0000-0000-7000-8000-000000000002";

async function connect(t, api, confirm) {
  const server = createServer(api);
  const client = new Client({ name: "billing-test", version: "1.0.0" }, { capabilities: confirm ? { elicitation: { form: {} } } : {} });
  if (confirm) client.setRequestHandler(ElicitRequestSchema, confirm);
  const [a, b] = InMemoryTransport.createLinkedPair();
  t.after(async () => {
    await client.close();
    await server.close();
  });
  await server.connect(b);
  await client.connect(a);
  return client;
}
const accept = async () => ({ action: "accept", content: { confirm: true } });
const read = async (client, tool, args) => {
  const result = await client.callTool({ name: `sakoocloud_${tool}`, arguments: args });
  assert.equal(result.isError, undefined, result.content[0].text);
  return JSON.parse(result.content[0].text);
};

test("billing stays read-only: nothing that buys, switches, tops up or cancels is exported", () => {
  const names = tools.map((t) => t.name);
  for (const name of names.filter((n) => /billing|plan|wallet|budget|addon|estimate|tier|backup_usage/.test(n))) {
    assert.doesNotMatch(name, /purchase|upgrade|downgrade_plan|switch|topup|top_up|cancel|set_budget|delete_budget|set_alert/, name);
  }
  assert.equal(names.includes("sakoocloud_get_addons"), false, "add-ons are retired: nothing to list for sale");
  for (const name of ["get_priced_tiers", "get_public_tiers", "estimate_price", "estimate_public_price", "get_plan_status", "get_wallet_forecast", "get_budget", "get_account_backup_usage"]) {
    assert.ok(names.includes(`sakoocloud_${name}`), name);
  }
});

test("public prices need no confirmation; balance-bearing reads do, yet are annotated read-only", async (t) => {
  assert.equal(requiresUserConfirmation("sakoocloud_get_public_tiers"), false);
  assert.equal(requiresUserConfirmation("sakoocloud_estimate_public_price"), false);
  assert.equal(requiresUserConfirmation("sakoocloud_get_priced_tiers"), false);
  assert.equal(requiresUserConfirmation("sakoocloud_estimate_price"), true);
  assert.equal(requiresUserConfirmation("sakoocloud_get_plan_status"), true);
  const client = await connect(t, {});
  const catalog = (await client.listTools()).tools;
  for (const name of ["sakoocloud_estimate_price", "sakoocloud_get_budget", "sakoocloud_get_public_tiers"]) {
    assert.deepEqual(catalog.find((x) => x.name === name).annotations, { readOnlyHint: true, destructiveHint: false }, name);
  }
});

test("estimate maps snake_case args to the SDK input, including a resize", async (t) => {
  const seen = [];
  const client = await connect(t, { async estimatePrice(input) { seen.push(input); return { monthly: 1, violations: [] }; } }, accept);
  await read(client, "estimate_price", {
    kind: "database", cpu_milli: 1500, memory_mi: 1024, disk_gb: 10, db_type: "postgres",
    backup: "12h", backup_keep: 5, autoscale_min: 1, autoscale_max: 3, resize_resource_id: appId, project_id: projectId,
  });
  assert.deepEqual(seen[0], {
    kind: "database", cpuMilli: 1500, memoryMi: 1024, diskGb: 10, replicas: undefined, autoscale: { min: 1, max: 3 },
    dbType: "postgres", backup: "12h", backupKeep: 5, excludeResourceId: appId, projectId,
  });
  const lone = await client.callTool({ name: "sakoocloud_estimate_price", arguments: { kind: "app", autoscale_min: 1 } });
  assert.equal(lone.isError, true, "min without max is refused before any request");
  assert.equal(seen.length, 1);
});

test("public estimate drops the account-bound keys the public endpoint rejects", async (t) => {
  const seen = [];
  const client = await connect(t, { async estimatePublicPrice(input) { seen.push(input); return { monthly: 1 }; } });
  await read(client, "estimate_public_price", { kind: "app", cpu_milli: 500, memory_mi: 1024 });
  assert.equal("excludeResourceId" in seen[0], false);
  assert.equal("projectId" in seen[0], false);
  assert.equal(seen[0].cpuMilli, 500);
});

test("priced tiers pass engine and project; usage reads go to the right SDK calls", async (t) => {
  const calls = [];
  const client = await connect(t, {
    async getPricedTiers(...a) { calls.push(["tiers", ...a]); return { tiers: [] }; },
    async getBackupUsage(...a) { calls.push(["backup", ...a]); return {}; },
    async listBackupSchedules(q) { calls.push(["schedules", q]); return { data: [] }; },
  });
  await read(client, "get_priced_tiers", { kind: "database", engine: "postgres", project_id: projectId });
  await read(client, "get_backup_usage", { resource_type: "disk", resource_id: appId });
  await read(client, "list_backup_schedules", { type: "database", limit: 5 });
  assert.deepEqual(calls[0], ["tiers", "database", { engine: "postgres", projectId }]);
  assert.deepEqual(calls[1], ["backup", "disk", appId]);
  assert.deepEqual(calls[2], ["schedules", { page: undefined, limit: 5, type: "database", q: undefined }]);
});

test("create_database forwards backup choices", async (t) => {
  const seen = [];
  const client = await connect(t, { async createDatabase(project, input) { seen.push([project, input]); return { id: "d" }; } }, accept);
  await read(client, "create_database", { project_id: projectId, name: "pg", type: "postgres", version: "16", storage_gb: 5, backup_schedule: null, backup_retention_days: 7 });
  assert.equal(seen[0][1].backup_schedule, null);
  assert.equal(seen[0][1].backup_retention_days, 7);
});

test("set_backup_schedule refuses a cron the API would reject", async (t) => {
  const seen = [];
  const client = await connect(t, { async setBackupSchedule(db, schedule) { seen.push([db, schedule]); return {}; } }, accept);
  const bad = await client.callTool({ name: "sakoocloud_set_backup_schedule", arguments: { db_id: appId, schedule: "0 3 * * *" } });
  assert.equal(bad.isError, true);
  assert.equal(seen.length, 0);
  await read(client, "set_backup_schedule", { db_id: appId, schedule: "0 */12 * * *" });
  await read(client, "set_backup_schedule", { db_id: appId, schedule: null });
  assert.deepEqual(seen, [[appId, "0 */12 * * *"], [appId, null]]);
});

test("usage hides only the inactive DNS zone quota without changing the SDK response", async (t) => {
  const payload = { plan: "fp-start", usage: { dnsZones: { used: 1, limit: 5 }, apps: { used: 2, limit: 10 } }, other: { dnsZones: "preserved" } };
  const before = structuredClone(payload);
  const calls = [];
  const client = await connect(t, { async getUsage(project) { calls.push(project); return payload; } });
  assert.deepEqual(await read(client, "get_usage", { project_id: projectId }), {
    plan: "fp-start", usage: { apps: { used: 2, limit: 10 } }, other: { dnsZones: "preserved" },
  });
  assert.deepEqual(calls, [projectId]);
  assert.deepEqual(payload, before);
});

test("usage preserves missing or non-object usage values", async (t) => {
  for (const payload of [{ plan: "fp-start" }, { usage: null }, { usage: [] }, { usage: { apps: { used: 1 } } }]) {
    const client = await connect(t, { async getUsage() { return payload; } });
    assert.deepEqual(await read(client, "get_usage", {}), payload);
  }
});

test("plans omit legacy zone limits but keep current package quotas", async (t) => {
  const plans = [{ slug: "fp-start", quotas: { maxBuckets: 2, maxDnsZones: 1 } }, { slug: "old" }];
  const client = await connect(t, { async getPlans() { return plans; } });
  assert.deepEqual(await read(client, "get_plans", {}), [{ slug: "fp-start", quotas: { maxBuckets: 2 } }, { slug: "old" }]);
  assert.equal(plans[0].quotas.maxDnsZones, 1);
});
