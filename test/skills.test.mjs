import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { tools } from "../dist/tools.js";
import { localTools } from "../dist/tools/local.js";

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

/** Top-level keys of a `{ a, b?, c: "x", d: [{ e }] }` argument sketch (nested objects skipped). */
function topLevelKeys(sketch) {
  const keys = [];
  let depth = 0;
  let token = "";
  for (const ch of sketch.slice(1, -1)) {
    if ("{[(".includes(ch)) depth++;
    else if ("}])".includes(ch)) depth--;
    if (depth === 0 && ch === ",") {
      keys.push(token);
      token = "";
    } else token += ch;
  }
  keys.push(token);
  return keys.map((part) => part.trim().match(/^([a-z_][a-z0-9_]*)\??\s*(:|$)/)?.[1]).filter(Boolean);
}

test("every argument key shown for a tool in skills and the README is in its input schema", () => {
  const schemas = new Map([...tools, ...localTools].map((tool) => [tool.name, new Set(Object.keys(tool.inputSchema))]));
  const files = [...markdownFiles("skills"), "README.md"];
  const unknown = files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/`(sakoocloud_[a-z0-9_]+)`\s*`(\{[^`]*\})`/g)].flatMap(([, name, sketch]) =>
      topLevelKeys(sketch)
        .filter((key) => schemas.has(name) && !schemas.get(name).has(key))
        .map((key) => `${file}: ${name}.${key}`)));
  assert.deepEqual(unknown, []);
});
