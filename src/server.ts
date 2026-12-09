import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SakooCloudClient } from "@sakoocloud/sdk";
import type { ZodRawShape } from "zod";
import { NOT_LOGGED_IN_MESSAGE, SERVER_INSTRUCTIONS } from "./instructions.js";
import { registerPrompts } from "./prompts.js";
import { executeWithUserConfirmation, getToolAnnotations, redactLogLine, redactSensitiveResult, requiresUserConfirmation } from "./security.js";
import { localTools, tools } from "./tools.js";

const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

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

export function createServer(client: SakooCloudClient | null): McpServer {
  const server = new McpServer(
    { name: "sakoocloud-ai", version },
    { capabilities: { tools: {}, prompts: {} }, instructions: SERVER_INSTRUCTIONS },
  );

  const register = (
    tool: { name: string; description: string; inputSchema: ZodRawShape },
    isAvailable: boolean,
    run: (args: Record<string, unknown>) => Promise<unknown>,
  ) => {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: getToolAnnotations(tool.name),
      },
      async (args) => {
        if (!isAvailable) return errorResult(NOT_LOGGED_IN_MESSAGE);
        try {
          const result = requiresUserConfirmation(tool.name, args)
            ? await executeWithUserConfirmation(server.server, tool, () => run(args))
            : await run(args);

          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify(redactSensitiveResult(result), null, 2),
              },
            ],
          };
        } catch (err) {
          return errorResult(describeError(err as AxiosError));
        }
      },
    );
  };

  for (const tool of tools) {
    register(tool, client !== null, (args) => (client ? tool.handler(client, args) : Promise.reject(new Error(NOT_LOGGED_IN_MESSAGE))));
  }
  for (const tool of localTools) register(tool, true, tool.handler);
  registerPrompts(server);

  return server;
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

function errorResult(text: string) {
  return {
    content: [{ type: "text" as const, text: text.split("\n").map(redactLogLine).join("\n") }],
    isError: true,
  };
}
