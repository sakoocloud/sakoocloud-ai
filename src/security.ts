export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
}

interface ToolDetails {
  name: string;
  description: string;
}

interface ConfirmationRequest {
  mode: "form";
  message: string;
  requestedSchema: {
    type: "object";
    properties: {
      confirm: {
        type: "boolean";
        title: string;
      };
    };
    required: string[];
  };
}

interface ConfirmationResponse {
  action: "accept" | "decline" | "cancel";
  content?: Record<string, unknown>;
}

export interface ConfirmationRequester {
  getClientCapabilities(): { elicitation?: { form?: unknown } } | undefined;
  elicitInput(params: ConfirmationRequest): Promise<ConfirmationResponse>;
}

const DESTRUCTIVE_TOOL_NAME = /(delete|remove|revoke|rotate|restore|rollback|disable|stop|unlink|unassign|detach|cancel|disconnect|purge|abort|cutover|close|decline|_deploy_app$|_redeploy_app$|_set_env$)/;
const CONFIRMATION_REQUIRED_READS = new Set([
  "sakoocloud_get_build_logs",
  "sakoocloud_get_runtime_logs",
  "sakoocloud_diagnose",
  "sakoocloud_list_domains",
  // Balance-bearing billing reads: harmless to call, but they disclose the account's money.
  "sakoocloud_estimate_price",
  "sakoocloud_get_plan_status",
  "sakoocloud_preview_plan_change",
  "sakoocloud_preview_plan_downgrade",
  "sakoocloud_get_wallet_forecast",
  "sakoocloud_get_wallet_spend",
  "sakoocloud_get_budget",
  // Log and money reads of the round 2 surface: they disclose log lines, error text or the account's invoices.
  "sakoocloud_get_app_log_history",
  "sakoocloud_get_database_log_history",
  "sakoocloud_get_cdn_error_logs",
  "sakoocloud_get_billing_profile",
  "sakoocloud_get_invoice",
  "sakoocloud_get_function_build_logs",
]);
const LOW_RISK_READ_ONLY_TOOLS = new Set([
  "sakoocloud_detect_runtime",
  "sakoocloud_get_app_diagnosis",
  "sakoocloud_get_app_replicas",
  "sakoocloud_get_runtime_versions",
  "sakoocloud_list_storage_regions",
  "sakoocloud_get_storage_pricing",
  "sakoocloud_get_registry_pricing",
  "sakoocloud_get_bucket_policy",
  "sakoocloud_list_bucket_keys",
  "sakoocloud_get_database_tls",
  "sakoocloud_list_database_extensions",
  "sakoocloud_whoami",
  "sakoocloud_list_regions",
  "sakoocloud_list_projects",
  "sakoocloud_get_project",
  "sakoocloud_list_members",
  "sakoocloud_list_invites",
  "sakoocloud_list_apps",
  "sakoocloud_get_app",
  "sakoocloud_list_environments",
  "sakoocloud_list_deployments",
  "sakoocloud_get_deployment",
  "sakoocloud_get_env",
  "sakoocloud_list_databases",
  "sakoocloud_get_database",
  "sakoocloud_get_database_versions",
  "sakoocloud_list_backups",
  "sakoocloud_list_dns_zones",
  "sakoocloud_list_dns_records",
  "sakoocloud_list_templates",
  "sakoocloud_get_template",
  "sakoocloud_get_template_deployment",
  "sakoocloud_get_app_metrics",
  "sakoocloud_get_database_metrics",
  "sakoocloud_get_tiers",
  "sakoocloud_get_priced_tiers",
  "sakoocloud_get_public_tiers",
  "sakoocloud_estimate_public_price",
  "sakoocloud_get_usage",
  "sakoocloud_get_plans",
  "sakoocloud_get_backup_usage",
  "sakoocloud_get_account_backup_usage",
  "sakoocloud_list_account_backups",
  "sakoocloud_list_backup_schedules",
  "sakoocloud_list_alert_rules",
  "sakoocloud_list_tasks",
  "sakoocloud_get_task",
  "sakoocloud_list_sprints",
  "sakoocloud_list_task_criteria",
  "sakoocloud_list_task_comments",
  "sakoocloud_list_all_buckets",
  "sakoocloud_list_buckets",
  "sakoocloud_get_bucket",
  "sakoocloud_get_bucket_cors",
  "sakoocloud_get_bucket_versioning",
  "sakoocloud_get_bucket_lifecycle",
  "sakoocloud_list_all_registries",
  "sakoocloud_list_registries",
  "sakoocloud_get_registry",
  "sakoocloud_list_functions",
  "sakoocloud_get_function",
  "sakoocloud_get_function_metrics",
  "sakoocloud_list_function_triggers",
  "sakoocloud_list_crons",
  "sakoocloud_get_cron",
  "sakoocloud_get_cron_runs",
  "sakoocloud_list_disks",
  "sakoocloud_get_disk",
  "sakoocloud_list_disk_backups",
  "sakoocloud_list_cdn_plans",
  "sakoocloud_list_cdn_domains",
  "sakoocloud_get_cdn_domain",
  "sakoocloud_get_cdn_metrics",
  "sakoocloud_list_cdn_dns_records",
  "sakoocloud_get_cdn_ssl",
  "sakoocloud_list_cdn_ssl_orders",
  "sakoocloud_get_cdn_caching",
  "sakoocloud_get_cdn_firewall_settings",
  "sakoocloud_list_cdn_firewall_rules",
  "sakoocloud_get_cdn_waf_settings",
  "sakoocloud_list_cdn_waf_rules",
  "sakoocloud_get_cdn_ddos_settings",
  "sakoocloud_get_cdn_rate_limit_settings",
  "sakoocloud_get_cdn_traffic_report",
  "sakoocloud_get_cdn_status_report",
  "sakoocloud_get_cdn_troubleshoot",
  "sakoocloud_list_ticket_departments",
  "sakoocloud_list_ticket_categories",
  "sakoocloud_list_tickets",
  "sakoocloud_get_ticket",
  "sakoocloud_list_migrations",
  "sakoocloud_get_migration",
  "sakoocloud_list_data_migrations",
  "sakoocloud_get_data_migration",
  "sakoocloud_list_log_drains",
  "sakoocloud_list_ai_models",
  "sakoocloud_list_ai_keys",
  "sakoocloud_get_ai_usage_summary",
  "sakoocloud_get_platform_status",
  "sakoocloud_list_project_attention",
  "sakoocloud_get_project_activity_summary",
  "sakoocloud_get_project_pool_usage",
  "sakoocloud_list_app_events",
  "sakoocloud_get_deployment_vulnerabilities",
  "sakoocloud_check_app_name",
  "sakoocloud_list_database_events",
  "sakoocloud_list_database_linked_apps",
  "sakoocloud_get_database_params",
  "sakoocloud_list_kafka_topics",
  "sakoocloud_list_meili_indexes",
  "sakoocloud_list_bucket_domains",
  "sakoocloud_list_registry_tags",
  "sakoocloud_list_registry_artifacts",
  "sakoocloud_list_agent_plans",
  "sakoocloud_get_current_agent_plan",
]);
/** Writes that add or edit planning data and never remove anything, whatever their name looks like. */
const NON_DESTRUCTIVE_WRITES = new Set([
  "sakoocloud_create_sprint",
  "sakoocloud_update_sprint",
  "sakoocloud_add_task_criterion",
  "sakoocloud_update_task_criterion",
  "sakoocloud_add_task_comment",
]);
const SENSITIVE_FIELD_NAMES = new Set([
  "password",
  "passphrase",
  "secret",
  "secretkey",
  "secretaccesskey",
  "accesskey",
  "accesskeyid",
  "refreshtoken",
  "accesstoken",
  "idtoken",
  "authorization",
  "apikey",
  "privatekey",
  "connectionstring",
  "databaseurl",
  "credentials",
  "connectionuri",
  "uri",
  "publicuri",
  "connectionuser",
  "buildlogurl",
  "releaseconfig",
]);

