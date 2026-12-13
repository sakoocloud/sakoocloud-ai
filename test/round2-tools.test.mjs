import assert from "node:assert/strict";
import test from "node:test";
import { connect, accept } from "./helpers.mjs";

const id = (n) => `019b0000-0000-7000-8000-0000000001${String(n).padStart(2, "0")}`;
const domainId = id(1);
const recordId = id(2);
const appId = id(3);
const dbId = id(4);
const bucketId = id(5);
const projectId = id(6);
const ticketId = id(7);
const drainId = id(8);
const keyId = id(9);
const migrationId = id(10);
const registryId = id(11);
const functionId = id(12);
const deployId = id(13);
const bucketDomainId = id(14);
const categoryId = id(15);

const call = (client, tool, args) => client.callTool({ name: `sakoocloud_${tool}`, arguments: args });
const body = (result) => JSON.parse(result.content[0].text);

// The SDK drops undefined fields on the wire, so compare without them.
const strip = (value) => {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, strip(v)]));
  }
  return value;
};

const record = {
  type: "A",
  name: "www",
  value: [{ ip: "1.2.3.4", weight: 2 }],
  ttl: 300,
  proxied: true,
};
const recordWire = { type: "A", name: "www", value: [{ ip: "1.2.3.4", weight: 2 }], ttl: 300, proxied: true };

