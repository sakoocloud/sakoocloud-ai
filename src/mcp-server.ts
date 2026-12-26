import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { getToolAnnotations, redactLogLine, redactSensitiveResult } from "./security.js";
import type { ToolBase } from "./tools/shared.js";

const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

export interface ServerTool extends ToolBase {
  title?: string;
  run: (args: Record<string, unknown>) => Promise<unknown>;
  /** Set where the server knows better than the rules by name in security.ts. */
  annotations?: ToolAnnotations;
}

/** What differs between the server on the user's machine and the hosted one. */
export interface ServerProfile {
  instructions: string;
  tools: readonly ServerTool[];
  /** Applies this server's consent or input checks, then runs the tool. */
  execute: (tool: ServerTool, args: Record<string, unknown>, server: McpServer) => Promise<unknown>;
  describeError: (error: unknown, tool: ServerTool) => string;
  /** Last step on the redacted JSON text of a result. */
  present?: (tool: ServerTool, text: string) => string;
  registerPrompts?: (server: McpServer) => void;
}

export function createMcpServer(profile: ServerProfile): McpServer {
  const { instructions, tools, execute, describeError, present, registerPrompts } = profile;
  const server = new McpServer(
    { name: "sakoocloud-ai", version },
    { capabilities: { tools: {}, ...(registerPrompts ? { prompts: {} } : {}) }, instructions },
  );

  for (const tool of tools) {
    const { name, title, description, inputSchema, annotations = getToolAnnotations(name) } = tool;
    server.registerTool(name, { title, description, inputSchema, annotations: { ...annotations } }, async (args) => {
      try {
        const text = JSON.stringify(redactSensitiveResult(await execute(tool, args, server)), null, 2);
        return { content: [{ type: "text" as const, text: present ? present(tool, text) : text }] };
      } catch (error) {
        return errorResult(describeError(error, tool));
      }
    });
  }
  registerPrompts?.(server);

  return server;
}

function errorResult(text: string) {
  return {
    content: [{ type: "text" as const, text: text.split("\n").map(redactLogLine).join("\n") }],
    isError: true,
  };
}
