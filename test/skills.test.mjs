import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { localTools, tools } from "../dist/tools.js";

function markdownFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return markdownFiles(path);
    return path.endsWith(".md") ? [path] : [];
  });
}

test("every sakoocloud_ tool named in skills and the README is registered", () => {
  const registered = new Set([...tools, ...localTools].map((tool) => tool.name));
  const files = [...markdownFiles("skills"), "README.md"];
  const unknown = files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/sakoocloud_[a-z0-9_]+/g)]
      .map(([name]) => name)
      .filter((name) => !registered.has(name))
      .map((name) => `${file}: ${name}`));
  assert.deepEqual(unknown, []);
});