// tool, args, SDK method path, expected SDK args, class (read | confirmed-read | write | destructive)
const cdn = [
  ["list_cdn_plans", {}, "cdn.listPlans", [], "read"],
  ["list_cdn_domains", { page: 2, per_page: 10, q: "shop" }, "cdn.listDomains", [{ page: 2, perPage: 10, q: "shop" }], "read"],
  ["get_cdn_domain", { domain_id: domainId }, "cdn.getDomain", [domainId], "read"],
  ["add_cdn_domain", { name: "example.ir", plan: "basic" }, "cdn.createDomain", [{ name: "example.ir", plan: "basic" }], "write"],
  ["verify_cdn_domain", { domain_id: domainId }, "cdn.verifyDomain", [domainId], "write"],
  ["delete_cdn_domain", { domain_id: domainId }, "cdn.deleteDomain", [domainId], "destructive"],
  ["purge_cdn_cache", { domain_id: domainId }, "cdn.purgeCache", [domainId, {}], "destructive"],
  ["purge_cdn_cache", { domain_id: domainId, urls: ["https://example.ir/a"] }, "cdn.purgeCache", [domainId, { urls: ["https://example.ir/a"] }], "destructive"],
  ["get_cdn_metrics", { domain_id: domainId, range: "7d" }, "cdn.getDomainMetrics", [domainId, { range: "7d" }], "read"],
  ["list_cdn_dns_records", { domain_id: domainId }, "cdn.dns.listRecords", [domainId], "read"],
  ["create_cdn_dns_record", { domain_id: domainId, ...record }, "cdn.dns.createRecord", [domainId, recordWire], "write"],
  [
    "create_cdn_dns_record",
    { domain_id: domainId, type: "TLSA", name: "_443._tcp", value: { usage: "3", selector: "1", matching_type: "1", certificate: "ab" }, ttl: 120, proxied: false, host_header: "dest", port: null, upstream_protocol: "https", load_balancing: { response: "multi", order: "weighted", geo: "none" } },
    "cdn.dns.createRecord",
    [domainId, { type: "TLSA", name: "_443._tcp", value: { usage: "3", selector: "1", matchingType: "1", certificate: "ab" }, ttl: 120, proxied: false, hostHeader: "dest", port: null, upstreamProtocol: "https", loadBalancing: { response: "multi", order: "weighted", geo: "none" } }],
    "write",
  ],
  ["update_cdn_dns_record", { domain_id: domainId, record_id: recordId, ...record }, "cdn.dns.updateRecord", [domainId, recordId, recordWire], "write"],
  ["delete_cdn_dns_record", { domain_id: domainId, record_id: recordId }, "cdn.dns.deleteRecord", [domainId, recordId], "destructive"],
  ["set_cdn_dns_record_proxy", { domain_id: domainId, record_id: recordId, proxied: false }, "cdn.dns.setRecordProxy", [domainId, recordId, { proxied: false }], "write"],
  ["get_cdn_ssl", { domain_id: domainId }, "cdn.ssl.get", [domainId], "read"],
  [
    "update_cdn_ssl",
    { domain_id: domainId, https: true, certificate_id: "managed", edge_redirect: true, hsts: { enabled: true, max_age: 12, subdomains: false, preload: false }, min_tls: "1.2", http3: true, replace_http: false, key_type: "ec", ja3_fingerprint: false, confirm_preload: false, confirm_subdomains: false, confirm_hsts_lockout: true },
    "cdn.ssl.update",
    [domainId, { https: true, certificateId: "managed", edgeRedirect: true, hsts: { enabled: true, maxAge: 12, subdomains: false, preload: false }, minTls: "1.2", http3: true, replaceHttp: false, keyType: "ec", ja3Fingerprint: false, confirmPreload: false, confirmSubdomains: false, confirmHstsLockout: true }],
    "write",
  ],
  ["list_cdn_ssl_orders", { domain_id: domainId }, "cdn.ssl.listOrders", [domainId], "read"],
  ["retry_cdn_ssl_order", { domain_id: domainId }, "cdn.ssl.retryOrder", [domainId], "write"],
  ["get_cdn_caching", { domain_id: domainId }, "cdn.caching.get", [domainId], "read"],
  [
    "update_cdn_caching",
    { domain_id: domainId, developer_mode: false, always_online: true, max_size_bytes: 1024, mode: "uri", success_ttl: "1h", error_ttl: "30s", browser_ttl: "default", ignore_set_cookie: true, cookie_keys: "a", include_query_args: true, query_keys: "b" },
    "cdn.caching.update",
    [domainId, { developerMode: false, alwaysOnline: true, maxSizeBytes: 1024, mode: "uri", successTtl: "1h", errorTtl: "30s", browserTtl: "default", ignoreSetCookie: true, cookieKeys: "a", includeQueryArgs: true, queryKeys: "b" }],
    "write",
  ],
  ["get_cdn_firewall_settings", { domain_id: domainId }, "cdn.firewall.getSettings", [domainId], "read"],
  ["list_cdn_firewall_rules", { domain_id: domainId, page: 1, per_page: 20, q: "x" }, "cdn.firewall.listRules", [domainId, { page: 1, perPage: 20, q: "x" }], "read"],
  ["get_cdn_waf_settings", { domain_id: domainId }, "cdn.waf.getSettings", [domainId], "read"],
  ["list_cdn_waf_rules", { domain_id: domainId }, "cdn.waf.listRules", [domainId, {}], "read"],
  ["get_cdn_ddos_settings", { domain_id: domainId }, "cdn.ddos.getSettings", [domainId], "read"],
  ["get_cdn_rate_limit_settings", { domain_id: domainId }, "cdn.rateLimit.getSettings", [domainId], "read"],
  ["get_cdn_traffic_report", { domain_id: domainId, period: "24h", subdomain: "api" }, "cdn.reports.getTrafficReport", [domainId, { period: "24h", subdomain: "api" }], "read"],
  ["get_cdn_status_report", { domain_id: domainId, since: "2026-12-01T00:00:00Z", until: "2026-12-02T00:00:00Z" }, "cdn.reports.getStatusReport", [domainId, { since: "2026-12-01T00:00:00Z", until: "2026-12-02T00:00:00Z" }], "read"],
  ["get_cdn_error_logs", { domain_id: domainId, period: "1h" }, "cdn.reports.getErrorLogs", [domainId, { period: "1h" }], "confirmed-read"],
  ["run_cdn_troubleshoot", { domain_id: domainId }, "cdn.troubleshoots.create", [domainId], "write"],
  ["get_cdn_troubleshoot", { domain_id: domainId }, "cdn.troubleshoots.latest", [domainId], "read"],
];

