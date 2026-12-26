/** The exact format an id argument must have. Ids end up in upstream paths, so nothing else gets through. */
export const ID_FORMATS = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
} as const;

export type IdKind = keyof typeof ID_FORMATS;

export interface AllowedTool {
  /** What the machine user needs; null = any machine key. The API enforces it, this only words the refusal. */
  permission: string | null;
  access: "read" | "write";
  ids: Readonly<Record<string, IdKind>>;
  /** Arguments that are optional locally but without which the tool would call a route closed to machine keys. */
  requires?: readonly string[];
  /** The result holds text written by other people or programs. */
  untrusted?: true;
}

const project = { project_id: "uuid" } as const;
const app = { app_id: "uuid" } as const;
const deployment = { app_id: "uuid", deploy_id: "uuid" } as const;
const database = { db_id: "uuid" } as const;
const registry = { registry_id: "uuid" } as const;
const task = { task_id: "uuid" } as const;
const taskLinks = { parent_id: "uuid", sprint_id: "uuid", app_id: "uuid", assignee_id: "uuid" } as const;

/**
 * Every tool the hosted server offers. A tool belongs here only when each API route it calls carries a machine binding
 * and returns no presigned URL, environment value or credential. Check the route in the API, never the tool's name.
 */
export const ALLOWED_TOOLS: Readonly<Record<string, AllowedTool>> = {
  sakoocloud_whoami: { permission: null, access: "read", ids: {} },

  sakoocloud_list_projects: { permission: "projects.read", access: "read", ids: {} },
  sakoocloud_get_project: { permission: "projects.read", access: "read", ids: project },
  sakoocloud_get_tiers: { permission: "projects.read", access: "read", ids: {} },
  sakoocloud_get_usage: { permission: "billing.usage", access: "read", ids: project, requires: ["project_id"] },

  sakoocloud_list_apps: { permission: "apps.read", access: "read", ids: project, requires: ["project_id"] },
  sakoocloud_get_app: { permission: "apps.read", access: "read", ids: app },
  sakoocloud_get_runtime_versions: { permission: "apps.read", access: "read", ids: {} },
  sakoocloud_check_app_name: { permission: "apps.read", access: "read", ids: {} },
  sakoocloud_list_deployments: { permission: "apps.read", access: "read", ids: app },
  sakoocloud_get_deployment: { permission: "apps.read", access: "read", ids: deployment },
  sakoocloud_get_build_logs: { permission: "apps.logs", access: "read", ids: deployment, untrusted: true },
  sakoocloud_get_app_log_history: { permission: "apps.logs", access: "read", ids: app, untrusted: true },
  sakoocloud_get_app_metrics: { permission: "apps.metrics", access: "read", ids: app },
  sakoocloud_get_app_links: { permission: "apps.linkDatabase", access: "read", ids: app },
  sakoocloud_list_domains: { permission: "domains.read", access: "read", ids: app },

  sakoocloud_list_databases: { permission: "databases.read", access: "read", ids: project, requires: ["project_id"] },
  sakoocloud_get_database: { permission: "databases.read", access: "read", ids: database },
  sakoocloud_get_database_versions: { permission: "databases.read", access: "read", ids: {} },
  sakoocloud_get_database_log_history: { permission: "databases.logs", access: "read", ids: database, untrusted: true },
  sakoocloud_get_database_metrics: { permission: "databases.metrics", access: "read", ids: database },
  sakoocloud_list_backups: { permission: "backups.read", access: "read", ids: database },

  sakoocloud_list_buckets: { permission: "buckets.read", access: "read", ids: project },
  sakoocloud_get_bucket: { permission: "buckets.read", access: "read", ids: { bucket_id: "uuid" } },
  sakoocloud_list_storage_regions: { permission: "buckets.read", access: "read", ids: {} },
  sakoocloud_get_storage_pricing: { permission: "buckets.read", access: "read", ids: {} },

  sakoocloud_list_registries: { permission: "registries.read", access: "read", ids: project },
  sakoocloud_get_registry: { permission: "registries.read", access: "read", ids: registry },
  sakoocloud_list_registry_repositories: { permission: "registries.read", access: "read", ids: registry },
  sakoocloud_list_registry_tags: { permission: "registries.read", access: "read", ids: registry },
  sakoocloud_get_registry_pricing: { permission: "registries.read", access: "read", ids: {} },

  sakoocloud_list_disks: { permission: "disks.read", access: "read", ids: project },
  sakoocloud_get_disk: { permission: "disks.read", access: "read", ids: { disk_id: "uuid" } },
  sakoocloud_list_disk_backups: { permission: "backups.read", access: "read", ids: { disk_id: "uuid" } },

  sakoocloud_list_tasks: { permission: "tasks.read", access: "read", ids: { ...project, sprint_id: "uuid", assignee_id: "uuid" }, untrusted: true },
  sakoocloud_get_task: { permission: "tasks.read", access: "read", ids: task, untrusted: true },
  sakoocloud_list_sprints: { permission: "tasks.read", access: "read", ids: project, untrusted: true },
  sakoocloud_list_task_criteria: { permission: "tasks.read", access: "read", ids: task, untrusted: true },
  sakoocloud_list_task_comments: { permission: "tasks.read", access: "read", ids: task, untrusted: true },
  sakoocloud_create_task: { permission: "tasks.write", access: "write", ids: { ...project, ...taskLinks }, untrusted: true },
  sakoocloud_update_task: { permission: "tasks.write", access: "write", ids: { ...task, ...taskLinks }, untrusted: true },
  sakoocloud_create_sprint: { permission: "tasks.write", access: "write", ids: project, untrusted: true },
  sakoocloud_update_sprint: { permission: "tasks.write", access: "write", ids: { sprint_id: "uuid" }, untrusted: true },
  sakoocloud_add_task_criterion: { permission: "tasks.write", access: "write", ids: task, untrusted: true },
  sakoocloud_update_task_criterion: { permission: "tasks.write", access: "write", ids: { criterion_id: "uuid" }, untrusted: true },
  sakoocloud_add_task_comment: { permission: "tasks.write", access: "write", ids: task, untrusted: true },
};
