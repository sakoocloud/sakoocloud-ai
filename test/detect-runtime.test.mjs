import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { detectProjectRuntime } from "../dist/detect-runtime.js";
import { connect } from "./helpers.mjs";

function project(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "sakoo-detect-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

const pkg = (deps = {}, devDependencies = {}) => JSON.stringify({ dependencies: deps, devDependencies });

const cases = [
  ["Dockerfile", { Dockerfile: "FROM x" }, "docker", ["Dockerfile"]],
  ["artisan", { artisan: "", "composer.json": "{}" }, "laravel", ["artisan"]],
  ["composer.json", { "composer.json": "{}" }, "php", ["composer.json"]],
  ["csproj", { "App.csproj": "" }, "dotnet", ["App.csproj"]],
  ["rails", { Gemfile: "", "config/application.rb": "" }, "rails", ["Gemfile", "config/application.rb"]],
  ["ruby", { Gemfile: "", "config.ru": "" }, "ruby", ["Gemfile", "config.ru"]],
  ["spring-boot", { "pom.xml": "<artifactId>spring-boot-starter</artifactId>" }, "spring-boot", ["pom.xml"]],
  ["plain pom is not spring", { "pom.xml": "<project/>" }, null, []],
  ["rust", { "Cargo.toml": "" }, "rust", ["Cargo.toml"]],
  ["Cargo.toml beside package.json stays node", { "Cargo.toml": "", "package.json": pkg() }, "nodejs", ["package.json"]],
  ["deno", { "deno.json": "{}" }, "deno", ["deno.json"]],
  ["bun", { "bun.lockb": "" }, "bun", ["bun.lockb"]],
  ["next", { "package.json": pkg({ next: "1" }) }, "nextjs", ["package.json"]],
  ["nuxt", { "package.json": pkg({}, { nuxt: "1" }) }, "nuxt", ["package.json"]],
  ["astro with node adapter", { "package.json": pkg({ astro: "1", "@astrojs/node": "1" }) }, "astro", ["package.json"]],
  ["astro without adapter", { "package.json": pkg({ astro: "1" }) }, "nodejs", ["package.json"]],
  ["sveltekit", { "package.json": pkg({ "@sveltejs/kit": "1" }) }, "sveltekit", ["package.json"]],
  ["sveltekit static adapter", { "package.json": pkg({ "@sveltejs/kit": "1", "@sveltejs/adapter-static": "1" }) }, "nodejs", ["package.json"]],
  ["react via vite", { "package.json": pkg({ react: "1" }, { vite: "1" }) }, "react", ["package.json"]],
  ["broken package.json", { "package.json": "{nope" }, "nodejs", ["package.json"]],
  ["python", { "requirements.txt": "" }, "python", ["requirements.txt"]],
  ["go", { "go.mod": "" }, "go", ["go.mod"]],
  ["static", { "index.html": "" }, "static", ["index.html"]],
  ["empty", {}, null, []],
];

for (const [name, files, runtime, markers] of cases) {
  test(`detects ${name}`, (t) => {
    assert.deepEqual(detectProjectRuntime(project(t, files)), { runtime, markers });
  });
}

test("ignoreDockerfile detects the native runtime", (t) => {
  const dir = project(t, { Dockerfile: "", "go.mod": "" });
  assert.equal(detectProjectRuntime(dir).runtime, "docker");
  assert.deepEqual(detectProjectRuntime(dir, { ignoreDockerfile: true }), { runtime: "go", markers: ["go.mod"] });
});

test("a missing directory detects nothing", () => {
  assert.deepEqual(detectProjectRuntime(join(tmpdir(), "sakoo-does-not-exist")), { runtime: null, markers: [] });
});

test("the tool returns exactly five keys and never file contents", async (t) => {
  const dir = project(t, { Dockerfile: "SECRET_IN_DOCKERFILE", "package.json": pkg({ next: "1" }) });
  const { client } = await connect(t, null);
  const result = await client.callTool({ name: "sakoocloud_detect_runtime", arguments: { path: dir } });
  assert.equal(result.isError, undefined);
  const body = JSON.parse(result.content[0].text);
  assert.deepEqual(Object.keys(body).sort(), ["advice", "hasDockerfile", "markers", "nativeRuntime", "runtime"]);
  assert.equal(body.runtime, "docker");
  assert.equal(body.nativeRuntime, "nextjs");
  assert.equal(body.hasDockerfile, true);
  assert.deepEqual(body.markers, ["package.json", "Dockerfile"]);
  assert.match(body.advice, /also a nextjs project/);
  assert.doesNotMatch(result.content[0].text, /SECRET_IN_DOCKERFILE/);
});

test("the tool advises per case and rejects bad paths", async (t) => {
  const { client } = await connect(t, null);
  const run = (path) => client.callTool({ name: "sakoocloud_detect_runtime", arguments: { path } });
  const native = JSON.parse((await run(project(t, { "go.mod": "" }))).content[0].text);
  assert.equal(native.advice, "Create the app with runtime go. Do not write a Dockerfile.");
  const empty = JSON.parse((await run(project(t, {}))).content[0].text);
  assert.equal(empty.runtime, null);
  assert.match(empty.advice, /^No runtime detected/);
  const file = join(project(t, { "a.txt": "" }), "a.txt");
  for (const path of ["relative/dir", join(tmpdir(), "sakoo-does-not-exist"), file]) {
    assert.equal((await run(path)).isError, true, path);
  }
});