const support = [
  ["list_ticket_departments", {}, "tickets.listDepartments", [], "read"],
  ["list_ticket_categories", {}, "tickets.listCategories", [], "read"],
  ["list_tickets", { status: "PENDING", q: "billing", page: 1, limit: 20 }, "tickets.list", [{ status: "PENDING", q: "billing", page: 1, limit: 20 }], "read"],
  ["get_ticket", { ticket_id: ticketId }, "tickets.get", [ticketId], "read"],
  [
    "create_ticket",
    { subject: "Help", priority: "HIGH", category_id: categoryId, department_id: id(16), resource_arn: "arn:sakoo:app:x", message: "It is broken", attachment_urls: ["https://example.ir/a.png"] },
    "tickets.create",
    [{ subject: "Help", priority: "HIGH", categoryId, departmentId: id(16), resourceArn: "arn:sakoo:app:x", message: "It is broken", attachmentUrls: ["https://example.ir/a.png"] }],
    "write",
  ],
  ["reply_ticket", { ticket_id: ticketId, content: "More detail" }, "tickets.createMessage", [ticketId, { content: "More detail" }], "write"],
  ["close_ticket", { ticket_id: ticketId }, "tickets.close", [ticketId], "destructive"],
  ["list_migrations", { project_id: projectId, page: 1, limit: 5 }, "migrations.list", [projectId, { page: 1, limit: 5 }], "read"],
  ["get_migration", { migration_id: migrationId }, "migrations.get", [migrationId], "read"],
  ["list_data_migrations", { filter: "active", page: 1, limit: 5 }, "dataMigrations.list", [{ filter: "active", page: 1, limit: 5 }], "read"],
  ["get_data_migration", { data_migration_id: migrationId }, "dataMigrations.get", [migrationId], "read"],
  ["list_log_drains", { app_id: appId }, "logDrains.list", [appId], "read"],
  ["update_log_drain", { app_id: appId, drain_id: drainId, format: "otlp", url: "https://logs.example.ir/in", enabled: false }, "logDrains.update", [appId, drainId, { format: "otlp", url: "https://logs.example.ir/in", enabled: false }], "write"],
  ["delete_log_drain", { app_id: appId, drain_id: drainId }, "logDrains.delete", [appId, drainId], "destructive"],
  ["test_log_drain", { app_id: appId, drain_id: drainId }, "logDrains.test", [appId, drainId], "write"],
  ["list_ai_models", {}, "aiGateway.listModels", [], "read"],
  ["list_ai_keys", { page: 1, limit: 10 }, "aiGateway.listKeys", [{ page: 1, limit: 10 }], "read"],
  ["delete_ai_key", { key_id: keyId }, "aiGateway.deleteKey", [keyId], "destructive"],
  ["get_ai_usage_summary", { key_id: keyId, start_date: "2026-12-01", end_date: "2026-12-08T10:00:00Z" }, "aiGateway.getUsageSummary", [{ keyId, startDate: "2026-12-01", endDate: "2026-12-08T10:00:00Z" }], "read"],
];

