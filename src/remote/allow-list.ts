import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

/** The exact format an id argument must have. Ids end up in upstream paths, so nothing else gets through. */
export const ID_FORMATS = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
} as const;

export type IdKind = keyof typeof ID_FORMATS;

type ToolHints = Readonly<Required<Omit<ToolAnnotations, "title">>>;

export interface AllowedTool {
  title: string;
  /** What the caller needs to see and call the tool; null = nothing. The API enforces it on every call as well. */
  permission: string | null;
  hints: ToolHints;
  ids: Readonly<Record<string, IdKind>>;
  /** Arguments that are optional locally but that the API needs here. */
  requires?: readonly string[];
  /** Arguments that may span lines and be long. */
  multiline?: readonly string[];
  /** The result holds text written by other people or programs. */
  untrusted?: true;
}

const READ: ToolHints = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ADD: ToolHints = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const CHANGE: ToolHints = { ...ADD, idempotentHint: true };
/** Interrupts a running service, or replaces something that this server cannot bring back. Clients ask their user first. */
const REPLACE: ToolHints = { ...ADD, destructiveHint: true };
const REPEATABLE_REPLACE: ToolHints = { ...REPLACE, idempotentHint: true };
/** Reaches beyond the platform: an image registry, the public DNS, a certificate authority. */
const reachingOut = (hints: ToolHints): ToolHints => ({ ...hints, openWorldHint: true });

const project = { project_id: "uuid" } as const;
const app = { app_id: "uuid" } as const;
const deployment = { app_id: "uuid", deploy_id: "uuid" } as const;
const appDomain = { app_id: "uuid", domain_id: "uuid" } as const;
const database = { db_id: "uuid" } as const;
const bucket = { bucket_id: "uuid" } as const;
const registry = { registry_id: "uuid" } as const;
const disk = { disk_id: "uuid" } as const;
const task = { task_id: "uuid" } as const;
const taskLinks = { parent_id: "uuid", sprint_id: "uuid", app_id: "uuid", assignee_id: "uuid" } as const;

/**
 * Every tool the hosted server offers. A tool belongs here only when each API route it calls carries a machine binding
 * and returns no presigned URL, environment value or credential, and when it deletes, overwrites and restores no data.
 * Check the route in the API, never the tool's name.
 */
