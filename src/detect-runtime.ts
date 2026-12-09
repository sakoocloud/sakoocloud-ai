import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Runtime } from "@sakoocloud/sdk";

export interface RuntimeDetection {
  runtime: Runtime | null;
  /** File names (never contents) that decided the runtime. */
  markers: string[];
}

export interface DetectOptions {
  ignoreDockerfile?: boolean;
}

interface ProjectFiles {
  dir: string;
  names: string[];
  has: (name: string) => boolean;
  matching: (pattern: RegExp) => string[];
  read: (name: string) => string;
}

// Mirrors `detectRuntime` in sakoocloud-cli (src/lib/project-config.ts): same checks, same order.
// Only top-level names and the few small manifests the CLI reads are touched; nothing is returned
// except the runtime and the names of the files that decided it.
export function detectProjectRuntime(dir: string, opts: DetectOptions = {}): RuntimeDetection {
  const files = listProjectFiles(dir);
  if (!files) return none();
  const { has, matching } = files;

  if (!opts.ignoreDockerfile && has("Dockerfile")) return found("docker", "Dockerfile");

  if (has("artisan")) return found("laravel", "artisan");
  if (has("composer.json")) return found("php", "composer.json");

  const dotnet = [...matching(/\.(cs|fs|vb)proj$/i), ...(has("global.json") ? ["global.json"] : []), ...matching(/\.slnx?$/i)];
  if (dotnet.length > 0) return found("dotnet", ...dotnet);

  // Ruby/Java/Rust only without a package.json, so a fastlane Gemfile or a napi-rs Cargo.toml
  // inside a Node repo stays Node.
  if (!has("package.json")) {
    const native = detectWithoutPackageJson(files);
    if (native) return native;
  }

  const deno = ["deno.json", "deno.jsonc", "deno.lock"].filter(has);
  if (deno.length > 0) return found("deno", ...deno);

  const bun = ["bun.lockb", "bun.lock"].filter(has);
  if (bun.length > 0) return found("bun", ...bun);

  if (has("package.json")) return found(detectNodeFramework(files), "package.json");

  const python = ["requirements.txt", "pyproject.toml", "Pipfile"].filter(has);
  if (python.length > 0) return found("python", ...python);

  if (has("go.mod")) return found("go", "go.mod");
  if (has("index.html")) return found("static", "index.html");
  return none();
}

function none(): RuntimeDetection {
  return { runtime: null, markers: [] };
}

function found(runtime: Runtime, ...markers: string[]): RuntimeDetection {
  return { runtime, markers };
}

function listProjectFiles(dir: string): ProjectFiles | null {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  return {
    dir,
    names,
    has: (name) => names.includes(name),
    matching: (pattern) => names.filter((name) => pattern.test(name)),
    read: (name) => {
      try {
        return readFileSync(join(dir, name), "utf8");
      } catch {
        return "";
      }
    },
  };
}

function detectWithoutPackageJson({ dir, has, read }: ProjectFiles): RuntimeDetection | null {
  if (has("Gemfile") && existsSync(join(dir, "config", "application.rb"))) return found("rails", "Gemfile", "config/application.rb");
  if (has("Gemfile") && has("config.ru")) return found("ruby", "Gemfile", "config.ru");
  const springBuild = ["pom.xml", "build.gradle", "build.gradle.kts"].filter((name) => has(name) && read(name).includes("spring-boot"));
  if (springBuild.length > 0) return found("spring-boot", ...springBuild);
  if (has("Cargo.toml")) return found("rust", "Cargo.toml");
  return null;
}

function detectNodeFramework({ read }: ProjectFiles): Runtime {
  let deps: Record<string, unknown>;
  try {
    deps = dependencyNames(JSON.parse(read("package.json")));
  } catch {
    return "nodejs";
  }
  if (deps["next"]) return "nextjs";
  if (deps["@sveltejs/kit"] && !deps["@sveltejs/adapter-static"]) return "sveltekit";
  if (deps["astro"] && deps["@astrojs/node"]) return "astro";
  if (deps["@tanstack/react-start"] || deps["@tanstack/solid-start"] || deps["@tanstack/start"]) return "tanstack-start";
  if (deps["nuxt"]) return "nuxt";
  if (deps["@angular/core"]) return "angular";
  if (deps["vue"] && (deps["vite"] || deps["@vue/cli-service"])) return "vue";
  if (deps["react-scripts"] || (deps["vite"] && (deps["react"] || deps["react-dom"]))) return "react";
  return "nodejs";
}

function dependencyNames(pkg: unknown): Record<string, unknown> {
  if (typeof pkg !== "object" || pkg === null) return {};
  const { dependencies, devDependencies } = pkg as { dependencies?: unknown; devDependencies?: unknown };
  return { ...asRecord(dependencies), ...asRecord(devDependencies) };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? { ...value } : {};
}