const gaps = [
  ["get_platform_status", {}, "getPlatformStatus", [], "read"],
  ["list_project_attention", {}, "listProjectAttention", [], "read"],
  ["get_project_activity_summary", { project_id: projectId, days: 30 }, "getProjectActivitySummary", [projectId, { days: 30 }], "read"],
  ["get_project_pool_usage", { project_id: projectId }, "getProjectPoolUsage", [projectId], "read"],
  ["list_app_events", { app_id: appId, limit: 20 }, "getAppEvents", [appId, { limit: 20 }], "read"],
  ["get_app_log_history", { app_id: appId, range: "1h", limit: 50, q: "boom", level: "error", pod: "a-1", container: "app", previous: true }, "getAppLogHistory", [appId, { range: "1h", limit: 50, q: "boom", level: "error", pod: "a-1", container: "app", previous: "true" }], "confirmed-read"],
  ["get_app_log_history", { app_id: appId, previous: false }, "getAppLogHistory", [appId, { previous: "false" }], "confirmed-read"],
  ["get_deployment_vulnerabilities", { app_id: appId, deploy_id: deployId }, "getDeploymentVulnerabilities", [appId, deployId], "read"],
  ["retry_domain_ssl", { app_id: appId, domain_id: bucketDomainId, method: "dns01" }, "retryDomainSsl", [appId, bucketDomainId, { method: "dns01" }], "write"],
  ["retry_domain_ssl", { app_id: appId, domain_id: bucketDomainId }, "retryDomainSsl", [appId, bucketDomainId, {}], "write"],
  ["check_app_name", { name: "my-shop" }, "checkAppNameAvailability", [{ name: "my-shop" }], "read"],
  ["list_database_events", { db_id: dbId }, "listDatabaseEvents", [dbId], "read"],
  ["retry_database", { db_id: dbId }, "retryDatabase", [dbId], "write"],
  ["list_database_linked_apps", { db_id: dbId }, "listDatabaseLinkedApps", [dbId], "read"],
  ["get_database_params", { db_id: dbId }, "getDatabaseParams", [dbId], "read"],
  ["update_database_params", { db_id: dbId, params: { max_connections: 200, wal_level: "replica" } }, "updateDatabaseParams", [dbId, { params: { max_connections: 200, wal_level: "replica" } }], "write"],
  ["get_database_log_history", { db_id: dbId, range: "6h", limit: 100 }, "getDatabaseLogHistory", [dbId, { range: "6h", limit: 100 }], "confirmed-read"],
  ["list_kafka_topics", { db_id: dbId }, "listKafkaTopics", [dbId], "read"],
  ["list_meili_indexes", { db_id: dbId }, "listMeiliIndexes", [dbId], "read"],
  ["list_bucket_domains", { bucket_id: bucketId }, "listBucketDomains", [bucketId], "read"],
  ["add_bucket_domain", { bucket_id: bucketId, domain: "cdn.example.ir" }, "addBucketDomain", [bucketId, { domain: "cdn.example.ir" }], "write"],
  ["verify_bucket_domain", { bucket_id: bucketId, domain_id: bucketDomainId }, "verifyBucketDomain", [bucketId, bucketDomainId], "write"],
  ["delete_bucket_domain", { bucket_id: bucketId, domain_id: bucketDomainId }, "deleteBucketDomain", [bucketId, bucketDomainId], "destructive"],
  ["list_registry_tags", { registry_id: registryId, repository: "team/app", page: 2, limit: 10 }, "listRegistryTags", [registryId, { repository: "team/app", page: 2, limit: 10 }], "read"],
  ["list_registry_artifacts", { registry_id: registryId, repository: "team/app" }, "listRegistryArtifacts", [registryId, { repository: "team/app" }], "read"],
  ["test_function_request", { function_id: functionId, method: "POST", path: "/hook?x=1" }, "testFunctionRequest", [functionId, { method: "POST", path: "/hook?x=1" }], "write"],
  ["get_function_build_logs", { function_id: functionId, cursor: "c1" }, "getFunctionBuildLogs", [functionId, { cursor: "c1" }], "confirmed-read"],
  ["get_billing_profile", {}, "getBillingProfile", [], "confirmed-read"],
  ["get_invoice", { invoice_id: "INV-2026-0001" }, "getInvoice", ["INV-2026-0001"], "confirmed-read"],
  ["list_agent_plans", {}, "listAgentPlans", [], "read"],
  ["get_current_agent_plan", {}, "getCurrentAgentPlan", [], "read"],
];

const cases = [...cdn, ...support, ...gaps];

// Log tools map over `lines`, so they need a log-shaped reply.
const SECRET_LINE = "connect postgres://admin:hunter2@db:5432/app";
const LOG_REPLIES = {
  getAppLogHistory: { lines: [{ t: 1, line: SECRET_LINE }] },
  getDatabaseLogHistory: { lines: [{ t: 1, line: SECRET_LINE }] },
  getFunctionBuildLogs: { lines: [SECRET_LINE], cursor: "c2", done: false, gapped: false },
};

