import { z } from "zod";
import { defineTool, domainName, pageNumber, resourceId } from "./shared.js";
import type { ToolDefinition } from "./shared.js";
import type { LogHistory } from "@sakoocloud/sdk";
import { redactLogLine } from "../security.js";

/** Strip credentials from free-form log lines, like the existing log tools do. */
const redactHistory = ({ lines }: LogHistory): LogHistory => ({ lines: lines.map((l) => ({ ...l, line: redactLogLine(l.line) })) });

const LOGIN_SESSION = "Needs a login session (`npx -y @sakoocloud/cli login`), not an API key.";
const project = { project_id: resourceId };
const app = { app_id: resourceId };
const database = { db_id: resourceId };
const bucket = { bucket_id: resourceId };
const registryRepository = {
  registry_id: resourceId,
  repository: z.string().min(1).max(255).describe("Repository name as listed (it may contain `/`)"),
  page: pageNumber,
  limit: z.number().int().min(1).max(100).optional(),
};
const timeText = z.string().min(1).max(40);
const invoiceId = z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);

// Platform and projects
const getPlatformStatus = defineTool(
  "sakoocloud_get_platform_status",
  "Get the SakooCloud platform status line: operational, degraded or outage",
  {},
  async (client) => client.getPlatformStatus(),
);

const listProjectAttention = defineTool(
  "sakoocloud_list_project_attention",
  "List the apps and databases that need attention (failing, crashing, stuck), grouped by project",
  {},
  async (client) => client.listProjectAttention(),
);

const getProjectActivitySummary = defineTool(
  "sakoocloud_get_project_activity_summary",
  "Get per-day activity counts and top contributors of a project (project owner or admin only)",
  { ...project, days: z.number().int().min(7).max(371).optional() },
  async (client, { project_id, days }) => client.getProjectActivitySummary(project_id, { days }),
);

const getProjectPoolUsage = defineTool(
  "sakoocloud_get_project_pool_usage",
  "Get the CPU, memory and storage a project uses against its plan limits",
  project,
  async (client, { project_id }) => client.getProjectPoolUsage(project_id),
);

// Apps
const listAppEvents = defineTool(
  "sakoocloud_list_app_events",
  "List an app's recent cluster events (crash loops, image pulls, failing probes); the last 10 by default, 50 at most",
  { ...app, limit: z.number().int().min(1).max(50).optional() },
  async (client, { app_id, limit }) => client.getAppEvents(app_id, { limit }),
);

const getAppLogHistory = defineTool(
  "sakoocloud_get_app_log_history",
  "Get stored runtime log lines of an app for a time range, optionally filtered by text, level, replica or container",
  {
    ...app,
    range: z.string().min(1).max(20).optional().describe("Relative window such as 1h or 24h"),
    from: timeText.optional(),
    to: timeText.optional(),
    limit: z.number().int().min(1).max(5000).optional(),
    q: z.string().min(1).max(200).optional(),
    level: z.enum(["error", "warn", "info", "debug"]).optional(),
    pod: z.string().min(1).max(253).optional().describe("One replica name from the replicas list"),
    container: z.string().min(1).max(253).optional(),
    previous: z.boolean().optional().describe("true: the last terminated run of the container instead of history"),
  },
  async (client, { app_id, previous, ...query }) =>
    redactHistory(await client.getAppLogHistory(app_id, { ...query, previous: previous === undefined ? undefined : previous ? "true" : "false" })),
);

const getDeploymentVulnerabilities = defineTool(
  "sakoocloud_get_deployment_vulnerabilities",
  "Get the image scan status and up to 50 findings of one deployment",
  { ...app, deploy_id: resourceId },
  async (client, { app_id, deploy_id }) => client.getDeploymentVulnerabilities(app_id, deploy_id),
);

const retryDomainSsl = defineTool(
  "sakoocloud_retry_domain_ssl",
  "Enable or retry SSL for a verified custom domain of an app. Leave method out for HTTP-01 on hosts and DNS-01 on wildcards",
  { ...app, domain_id: resourceId, method: z.enum(["http01", "dns01"]).optional() },
  async (client, { app_id, domain_id, method }) => client.retryDomainSsl(app_id, domain_id, { method }),
);

const checkAppName = defineTool(
  "sakoocloud_check_app_name",
  "Check whether a global app name is free and which default URL it would get",
  { name: z.string().min(1).max(63) },
  async (client, { name }) => client.checkAppNameAvailability({ name }),
);

// Databases
const listDatabaseEvents = defineTool(
  "sakoocloud_list_database_events",
  "List a database's provisioning timeline, oldest first",
  database,
  async (client, { db_id }) => client.listDatabaseEvents(db_id),
);

const retryDatabase = defineTool(
  "sakoocloud_retry_database",
  "Retry a database whose creation failed, in place",
  database,
  async (client, { db_id }) => client.retryDatabase(db_id),
);

const listDatabaseLinkedApps = defineTool(
  "sakoocloud_list_database_linked_apps",
  "List the apps linked to a database",
  database,
  async (client, { db_id }) => client.listDatabaseLinkedApps(db_id),
);

const getDatabaseParams = defineTool(
  "sakoocloud_get_database_params",
  "Get a database's tunable engine parameters with their allowed ranges and current values",
  database,
  async (client, { db_id }) => client.getDatabaseParams(db_id),
);

const updateDatabaseParams = defineTool(
  "sakoocloud_update_database_params",
  "Set tunable engine parameters of a database. Only parameters from sakoocloud_get_database_params are accepted, and the database restarts",
  { ...database, params: z.record(z.string().min(1).max(100), z.union([z.number(), z.string().max(100)])).refine((params) => Object.keys(params).length > 0 && Object.keys(params).length <= 50, "Send 1 to 50 parameters") },
  async (client, { db_id, params }) => client.updateDatabaseParams(db_id, { params }),
);

