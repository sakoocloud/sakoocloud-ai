import type { ServerResponse } from "node:http";

export const JSON_RPC = { parseError: -32700, invalidRequest: -32600, internalError: -32603, refused: -32000 } as const;

/** An answer that ends the request. Its message is always our own text. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers: Readonly<Record<string, string>> = {},
    readonly code: number = JSON_RPC.refused,
  ) {
    super(message);
  }
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
};

export const refusalBody = ({ code, message }: Refusal): string => JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null });

export function sendRefusal(res: ServerResponse, refusal: Refusal): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  // The rest of an unread body is not worth waiting for.
  if (!res.req.complete) {
    res.setHeader("Connection", "close");
    res.req.resume();
  }
  res.writeHead(refusal.status, { ...refusal.headers, "Content-Type": "application/json" });
  res.end(refusalBody(refusal));
}
