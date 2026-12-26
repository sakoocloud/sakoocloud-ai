import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SakooCloudClient } from "@sakoocloud/sdk";
import { NOT_LOGGED_IN_MESSAGE, SERVER_INSTRUCTIONS } from "./instructions.js";
import { createMcpServer } from "./mcp-server.js";
import type { ServerTool } from "./mcp-server.js";
import { registerPrompts } from "./prompts.js";
import { executeWithUserConfirmation, requiresUserConfirmation } from "./security.js";
import { tools } from "./tools.js";
import { localTools } from "./tools/local.js";

// The API's AllExceptionsFilter sends a NESTED envelope:
//   { statusCode, success:false, error: { code, message, message_fa, timestamp, path } }
// The old flat interface here read `data.error` (the nested OBJECT) into a string template →
// "Error: [object Object]", with message/status undefined. That masked every real error. Model the
// real shape; a few legacy paths still send flat top-level fields, so both are optional.
interface ApiErrorEnvelope {
  statusCode?: number;
  status?: number;
  // Nested (current filter). `error` is an object here; on legacy paths it may be a bare code string.
  error?: string | { code?: string; message?: string | string[]; message_fa?: string };
  message?: string | string[];
  message_fa?: string;
}

interface AxiosError extends Error {
  response?: {
    status?: number;
    data?: ApiErrorEnvelope;
  };
  isAxiosError?: boolean;
}

/** The stdio server on the user's machine: every tool, with a confirmation for anything that is not a low-risk read. */
export function createServer(client: SakooCloudClient | null): McpServer {
  const apiTools: ServerTool[] = tools.map(({ handler, ...tool }) => ({
    ...tool,
    run: async (args) => handler(requireLogin(client), args),
  }));
  const offlineTools: ServerTool[] = localTools.map(({ handler, ...tool }) => ({ ...tool, run: handler }));
  const offline = new Set(offlineTools);

  return createMcpServer({
    instructions: SERVER_INSTRUCTIONS,
    tools: [...apiTools, ...offlineTools],
    execute: async (tool, args, server) => {
      if (!offline.has(tool)) requireLogin(client);
      return requiresUserConfirmation(tool.name, args)
        ? executeWithUserConfirmation(server.server, tool, () => tool.run(args))
        : tool.run(args);
    },
    describeError: (error) => describeError(error as AxiosError),
    registerPrompts,
  });
}

function requireLogin(client: SakooCloudClient | null): SakooCloudClient {
  if (!client) throw new Error(NOT_LOGGED_IN_MESSAGE);
  return client;
}

function describeError(error: AxiosError): string {
  if (error.isAxiosError && error.response?.data) {
    const apiError = error.response.data;
    // Flatten the nested `error` object (current filter) OR bare fields (legacy paths).
    const nested = typeof apiError.error === "object" ? apiError.error : undefined;
    const code = typeof apiError.error === "string" ? apiError.error : nested?.code;
    const msg = nested?.message ?? apiError.message;
    const msgFa = nested?.message_fa ?? apiError.message_fa;
    const httpStatus = apiError.statusCode ?? apiError.status ?? error.response.status;

    const parts: string[] = [];
    if (code) parts.push(`Error: ${code}`);
    if (msg) parts.push(`Message: ${Array.isArray(msg) ? msg.join(", ") : msg}`);
    if (msgFa) parts.push(`Message (Farsi): ${msgFa}`);
    if (httpStatus) parts.push(`Status: ${httpStatus}`);

    return parts.length > 0 ? parts.join("\n") : error.message;
  } else {
    return error.message ?? "Unknown error";
  }
}