const getDatabaseLogHistory = defineTool(
  "sakoocloud_get_database_log_history",
  "Get stored engine log lines of a database for a time range",
  { ...database, range: z.string().min(1).max(20).optional().describe("Relative window such as 1h or 24h"), limit: z.number().int().min(1).max(5000).optional() },
  async (client, { db_id, range, limit }) => redactHistory(await client.getDatabaseLogHistory(db_id, { range, limit })),
);

const listKafkaTopics = defineTool(
  "sakoocloud_list_kafka_topics",
  "List the topics of a Kafka database (internal topics are hidden)",
  database,
  async (client, { db_id }) => client.listKafkaTopics(db_id),
);

const listMeiliIndexes = defineTool(
  "sakoocloud_list_meili_indexes",
  "List the indexes of a Meilisearch database",
  database,
  async (client, { db_id }) => client.listMeiliIndexes(db_id),
);

// Buckets
const listBucketDomains = defineTool(
  "sakoocloud_list_bucket_domains",
  "List the custom domains attached to a bucket with their verification and SSL status",
  bucket,
  async (client, { bucket_id }) => client.listBucketDomains(bucket_id),
);

const addBucketDomain = defineTool(
  "sakoocloud_add_bucket_domain",
  "Attach a custom domain to a public bucket; the domain's CNAME must then point to the bucket and be verified",
  { ...bucket, domain: domainName },
  async (client, { bucket_id, domain }) => client.addBucketDomain(bucket_id, { domain }),
);

const verifyBucketDomain = defineTool(
  "sakoocloud_verify_bucket_domain",
  "Re-check a bucket custom domain's CNAME",
  { ...bucket, domain_id: resourceId },
  async (client, { bucket_id, domain_id }) => client.verifyBucketDomain(bucket_id, domain_id),
);

const deleteBucketDomain = defineTool(
  "sakoocloud_delete_bucket_domain",
  "Detach a custom domain from a bucket (DESTRUCTIVE — the bucket stops answering on that domain)",
  { ...bucket, domain_id: resourceId },
  async (client, { bucket_id, domain_id }) => {
    await client.deleteBucketDomain(bucket_id, domain_id);
    return { success: true };
  },
);

// Registries
const listRegistryTags = defineTool(
  "sakoocloud_list_registry_tags",
  "List the tags of one repository of a container registry, newest push first",
  registryRepository,
  async (client, { registry_id, repository, page, limit }) => client.listRegistryTags(registry_id, { repository, page, limit }),
);

const listRegistryArtifacts = defineTool(
  "sakoocloud_list_registry_artifacts",
  "List the images of one repository of a container registry, one row per digest",
  registryRepository,
  async (client, { registry_id, repository, page, limit }) => client.listRegistryArtifacts(registry_id, { repository, page, limit }),
);

// Functions
const testFunctionRequest = defineTool(
  "sakoocloud_test_function_request",
  "Send one test request to a function from the server and return its status, headers and body. The function runs and may have side effects",
  {
    function_id: resourceId,
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]),
    path: z.string().min(1).max(2048).regex(/^\/(?!\/)\S*$/, "Expected a path starting with a single /"),
  },
  async (client, { function_id, method, path }) => client.testFunctionRequest(function_id, { method, path }),
);

const getFunctionBuildLogs = defineTool(
  "sakoocloud_get_function_build_logs",
  "Poll the build log of a function's current deploy; pass back the cursor of the previous page to read on",
  { function_id: resourceId, cursor: z.string().min(1).max(512).optional() },
  async (client, { function_id, cursor }) => {
    const page = await client.getFunctionBuildLogs(function_id, { cursor });
    return { ...page, lines: page.lines.map(redactLogLine) };
  },
);

// Billing (account plane)
const getBillingProfile = defineTool(
  "sakoocloud_get_billing_profile",
  `Get the buyer details printed on invoices, or null when never filled in. ${LOGIN_SESSION}`,
  {},
  async (client) => ({ profile: await client.getBillingProfile() }),
);

const getInvoice = defineTool(
  "sakoocloud_get_invoice",
  `Get one of the user's invoices with its lines and figures. ${LOGIN_SESSION}`,
  { invoice_id: invoiceId },
  async (client, { invoice_id }) => client.getInvoice(invoice_id),
);

const listAgentPlans = defineTool(
  "sakoocloud_list_agent_plans",
  `List the enabled SakooAgent plans. ${LOGIN_SESSION}`,
  {},
  async (client) => client.listAgentPlans(),
);

const getCurrentAgentPlan = defineTool(
  "sakoocloud_get_current_agent_plan",
  `Get the user's current SakooAgent plan. ${LOGIN_SESSION}`,
  {},
  async (client) => client.getCurrentAgentPlan(),
);

export const platformGapTools: ToolDefinition[] = [
  getPlatformStatus,
  listProjectAttention,
  getProjectActivitySummary,
  getProjectPoolUsage,
  listAppEvents,
  getAppLogHistory,
  getDeploymentVulnerabilities,
  retryDomainSsl,
  checkAppName,
  listDatabaseEvents,
  retryDatabase,
  listDatabaseLinkedApps,
  getDatabaseParams,
  updateDatabaseParams,
  getDatabaseLogHistory,
  listKafkaTopics,
  listMeiliIndexes,
  listBucketDomains,
  addBucketDomain,
  verifyBucketDomain,
  deleteBucketDomain,
  listRegistryTags,
  listRegistryArtifacts,
  testFunctionRequest,
  getFunctionBuildLogs,
  getBillingProfile,
  getInvoice,
  listAgentPlans,
  getCurrentAgentPlan,
];