for (const [tool, method, args] of [
  ["get_app_log_history", "getAppLogHistory", { app_id: "019b0000-0000-7000-8000-000000000103" }],
  ["get_database_log_history", "getDatabaseLogHistory", { db_id: "019b0000-0000-7000-8000-000000000104" }],
  ["get_function_build_logs", "getFunctionBuildLogs", { function_id: "019b0000-0000-7000-8000-000000000112" }],
]) {
  test(`${tool} redacts credentials in log lines`, async (t) => {
    const { client } = await connect(t, apiFor(method, []), async () => accept());
    const text = (await call(client, tool, args)).content[0].text;
    assert.ok(!text.includes("hunter2"), text);
  });
}

function apiFor(path, calls) {
  const parts = path.split(".");
  const api = {};
  let node = api;
  for (const part of parts.slice(0, -1)) node = node[part] = {};
  node[parts.at(-1)] = async (...received) => {
    calls.push(received);
    return LOG_REPLIES[path] ?? {};
  };
  return api;
}

for (const [tool, args, method, expected, kind] of cases) {
  test(`${tool} ${JSON.stringify(args).slice(0, 60)} calls ${method} (${kind})`, async (t) => {
    const calls = [];
    let confirmations = 0;
    const { client } = await connect(t, apiFor(method, calls), async () => {
      confirmations++;
      return accept();
    });
    const result = await call(client, tool, args);
    assert.equal(result.isError, undefined, result.content[0].text);
    assert.deepEqual(strip(calls), [expected]);
    assert.equal(confirmations, kind === "read" ? 0 : 1);

    const listed = (await client.listTools()).tools.find((entry) => entry.name === `sakoocloud_${tool}`);
    assert.equal(listed.annotations.readOnlyHint, kind === "read" || kind === "confirmed-read");
    assert.equal(listed.annotations.destructiveHint, kind === "destructive");
  });
}

test("every new tool has at least one row", async (t) => {
  const { client } = await connect(t, {}, accept);
  const covered = new Set(cases.map(([tool]) => `sakoocloud_${tool}`));
  const newNames = [...cdn, ...support, ...gaps].map(([tool]) => `sakoocloud_${tool}`);
  const listed = new Set((await client.listTools()).tools.map((tool) => tool.name));
  for (const name of newNames) assert.ok(listed.has(name), `${name} is registered`);
  assert.equal(covered.size, 30 + 19 + 29);
});

test("money moves and secret-minting methods are not reachable as tools", async (t) => {
  const { client } = await connect(t, {}, accept);
  const names = (await client.listTools()).tools.map((tool) => tool.name);
  const forbidden = [
    /pay_invoice/, /purchase_agent_plan/, /issue_invoice/, /change_cdn_plan/, /quote_add_?on/,
    /get_bucket_key_credentials/, /database_companion/, /create_meili_key/, /reveal_cdn_origin/, /origin_certificate_key/,
    /create_ai_key/, /rotate_ai_key/, /create_log_drain/, /rotate_log_drain_secret/,
  ];
  for (const name of names) for (const pattern of forbidden) assert.doesNotMatch(name, pattern, name);
  assert.equal(new Set(names).size, names.length, "tool names are unique");
});

test("update_log_drain does not accept request headers", async (t) => {
  const { client } = await connect(t, {}, accept);
  const update = (await client.listTools()).tools.find((tool) => tool.name === "sakoocloud_update_log_drain");
  assert.equal("headers" in update.inputSchema.properties, false);
});