function isReadOnlyTool(name: string): boolean {
  return LOW_RISK_READ_ONLY_TOOLS.has(name);
}

export function requiresUserConfirmation(name: string, args?: Record<string, unknown>): boolean {
  return !isReadOnlyTool(name) || (name === "sakoocloud_get_env" && args?.include_values === true);
}

export function getToolAnnotations(name: string): ToolAnnotations {
  if (isReadOnlyTool(name) || CONFIRMATION_REQUIRED_READS.has(name)) {
    return { readOnlyHint: true, destructiveHint: false };
  }

  return {
    readOnlyHint: false,
    destructiveHint: !NON_DESTRUCTIVE_WRITES.has(name) && DESTRUCTIVE_TOOL_NAME.test(name),
  };
}

export async function executeWithUserConfirmation<T>(
  requester: ConfirmationRequester,
  tool: ToolDetails,
  handler: () => Promise<T>,
): Promise<T> {
  const capabilities = requester.getClientCapabilities();
  if (!capabilities?.elicitation?.form) {
    throw new Error("This client does not support user confirmations; refusing to execute this tool.");
  }

  const response = await requester.elicitInput({
    mode: "form",
    message: `Confirm execution of ${tool.name}: ${tool.description}`,
    requestedSchema: {
      type: "object",
      properties: {
        confirm: { type: "boolean", title: "Confirm" },
      },
      required: ["confirm"],
    },
  });

  if (response.action !== "accept" || response.content?.confirm !== true) {
    throw new Error("The user declined or cancelled this tool execution.");
  }

  return handler();
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeFieldName(name: string): string {
  return name.replace(/[-_]/g, "").toLowerCase();
}

export function redactEnvValue(key: string, value: string | null | undefined, isSecret?: boolean): string | null {
  if (isSecret !== false || /(?:password|passphrase|secret|token|apikey|accesskey|privatekey|databaseurl|connectionstring)$/.test(normalizeFieldName(key))) {
    return "[REDACTED]";
  }
  return value ?? null;
}

export function redactLogLine(line: string): string {
  // Logs are free-form. Strip common credential forms before limiting line length.
  return line
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\b(?:bearer|basic)\s+[^\s,;"']+/gi, "[REDACTED]")
    .replace(/\b(authorization|cookie|set-cookie)["']?\s*[:=].*/gi, "$1: [REDACTED]")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s/"']*@/gi, "[REDACTED]@")
    .replace(/\bsakoo_(?:sk|mcp)_[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/\b[A-Za-z0-9_-]{0,255}(?:password|passphrase|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|database[-_]?url|connection[-_]?string|x-amz-signature)[A-Za-z0-9_-]{0,255}["']?\s*[:=].*/gi, "[REDACTED]")
    .slice(0, 2048);
}

export function redactSensitiveResult(result: unknown): unknown {
  const seen = new WeakSet<object>();

  const redact = (value: unknown): unknown => {
    if (value === null || typeof value !== "object") return value;
    if (!Array.isArray(value) && !isPlainObject(value)) return value;
    if (seen.has(value)) return "[Circular]";
    seen.add(value);

    if (Array.isArray(value)) return value.map(redact);

    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (key === "__proto__") continue;
      const field = normalizeFieldName(key);
      if (SENSITIVE_FIELD_NAMES.has(field)) {
        copy[key] = "[REDACTED]";
        continue;
      }

      try {
        const entry = value[key];
        copy[key] = field === "errormessage" && typeof entry === "string" ? redactLogLine(entry) : redact(entry);
      } catch {
        copy[key] = "[Unserializable]";
      }
    }
    return copy;
  };

  return redact(result);
}
