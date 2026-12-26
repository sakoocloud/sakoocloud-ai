import assert from "node:assert/strict";
import test from "node:test";
import { accept, connect } from "./helpers.mjs";

const projectId = "019b0000-0000-7000-8000-000000000001";
const taskId = "019b0000-0000-7000-8000-000000000002";
const sprintId = "019b0000-0000-7000-8000-000000000003";
const personId = "019b0000-0000-7000-8000-000000000004";

const call = (client, tool, args) => client.callTool({ name: `sakoocloud_${tool}`, arguments: args });
const body = (result) => JSON.parse(result.content[0].text);

const TASKS = [
  { id: "1", type: "epic", status: "todo", sprintId: null, assigneeId: null, description: "long" },
  { id: "2", type: "bug", status: "done", sprintId, assigneeId: personId, description: "long" },
  { id: "3", type: "bug", status: "todo", sprintId, assigneeId: null, description: "long" },
];

test("list_tasks filters after the fetch and leaves descriptions out unless asked", async (t) => {
  const { client } = await connect(t, { getTasks: async () => TASKS });
  const idsFor = async (filters) => body(await call(client, "list_tasks", { project_id: projectId, ...filters })).tasks.map((task) => task.id);
  assert.deepEqual(await idsFor({}), ["1", "2", "3"]);
  assert.deepEqual(await idsFor({ status: "todo" }), ["1", "3"]);
  assert.deepEqual(await idsFor({ type: "bug", status: "todo" }), ["3"]);
  assert.deepEqual(await idsFor({ sprint_id: sprintId }), ["2", "3"]);
  assert.deepEqual(await idsFor({ sprint_id: null }), ["1"]);
  assert.deepEqual(await idsFor({ assignee_id: personId }), ["2"]);
  assert.deepEqual(await idsFor({ assignee_id: null }), ["1", "3"]);

  const lean = body(await call(client, "list_tasks", { project_id: projectId })).tasks;
  assert.ok(lean.every((task) => !("description" in task)));
  const full = body(await call(client, "list_tasks", { project_id: projectId, include_description: true })).tasks;
  assert.ok(full.every((task) => task.description === "long"));
});

const fields = {
  title: "Pay", description: "d", brief: "b", type: "story", parent_id: taskId, sprint_id: sprintId, app_id: personId, status: "canceled",
  priority: "urgent", estimate: 5, start_date: "2027-01-01", due_date: "2027-01-02", labels: ["x"], assignee_id: personId,
};
const sent = {
  title: "Pay", description: "d", brief: "b", type: "story", parentId: taskId, sprintId, appId: personId, status: "canceled",
  priority: "urgent", estimate: 5, startDate: "2027-01-01", dueDate: "2027-01-02", labels: ["x"], assigneeId: personId,
};
const defined = (value) => JSON.parse(JSON.stringify(value));

test("create_task and update_task pass every field on", async (t) => {
  const calls = [];
  const api = { createTask: async (...args) => calls.push(args), updateTask: async (...args) => calls.push(args) };
  const { client } = await connect(t, api, accept);
  assert.equal((await call(client, "create_task", { project_id: projectId, ...fields })).isError, undefined);
  assert.equal((await call(client, "update_task", { task_id: taskId, ...fields, position: 1.5 })).isError, undefined);
  const nullable = ["description", "brief", "parent_id", "sprint_id", "app_id", "estimate", "start_date", "due_date", "assignee_id"];
  assert.equal((await call(client, "update_task", { task_id: taskId, ...Object.fromEntries(nullable.map((name) => [name, null])) })).isError, undefined);
  assert.deepEqual(defined(calls), [
    [projectId, sent],
    [taskId, { ...sent, position: 1.5 }],
    [taskId, { description: null, brief: null, parentId: null, sprintId: null, appId: null, estimate: null, startDate: null, dueDate: null, assigneeId: null }],
  ]);
});

// tool, arguments, SDK method, SDK arguments, is a read
const cases = [
  ["get_task", { task_id: taskId }, "get", [taskId], true],
  ["list_sprints", { project_id: projectId }, "listSprints", [projectId], true],
  ["create_sprint", { project_id: projectId, name: "S", start_date: "2027-01-01" }, "createSprint", [projectId, { name: "S", startDate: "2027-01-01" }], false],
  ["update_sprint", { sprint_id: sprintId, goal: null }, "updateSprint", [sprintId, { goal: null }], false],
  ["list_task_criteria", { task_id: taskId }, "listCriteria", [taskId], true],
  ["add_task_criterion", { task_id: taskId, title: "Works" }, "addCriterion", [taskId, { title: "Works" }], false],
  ["update_task_criterion", { criterion_id: taskId, done: true }, "updateCriterion", [taskId, { done: true }], false],
  ["list_task_comments", { task_id: taskId }, "listComments", [taskId], true],
  ["add_task_comment", { task_id: taskId, body: "Done\nnow" }, "addComment", [taskId, { body: "Done\nnow" }], false],
];

for (const [tool, args, method, expected, isRead] of cases) {
  test(`${tool} calls tasks.${method} and asks first only for a write`, async (t) => {
    const calls = [];
    let confirmations = 0;
    const api = { tasks: { [method]: async (...received) => (calls.push(received), []) } };
    const { client } = await connect(t, api, async () => (confirmations++, accept()));
    const result = await call(client, tool, args);
    assert.equal(result.isError, undefined, result.content[0].text);
    assert.deepEqual(defined(calls), [expected]);
    assert.equal(confirmations, isRead ? 0 : 1);
    const listed = (await client.listTools()).tools.find((entry) => entry.name === `sakoocloud_${tool}`);
    assert.deepEqual(listed.annotations, { readOnlyHint: isRead, destructiveHint: false });
  });
}

test("task inputs are checked at the boundary", async (t) => {
  const { client } = await connect(t, {}, accept);
  for (const [tool, args] of [
    ["create_task", { project_id: projectId, title: "" }],
    ["create_task", { project_id: projectId, title: "x", estimate: 101 }],
    ["create_task", { project_id: projectId, title: "x", start_date: "2027-02-30" }],
    ["create_task", { project_id: projectId, title: "x", brief: "x".repeat(501) }],
    ["create_task", { project_id: projectId, title: "x", labels: Array(11).fill("x") }],
    ["update_task", { task_id: "../x", title: "x" }],
    ["update_sprint", { sprint_id: sprintId, name: " " }],
    ["add_task_criterion", { task_id: taskId, title: " " }],
    ["add_task_comment", { task_id: taskId, body: "\n" }],
  ]) assert.equal((await call(client, tool, args)).isError, true, `${tool} ${JSON.stringify(args).slice(0, 80)}`);
});
