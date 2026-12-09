import assert from "node:assert/strict";
import test from "node:test";
import { connect } from "./helpers.mjs";

const appId = "019b0000-0000-7000-8000-000000000001";
const deployId = "019b0000-0000-7000-8000-000000000002";

test("the three prompts are listed and rendered", async (t) => {
  const { client } = await connect(t, null);
  const { prompts } = await client.listPrompts();
  assert.deepEqual(prompts.map((p) => p.name).sort(), ["debug_failure", "deploy_project", "migrate_to_sakoocloud"]);
  const text = async (name, args) => (await client.getPrompt({ name, arguments: args })).messages[0].content.text;

  assert.equal(
    await text("debug_failure", { app_id: appId, deploy_id: deployId }),
    `Use the SakooCloud tools. Call sakoocloud_diagnose for app ${appId}, deployment ${deployId}. Find the root cause, fix it in my code if the cause is there, and ask me before any deploy or change on SakooCloud.`,
  );
  assert.doesNotMatch(await text("debug_failure", { app_id: appId }), /deployment/);
  assert.match(await text("deploy_project", { path: "/work/shop" }), /^Deploy the project at \/work\/shop to SakooCloud\. Call sakoocloud_detect_runtime first/);
  assert.match(await text("migrate_to_sakoocloud", { path: "/work/shop", from: "Heroku" }), /^Move the project at \/work\/shop \(from Heroku\) to SakooCloud/);
  assert.match(await text("migrate_to_sakoocloud", { path: "/work/shop" }), /^Move the project at \/work\/shop to SakooCloud/);
});

test("prompt ids are validated", async (t) => {
  const { client } = await connect(t, null);
  await assert.rejects(client.getPrompt({ name: "debug_failure", arguments: { app_id: "../x" } }));
});

test("initialize returns usage instructions and the package version", async (t) => {
  const { client } = await connect(t, null);
  const instructions = client.getInstructions();
  assert.ok(instructions.length <= 1800, String(instructions.length));
  for (const needle of ["npx -y @sakoocloud/cli login", "SAKOOCLOUD_API_KEY", "sakoocloud_detect_runtime", "sakoocloud_diagnose", "sakoocloud_estimate_price", "VAT", "npx skills add sakoocloud/sakoocloud-ai"]) {
    assert.ok(instructions.includes(needle), needle);
  }
  const { version } = await import("../package.json", { with: { type: "json" } }).then((m) => m.default);
  assert.equal(client.getServerVersion().version, version);
  assert.ok(client.getServerCapabilities().prompts);
});
