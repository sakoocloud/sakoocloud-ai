import { ALLOWED_TOOLS } from "./allow-list.js";

const KNOWN_METHODS = new Set(["initialize", "notifications/initialized", "notifications/cancelled", "ping", "tools/list", "tools/call"]);

export interface RequestLog {
  time: string;
  /** The JSON-RPC method, or the HTTP method when no message was read. */
  method: string;
  tool: string | null;
  status: number;
  durationMs: number;
  /** First 8 characters of the hash that names the caller: of the key, or of the connection. */
  key: string | null;
}

export type LogWriter = (entry: RequestLog) => void;

export const writeRequestLog: LogWriter = (entry) => {
  process.stdout.write(`${JSON.stringify(entry)}\n`);
};

/** Names a message with known words only: the log never repeats what a client sent. */
export function nameMessage(message: object): Pick<RequestLog, "method" | "tool"> {
  const method = "method" in message && typeof message.method === "string" ? message.method : null;
  if (method === null || !KNOWN_METHODS.has(method)) return { method: "other", tool: null };
  if (method !== "tools/call") return { method, tool: null };
  const params = "params" in message ? message.params : undefined;
  const name = typeof params === "object" && params !== null && "name" in params ? params.name : undefined;
  return { method, tool: typeof name === "string" && Object.hasOwn(ALLOWED_TOOLS, name) ? name : "unknown" };
}
