import { statSync } from "node:fs";
import { isAbsolute } from "node:path";
import type { Runtime } from "@sakoocloud/sdk";
import { z } from "zod";
import { detectProjectRuntime } from "../detect-runtime.js";
import type { LocalToolDefinition } from "./shared.js";

function requireProjectDirectory(path: string): string {
  if (!isAbsolute(path)) throw new Error("path must be an absolute directory path.");
  let isDirectory: boolean;
  try {
    isDirectory = statSync(path).isDirectory();
  } catch {
    throw new Error("path does not exist.");
  }
  if (!isDirectory) throw new Error("path is not a directory.");
  return path;
}

function describeDetection(native: Runtime | null, hasDockerfile: boolean): string {
  if (native && hasDockerfile) {
    return `The project has a Dockerfile and is also a ${native} project. Ask the user which to use; prefer the native runtime unless the Dockerfile is required.`;
  }
  if (native) return `Create the app with runtime ${native}. Do not write a Dockerfile.`;
  return "No runtime detected. Ask the user; write a Dockerfile only if they agree.";
}

const detectRuntimeTool: LocalToolDefinition = {
  name: "sakoocloud_detect_runtime",
  description:
    "Detect which SakooCloud runtime fits a local project folder (reads only top-level file names and a few manifests, returns no file contents). Call this BEFORE sakoocloud_create_app and use its runtime; do not write a Dockerfile unless it says so. path must be the absolute project directory.",
  inputSchema: { path: z.string().min(1).max(4096) },
  handler: async (args) => {
    const dir = requireProjectDirectory(args.path as string);
    const native = detectProjectRuntime(dir, { ignoreDockerfile: true });
    const actual = detectProjectRuntime(dir);
    const hasDockerfile = actual.runtime === "docker";
    return {
      runtime: actual.runtime,
      nativeRuntime: native.runtime,
      hasDockerfile,
      markers: hasDockerfile ? [...native.markers, "Dockerfile"] : native.markers,
      advice: describeDetection(native.runtime, hasDockerfile),
    };
  },
};

/** Tools that read the user's own disk. Only the stdio server may register them. */
export const localTools: LocalToolDefinition[] = [detectRuntimeTool];
