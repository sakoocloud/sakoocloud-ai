const ERROR_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;

export interface UpstreamError {
  status: number;
  /** The API's own error code. The rest of its answer is never passed on. */
  code: string | null;
}

/** The status and code of an API refusal, or null when the API gave no answer at all. */
export function readUpstreamError(error: unknown): UpstreamError | null {
  const response = property(error, "response");
  const status = property(response, "status");
  if (typeof status !== "number") return null;
  const body = property(property(response, "data"), "error");
  const code = typeof body === "string" ? body : property(body, "code");
  return { status, code: typeof code === "string" && ERROR_CODE.test(code) ? code : null };
}

function property(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;
}