test("inputs are validated at the boundary", async (t) => {
  let called = false;
  const spy = async () => { called = true; return {}; };
  const { client } = await connect(t, {
    cdn: { getDomain: spy, purgeCache: spy, createDomain: spy, dns: { createRecord: spy } },
    tickets: { create: spy },
    testFunctionRequest: spy,
    updateDatabaseParams: spy,
  }, accept);
  const bad = [
    ["get_cdn_domain", { domain_id: "../x" }],
    ["purge_cdn_cache", { domain_id: domainId, urls: [] }],
    ["purge_cdn_cache", { domain_id: domainId, urls: Array(51).fill("https://example.ir/") }],
    ["purge_cdn_cache", { domain_id: domainId, urls: ["not a url"] }],
    ["add_cdn_domain", { name: "example.ir", plan: "free" }],
    ["add_cdn_domain", { name: "not a domain", plan: "basic" }],
    ["create_cdn_dns_record", { domain_id: domainId, ...record, ttl: 301 }],
    ["create_cdn_dns_record", { domain_id: domainId, ...record, type: "SOA" }],
    ["create_ticket", { subject: "x", priority: "HIGH", category_id: categoryId, message: "hello there" }],
    ["create_ticket", { subject: "Help me", priority: "URGENT", category_id: categoryId, message: "hello there" }],
    ["test_function_request", { function_id: functionId, method: "GET", path: "//evil.example" }],
    ["test_function_request", { function_id: functionId, method: "TRACE", path: "/" }],
    ["update_database_params", { db_id: dbId, params: {} }],
    ["get_cdn_status_report", { domain_id: domainId, period: "1y" }],
  ];
  for (const [tool, args] of bad) assert.equal((await call(client, tool, args)).isError, true, `${tool} ${JSON.stringify(args)}`);
  assert.equal(called, false);
});

test("write and destructive tools refuse without approval", async (t) => {
  let called = false;
  const { client } = await connect(t, { cdn: { async deleteDomain() { called = true; } }, tickets: { async close() { called = true; } } }, async () => ({ action: "decline" }));
  assert.equal((await call(client, "delete_cdn_domain", { domain_id: domainId })).isError, true);
  assert.equal((await call(client, "close_ticket", { ticket_id: ticketId })).isError, true);
  assert.equal(called, false);
});

test("void SDK methods report success and a missing troubleshoot run is null", async (t) => {
  const { client } = await connect(t, {
    cdn: { async deleteDomain() {}, troubleshoots: { async latest() { return null; } } },
  }, accept);
  assert.deepEqual(body(await call(client, "delete_cdn_domain", { domain_id: domainId })), { success: true });
  assert.deepEqual(body(await call(client, "get_cdn_troubleshoot", { domain_id: domainId })), { troubleshoot: null });
});

test("a null billing profile is reported as null", async (t) => {
  const { client } = await connect(t, { async getBillingProfile() { return null; } }, accept);
  assert.deepEqual(body(await call(client, "get_billing_profile", {})), { profile: null });
});

test("SDK failures surface as tool errors", async (t) => {
  const { client } = await connect(t, { cdn: { async getDomain() { throw new Error("CDN down"); } } });
  const result = await call(client, "get_cdn_domain", { domain_id: domainId });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /CDN down/);
});

test("legacy DNS tools remain available and forward their original arguments", async (t) => {
  const calls = [];
  const { client } = await connect(t, {
    async getDnsZones() { calls.push(["list"]); return [{ id: "legacy" }]; },
    async createDnsZone(name) { calls.push(["create", name]); return { id: "legacy" }; },
  }, async () => ({ action: "accept", content: { confirm: true } }));
  const catalog = (await client.listTools()).tools;
  for (const name of ["list_dns_zones", "create_dns_zone", "verify_dns_zone", "delete_dns_zone", "list_dns_records", "upsert_dns_record", "delete_dns_record"]) {
    const tool = catalog.find((item) => item.name === `sakoocloud_${name}`);
    assert.match(tool.description, /compatibility/i);
    assert.match(tool.description, /inactive/i);
  }
  assert.deepEqual(body(await call(client, "list_dns_zones", {})), { zones: [{ id: "legacy" }] });
  assert.deepEqual(body(await call(client, "create_dns_zone", { name: "example.ir" })), { id: "legacy" });
  assert.deepEqual(calls, [["list"], ["create", "example.ir"]]);
});
