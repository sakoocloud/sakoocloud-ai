import type { IncomingMessage } from "node:http";
import { JSONRPCMessageSchema } from "@modelcontextprotocol/sdk/types.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { JSON_RPC, Refusal } from "./refusal.js";

/** Reads at most `limit` bytes, whatever Content-Length says. */
export function readBody(req: IncomingMessage, limit: number, signal: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const tooLarge = () => new Refusal(413, "The request body is too large.");
    const chunks: Buffer[] = [];
    let size = 0;

    const settle = (finish: () => void) => {
      req.off("data", onData).off("end", onEnd).off("error", onBroken).off("close", onBroken);
      signal.removeEventListener("abort", onTimeout);
      finish();
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) settle(() => reject(tooLarge()));
      else chunks.push(chunk);
    };
    const onEnd = () => settle(() => resolve(Buffer.concat(chunks)));
    const onBroken = () => settle(() => reject(new Refusal(400, "The request body was cut off.")));
    const onTimeout = () => settle(() => reject(new Refusal(408, "The request body took too long.")));

    if (Number(req.headers["content-length"] ?? 0) > limit) return reject(tooLarge());
    if (signal.aborted) return reject(new Refusal(408, "The request body took too long."));
    signal.addEventListener("abort", onTimeout);
    req.on("data", onData).on("end", onEnd).on("error", onBroken).on("close", onBroken);
  });
}

/** One JSON-RPC message. Batches are refused, and so is a body that repeats the caller's key or token. */
export function parseMessage(body: Buffer, secret: string): JSONRPCMessage {
  let value: unknown;
  let repeatsSecret: boolean;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
    repeatsSecret = JSON.stringify(value).includes(secret);
  } catch {
    throw new Refusal(400, "The body is not valid JSON.", {}, JSON_RPC.parseError);
  }
  if (Array.isArray(value)) throw new Refusal(400, "Batches are not supported. Send one message per request.", {}, JSON_RPC.invalidRequest);
  if (repeatsSecret) throw new Refusal(400, "Send the key or token only in the Authorization header.", {}, JSON_RPC.invalidRequest);
  const message = JSONRPCMessageSchema.safeParse(value);
  if (!message.success) throw new Refusal(400, "The body is not a JSON-RPC message.", {}, JSON_RPC.invalidRequest);
  return message.data;
}