export const ALLOWED_TOOLS: Readonly<Record<string, AllowedTool>> = {
  sakoocloud_whoami: { title: "Show the current access", permission: null, hints: READ, ids: {} },

  sakoocloud_list_projects: { title: "List projects", permission: "projects.read", hints: READ, ids: {} },
  sakoocloud_get_project: { title: "Get a project", permission: "projects.read", hints: READ, ids: project },
  sakoocloud_create_project: { title: "Create a project", permission: "projects.create", hints: ADD, ids: {}, multiline: ["description"] },
  sakoocloud_get_tiers: { title: "List size presets", permission: "projects.read", hints: READ, ids: {} },
  sakoocloud_get_usage: { title: "Get a project's usage", permission: "billing.usage", hints: READ, ids: project, requires: ["project_id"] },

  sakoocloud_list_apps: { title: "List apps", permission: "apps.read", hints: READ, ids: project, requires: ["project_id"] },
  sakoocloud_get_app: { title: "Get an app", permission: "apps.read", hints: READ, ids: app },
  sakoocloud_get_runtime_versions: { title: "List runtime versions", permission: "apps.read", hints: READ, ids: {} },
  sakoocloud_check_app_name: { title: "Check an app name", permission: "apps.read", hints: READ, ids: {} },
  sakoocloud_create_app: { title: "Create an app from an image", permission: "apps.create", hints: reachingOut(ADD), ids: project },
  sakoocloud_update_app: { title: "Resize an app", permission: "apps.resize", hints: CHANGE, ids: app },
  sakoocloud_start_app: { title: "Start an app", permission: "apps.operate", hints: CHANGE, ids: app },
  sakoocloud_stop_app: { title: "Stop an app", permission: "apps.operate", hints: REPEATABLE_REPLACE, ids: app },
  sakoocloud_restart_app: { title: "Restart an app", permission: "apps.operate", hints: REPLACE, ids: app },
  sakoocloud_set_env: { title: "Set an app's variables", permission: "apps.env.write", hints: REPEATABLE_REPLACE, ids: app, multiline: ["vars"] },
  sakoocloud_get_app_log_history: { title: "Read an app's logs", permission: "apps.logs", hints: READ, ids: app, untrusted: true },
  sakoocloud_get_app_metrics: { title: "Get an app's metrics", permission: "apps.metrics", hints: READ, ids: app },
  sakoocloud_get_app_links: { title: "List an app's linked databases", permission: "apps.linkDatabase", hints: READ, ids: app },
  sakoocloud_link_db: { title: "Link a database to an app", permission: "apps.linkDatabase", hints: ADD, ids: { ...app, database_id: "uuid" } },

  sakoocloud_list_deployments: { title: "List deployments", permission: "apps.read", hints: READ, ids: app },
  sakoocloud_get_deployment: { title: "Get a deployment", permission: "apps.read", hints: READ, ids: deployment },
  sakoocloud_get_build_logs: { title: "Read build logs", permission: "apps.logs", hints: READ, ids: deployment, untrusted: true },
  sakoocloud_deploy_app: { title: "Deploy an image", permission: "apps.deploy", hints: reachingOut(REPLACE), ids: app },
  sakoocloud_retry_deployment: { title: "Retry a deployment", permission: "apps.deploy", hints: REPLACE, ids: deployment },
  sakoocloud_rollback_deployment: { title: "Roll back to a deployment", permission: "apps.deploy", hints: REPLACE, ids: deployment },
  sakoocloud_cancel_deployment: { title: "Cancel a deployment", permission: "apps.deploy", hints: REPEATABLE_REPLACE, ids: deployment },

  sakoocloud_list_domains: { title: "List an app's domains", permission: "domains.read", hints: READ, ids: app },
  sakoocloud_add_domain: { title: "Add a domain to an app", permission: "domains.create", hints: ADD, ids: app },
  sakoocloud_verify_domain: { title: "Verify a domain", permission: "domains.verify", hints: reachingOut(CHANGE), ids: appDomain },
  sakoocloud_retry_domain_ssl: { title: "Retry a domain's certificate", permission: "domains.ssl", hints: reachingOut(CHANGE), ids: appDomain },

  sakoocloud_list_databases: { title: "List databases", permission: "databases.read", hints: READ, ids: project, requires: ["project_id"] },
  sakoocloud_get_database: { title: "Get a database", permission: "databases.read", hints: READ, ids: database },
  sakoocloud_get_database_versions: { title: "List database versions", permission: "databases.read", hints: READ, ids: {} },
  sakoocloud_create_database: { title: "Create a database", permission: "databases.create", hints: ADD, ids: project },
  sakoocloud_update_database: { title: "Resize a database", permission: "databases.resize", hints: CHANGE, ids: database },
  sakoocloud_get_database_log_history: { title: "Read a database's logs", permission: "databases.logs", hints: READ, ids: database, untrusted: true },
  sakoocloud_get_database_metrics: { title: "Get a database's metrics", permission: "databases.metrics", hints: READ, ids: database },

  sakoocloud_list_backups: { title: "List a database's backups", permission: "backups.read", hints: READ, ids: database },
  sakoocloud_create_backup: { title: "Back up a database", permission: "backups.create", hints: ADD, ids: database },
  sakoocloud_clone_backup: { title: "Copy a backup into a new database", permission: "backups.clone", hints: ADD, ids: { ...database, backup_id: "uuid" } },
  sakoocloud_set_backup_schedule: { title: "Set a backup schedule", permission: "backups.schedule", hints: REPEATABLE_REPLACE, ids: database },

  sakoocloud_list_buckets: { title: "List buckets", permission: "buckets.read", hints: READ, ids: project },
  sakoocloud_get_bucket: { title: "Get a bucket", permission: "buckets.read", hints: READ, ids: bucket },
  sakoocloud_create_bucket: { title: "Create a bucket", permission: "buckets.create", hints: ADD, ids: project },
  sakoocloud_list_storage_regions: { title: "List storage regions", permission: "buckets.read", hints: READ, ids: {} },
  sakoocloud_get_storage_pricing: { title: "Get storage prices", permission: "buckets.read", hints: READ, ids: {} },

  sakoocloud_list_registries: { title: "List container registries", permission: "registries.read", hints: READ, ids: project },
  sakoocloud_get_registry: { title: "Get a container registry", permission: "registries.read", hints: READ, ids: registry },
  sakoocloud_create_registry: { title: "Create a container registry", permission: "registries.create", hints: ADD, ids: project },
  sakoocloud_update_registry: { title: "Resize a container registry", permission: "registries.resize", hints: CHANGE, ids: registry, requires: ["sizeGb"] },
  sakoocloud_list_registry_repositories: { title: "List a registry's repositories", permission: "registries.read", hints: READ, ids: registry },
  sakoocloud_list_registry_tags: { title: "List a repository's tags", permission: "registries.read", hints: READ, ids: registry },
  sakoocloud_get_registry_pricing: { title: "Get registry prices", permission: "registries.read", hints: READ, ids: {} },

  sakoocloud_list_disks: { title: "List disks", permission: "disks.read", hints: READ, ids: project },
  sakoocloud_get_disk: { title: "Get a disk", permission: "disks.read", hints: READ, ids: disk },
  sakoocloud_create_disk: { title: "Create a disk", permission: "disks.create", hints: ADD, ids: project },
  sakoocloud_update_disk: { title: "Grow a disk", permission: "disks.resize", hints: CHANGE, ids: disk, requires: ["size_gb"] },
  sakoocloud_attach_disk: { title: "Attach a disk to an app", permission: "disks.attach", hints: CHANGE, ids: { ...disk, ...app } },
  sakoocloud_detach_disk: { title: "Detach a disk from its app", permission: "disks.attach", hints: REPEATABLE_REPLACE, ids: disk },
  sakoocloud_list_disk_backups: { title: "List a disk's backups", permission: "backups.read", hints: READ, ids: disk },
  sakoocloud_create_disk_backup: { title: "Back up a disk", permission: "backups.create", hints: ADD, ids: disk },

  sakoocloud_list_tasks: { title: "List tasks", permission: "tasks.read", hints: READ, ids: { ...project, sprint_id: "uuid", assignee_id: "uuid" }, untrusted: true },
  sakoocloud_get_task: { title: "Get a task", permission: "tasks.read", hints: READ, ids: task, untrusted: true },
  sakoocloud_list_sprints: { title: "List sprints", permission: "tasks.read", hints: READ, ids: project, untrusted: true },
  sakoocloud_list_task_criteria: { title: "List a task's criteria", permission: "tasks.read", hints: READ, ids: task, untrusted: true },
  sakoocloud_list_task_comments: { title: "List a task's comments", permission: "tasks.read", hints: READ, ids: task, untrusted: true },
  sakoocloud_create_task: { title: "Create a task", permission: "tasks.write", hints: ADD, ids: { ...project, ...taskLinks }, multiline: ["description"], untrusted: true },
  sakoocloud_update_task: { title: "Update a task", permission: "tasks.write", hints: CHANGE, ids: { ...task, ...taskLinks }, multiline: ["description"], untrusted: true },
  sakoocloud_create_sprint: { title: "Create a sprint", permission: "tasks.write", hints: ADD, ids: project, untrusted: true },
  sakoocloud_update_sprint: { title: "Update a sprint", permission: "tasks.write", hints: CHANGE, ids: { sprint_id: "uuid" }, untrusted: true },
  sakoocloud_add_task_criterion: { title: "Add a criterion to a task", permission: "tasks.write", hints: ADD, ids: task, untrusted: true },
  sakoocloud_update_task_criterion: { title: "Update a criterion", permission: "tasks.write", hints: CHANGE, ids: { criterion_id: "uuid" }, untrusted: true },
  sakoocloud_add_task_comment: { title: "Comment on a task", permission: "tasks.write", hints: ADD, ids: task, multiline: ["body"], untrusted: true },
};
