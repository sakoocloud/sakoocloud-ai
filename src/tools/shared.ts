import { z, ZodRawShape } from "zod";
import type { SakooCloudClient } from "@sakoocloud/sdk";
import { domainToASCII } from "node:url";

export interface ToolBase {
  name: string;
  description: string;
  inputSchema: ZodRawShape;
}

export interface ToolDefinition extends ToolBase {
  handler: (client: SakooCloudClient, args: Record<string, unknown>) => Promise<unknown>;
}

/** A tool that works on the user's machine only and needs no SakooCloud login. */
export interface LocalToolDefinition extends ToolBase {
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

export const resourceId = z.string().uuid();
export const pageNumber = z.number().int().positive().max(2_147_483_647).optional();
export const pageSize = z.number().int().min(1).max(100).optional();
export const logLineCount = z.number().int().min(1).max(1000).default(100);
export const envKey = z.string().max(255).regex(/^[A-Za-z_][A-Za-z0-9_]*$/);
export const isoDateOrTimestamp = z.string().max(40).regex(/^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2})?)?$/);
export const domainName = z.string().min(1).max(253).refine((value) => {
  if (/[\s%:/?#@\\]/.test(value)) return false;
  const hostname = domainToASCII(value);
  const labels = hostname.split(".");
  return hostname.length <= 253 && labels.length >= 2 && !/^\d+$/.test(labels.at(-1) ?? "")
    && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}, "Expected a fully qualified domain name");

/**
 * Builds a tool whose handler receives the arguments already parsed and typed by its own input schema,
 * so handlers need no casts.
 */
export function defineTool<Shape extends ZodRawShape>(
  name: string,
  description: string,
  inputSchema: Shape,
  run: (client: SakooCloudClient, args: z.infer<z.ZodObject<Shape>>) => Promise<unknown>,
): ToolDefinition {
  const schema = z.object(inputSchema);
  return { name, description, inputSchema, handler: (client, args) => run(client, schema.parse(args)) };
}
