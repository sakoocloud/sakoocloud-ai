import { ID_FORMATS } from "./allow-list.js";
import type { AllowedTool } from "./allow-list.js";

const MAX_LINE_LENGTH = 500;
const MAX_TEXT_LENGTH = 20_000;
const MAX_ENTRIES = 50;
const MAX_DEPTH = 4;
/** The only arguments that may span lines. */
const MULTILINE_ARGUMENTS = new Set(["description", "body"]);
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/;
const CONTROL_CHARACTER_IN_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;

/** Its message is written here, never copied from the request, so it is safe to return. */
export class RefusedArgument extends Error {}

/** Refuses a call before any upstream request is built from its arguments. */
export function assertSafeArguments(tool: AllowedTool, args: Record<string, unknown>): void {
  for (const name of tool.requires ?? []) {
    if (args[name] === undefined || args[name] === null) throw new RefusedArgument(`${name} is required.`);
  }
  for (const [name, kind] of Object.entries(tool.ids)) {
    const value = args[name];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || !ID_FORMATS[kind].test(value)) throw new RefusedArgument(`${name} is not a valid id.`);
  }
  for (const [name, value] of Object.entries(args)) assertSafeValue(name, value, 0);
}

function assertSafeValue(name: string, value: unknown, depth: number): void {
  if (typeof value === "string") {
    const isText = MULTILINE_ARGUMENTS.has(name);
    if (value.length > (isText ? MAX_TEXT_LENGTH : MAX_LINE_LENGTH)) throw new RefusedArgument(`${name} is too long.`);
    if ((isText ? CONTROL_CHARACTER_IN_TEXT : CONTROL_CHARACTER).test(value)) {
      throw new RefusedArgument(`${name} contains control characters.`);
    }
    return;
  }
  if (typeof value !== "object" || value === null) return;
  const entries = Object.values(value);
  if (entries.length > MAX_ENTRIES || depth === MAX_DEPTH) throw new RefusedArgument(`${name} is too large.`);
  for (const entry of entries) assertSafeValue(name, entry, depth + 1);
}
