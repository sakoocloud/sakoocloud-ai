import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const userMessage = (text: string) => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text } }] });

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "debug_failure",
    {
      title: "Debug a failed app or deployment",
      description: "Diagnose why an app or deployment failed and fix the cause",
      argsSchema: { app_id: z.string().uuid(), deploy_id: z.string().uuid().optional() },
    },
    ({ app_id, deploy_id }) =>
      userMessage(
        `Use the SakooCloud tools. Call sakoocloud_diagnose for app ${app_id}${deploy_id ? `, deployment ${deploy_id}` : ""}. Find the root cause, fix it in my code if the cause is there, and ask me before any deploy or change on SakooCloud.`,
      ),
  );

  server.registerPrompt(
    "deploy_project",
    {
      title: "Deploy a project",
      description: "Deploy a local project to SakooCloud with the right runtime",
      argsSchema: { path: z.string().min(1).max(4096) },
    },
    ({ path }) =>
      userMessage(
        `Deploy the project at ${path} to SakooCloud. Call sakoocloud_detect_runtime first and use its runtime; do not write a Dockerfile unless it says so. Estimate the price with sakoocloud_estimate_price before creating anything and ask me to confirm.`,
      ),
  );

  server.registerPrompt(
    "migrate_to_sakoocloud",
    {
      title: "Migrate a project to SakooCloud",
      description: "Plan and carry out a move from another platform",
      argsSchema: { path: z.string().min(1).max(4096), from: z.string().max(100).optional() },
    },
    ({ path, from }) =>
      userMessage(
        `Move the project at ${path}${from ? ` (from ${from})` : ""} to SakooCloud: inventory its apps, databases, env vars, domains and storage; map each to SakooCloud resources; show me the plan and the monthly estimate; then do it step by step with my approval.`,
      ),
  );
}
