import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tools } from "../tools.js";
import { defineTool, envKey, resourceId } from "../tools/shared.js";
import type { ToolDefinition } from "../tools/shared.js";

const PRICES = "Resources are billed hourly from the wallet: say the size and what it costs before you call this, and wait for a yes.";
const PUBLIC_IMAGE =
  "A public image with its tag, e.g. ghcr.io/org/app:v1. Accepted registries: Docker Hub, ghcr.io, quay.io, public.ecr.aws, gcr.io, mcr.microsoft.com and registry.k8s.io.";

const image = z.string().min(1).max(500).describe(PUBLIC_IMAGE);

const createProject = defineTool(
  "sakoocloud_create_project",
  "Create a new SakooCloud project",
  { name: z.string(), description: z.string().optional() },
  // The API wants an order number from a machine. Names are unique, so a repeated call cannot make a second project.
  async (client, { name, description }) => client.createProject({ name, description }, { idempotencyKey: randomUUID() }),
);

const createApp = defineTool(
  "sakoocloud_create_app",
  `Create an app from a public container image and deploy it. ${PRICES} cpu_limit and memory_limit take any size as a pair and are rounded UP to the next step; without them the app gets the smallest size. Set variables with sakoocloud_set_env afterwards.`,
  {
    project_id: resourceId,
    name: z.string(),
    image,
    port: z.number().int().min(1).max(65_535).describe("The port the app listens on"),
    cpu_limit: z.string().optional().describe("e.g. '500m' or '1'. Set together with memory_limit."),
    memory_limit: z.string().optional().describe("e.g. '512Mi' or '1Gi'. Set together with cpu_limit."),
  },
  async (client, { project_id, ...app }) => {
    const input = { ...app, runtime: "docker", source_type: "image" };
    return client.createApp(project_id, input);
  },
);

const deployApp = defineTool(
  "sakoocloud_deploy_app",
  "Deploy a public container image to an app. It replaces the running version; follow it with sakoocloud_get_deployment and sakoocloud_get_build_logs. An app connected to a Git repository is deployed by a push or from the console, not by this tool.",
  { app_id: resourceId, image_tag: image },
  async (client, { app_id, image_tag }) => client.deployApp(app_id, { source_type: "image", image_tag }),
);

const setEnv = defineTool(
  "sakoocloud_set_env",
  "Add or replace environment variables of an app, at most 50 in one call. Variables you leave out stay as they are; an old value cannot be read back. An existing secret or release-only variable cannot be changed here: the customer changes it in the console.",
  {
    app_id: resourceId,
    vars: z
      .array(z.object({ key: envKey, value: z.string().max(20_000).optional(), is_secret: z.boolean().optional(), is_build_time: z.boolean().optional() }))
      .min(1)
      .max(50),
  },
  async (client, { app_id, vars }) => {
    await client.setEnv(app_id, vars);
    return { success: true };
  },
);

interface Changes {
  description: string;
  /** The arguments that stay. Without it all of them do. */
  keep?: readonly string[];
}

/** A shared tool as the API accepts it from a connection or a machine key: with fewer options, and described without tools that are not offered here. */
function narrow(name: string, { description, keep }: Changes): ToolDefinition {
  const shared = tools.find((tool) => tool.name === name);
  if (!shared) throw new Error(`Unknown tool: ${name}`);
  const entries = Object.entries(shared.inputSchema);
  const missing = keep?.filter((argument) => !(argument in shared.inputSchema)) ?? [];
  if (missing.length > 0) throw new Error(`${name} has no argument ${missing.join(", ")}.`);
  return { ...shared, description, inputSchema: Object.fromEntries(entries.filter(([argument]) => keep?.includes(argument) ?? true)) };
}

/** Tools the hosted server offers in its own version. Every other offered tool is the shared one. */
export const HOSTED_TOOLS: readonly ToolDefinition[] = [
  createProject,
  createApp,
  deployApp,
  setEnv,
  narrow("sakoocloud_get_tiers", { description: "Get the CPU/memory size presets for apps or databases, without prices" }),
  narrow("sakoocloud_update_app", {
    description: `Change an app's size: CPU, memory or the number of replicas; send at least one. Replicas multiply the CPU and RAM bill. Sizes are rounded UP to the next step. ${PRICES}`,
    keep: ["app_id", "cpu_limit", "memory_limit", "replicas"],
  }),
  narrow("sakoocloud_link_db", {
    description: "Link a database to an app of the same project. The app gets the connection variables; their values are never shown here.",
    keep: ["app_id", "database_id"],
  }),
  narrow("sakoocloud_create_database", {
    description: `Create a database. ${PRICES} cpu_limit and memory_limit take any size as a pair at or above the engine's minimum, rounded UP to the next step; without them it gets the smallest size. Automatic backups are ON by default (daily, 3 days) and billed per GB stored after a free allowance; backup_schedule=null turns them off. Take type and version from sakoocloud_get_database_versions.`,
  }),
  narrow("sakoocloud_update_database", {
    description: `Change a database's size: CPU, memory or storage; send at least one. Storage only grows, and CPU and memory stay at or above the engine's minimum. ${PRICES}`,
  }),
  narrow("sakoocloud_create_bucket", {
    description: `Create a private S3-compatible bucket. sizeGb is the reserved size (10-1024). ${PRICES} Prices come from sakoocloud_get_storage_pricing. Its access keys and public access are managed in the console.`,
    keep: ["project_id", "name", "sizeGb", "region", "objectLockEnabled"],
  }),
  narrow("sakoocloud_create_registry", {
    description: `Create a private container registry. sizeGb is the reserved size (1-100). ${PRICES} Prices come from sakoocloud_get_registry_pricing. Its credentials and public pulls are managed in the console.`,
    keep: ["project_id", "name", "sizeGb"],
  }),
  narrow("sakoocloud_update_registry", { description: `Resize a container registry. ${PRICES} Prices come from sakoocloud_get_registry_pricing.`, keep: ["registry_id", "sizeGb"] }),
  narrow("sakoocloud_create_disk", { description: `Create a persistent disk. Its size can only grow afterwards. ${PRICES}` }),
  narrow("sakoocloud_update_disk", { description: `Grow a persistent disk; it cannot shrink. ${PRICES}`, keep: ["disk_id", "size_gb"] }),
];
