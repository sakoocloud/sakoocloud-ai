import type { CreateTaskInput, UpdateTaskInput } from "@sakoocloud/sdk";
import { z } from "zod";
import { defineTool, isoDateOrTimestamp, resourceId } from "./shared.js";
import type { ToolDefinition } from "./shared.js";

const taskStatus = z.enum(["backlog", "todo", "doing", "review", "done", "canceled"]);
const taskPriority = z.enum(["none", "low", "medium", "high", "urgent"]);
const taskType = z
  .enum(["epic", "story", "task", "bug"])
  .describe("An epic groups stories, tasks and bugs; it has no parent and no sprint of its own.");
const day = z.string().date().describe("YYYY-MM-DD");
const title = z.string().min(1).max(255);
const description = z.string().max(20_000).describe("Markdown");
const brief = z.string().max(500).describe("One or two plain sentences shown under the title; details go in description.");
const estimate = z.number().int().min(0).max(100).describe("Story points, 0-100");
const labels = z.array(z.string().max(30)).max(10);
const sprintName = z.string().max(120);
const sprintGoal = z.string().max(500);
const criterionTitle = z.string().max(500).regex(/\S/, "Must not be blank");
const parentId = resourceId.describe("An epic, or the task this one is a subtask of. A subtask always follows its parent's sprint.");
const sprintId = resourceId.describe("A planned or active sprint from sakoocloud_list_sprints. Never set it on an epic or a subtask.");

const project = { project_id: resourceId };
const task = { task_id: resourceId };

// The API takes an estimate on create and update; the SDK's input types do not list it yet.
type CreateInput = CreateTaskInput & { estimate?: number };
type UpdateInput = UpdateTaskInput & { estimate?: number | null };

const listTasks = defineTool(
  "sakoocloud_list_tasks",
  "List a project's tasks, epics and subtasks. Use it to find work or task ids; narrow it with the filters, because a project can hold more than a thousand tasks. Descriptions are left out unless include_description is true; read one task in full with sakoocloud_get_task. parentId links a task to its epic or a subtask to its parent.",
  {
    ...project,
    status: taskStatus.optional(),
    type: taskType.optional(),
    sprint_id: resourceId.nullable().optional().describe("Only this sprint; null = only tasks in no sprint."),
    assignee_id: resourceId.nullable().optional().describe("Only this person; null = only unassigned tasks."),
    include_description: z.boolean().optional(),
  },
  async (client, { project_id, status, type, sprint_id, assignee_id, include_description }) => {
    const matching = (await client.getTasks(project_id)).filter(
      (item) =>
        (status === undefined || item.status === status) &&
        (type === undefined || item.type === type) &&
        (sprint_id === undefined || item.sprintId === sprint_id) &&
        (assignee_id === undefined || item.assigneeId === assignee_id),
    );
    if (include_description) return { tasks: matching };
    return { tasks: matching.map(({ description: _omitted, ...item }) => item) };
  },
);

const getTask = defineTool(
  "sakoocloud_get_task",
  "Get one task in full, with its description. Call it before working on a task, then read sakoocloud_list_task_criteria for its definition of done and sakoocloud_list_task_comments for the discussion.",
  task,
  async (client, { task_id }) => client.tasks.get(task_id),
);

const createTask = defineTool(
  "sakoocloud_create_task",
  "Create a task, story, bug or epic in a project. Set parent_id to put it in an epic or to make it a subtask of another task. Set sprint_id only on work that is neither an epic nor a subtask. start_date must not be after due_date. Write the definition of done as criteria with sakoocloud_add_task_criterion, not in the description.",
  {
    ...project,
    title,
    description: description.optional(),
    brief: brief.optional(),
    type: taskType.optional(),
    parent_id: parentId.optional(),
    sprint_id: sprintId.optional(),
    app_id: resourceId.optional(),
    status: taskStatus.optional(),
    priority: taskPriority.optional(),
    estimate: estimate.optional(),
    start_date: day.optional(),
    due_date: isoDateOrTimestamp.optional(),
    labels: labels.optional(),
    assignee_id: resourceId.optional(),
  },
  async (client, args) => {
    const input: CreateInput = {
      title: args.title,
      description: args.description,
      brief: args.brief,
      type: args.type,
      parentId: args.parent_id,
      sprintId: args.sprint_id,
      appId: args.app_id,
      status: args.status,
      priority: args.priority,
      estimate: args.estimate,
      startDate: args.start_date,
      dueDate: args.due_date,
      labels: args.labels,
      assigneeId: args.assignee_id,
    };
    return client.createTask(args.project_id, input);
  },
);

const updateTask = defineTool(
  "sakoocloud_update_task",
  "Change a task. Send only the fields to change; null clears a field. Moving a task to another sprint moves its subtasks too, and a subtask's own sprint cannot be set. A task under another task cannot become an epic, and an epic that holds tasks cannot change type. Before setting status done, check the task's criteria.",
  {
    ...task,
    title: title.optional(),
    description: description.nullable().optional(),
    brief: brief.nullable().optional(),
    type: taskType.optional(),
    parent_id: parentId.nullable().optional(),
    sprint_id: sprintId.nullable().optional(),
    status: taskStatus.optional(),
    position: z.number().finite().optional().describe("Order in the project: a number between the positions of the two neighbours."),
    app_id: resourceId.nullable().optional(),
    priority: taskPriority.optional(),
    estimate: estimate.nullable().optional(),
    start_date: day.nullable().optional(),
    due_date: isoDateOrTimestamp.nullable().optional(),
    labels: labels.optional(),
    assignee_id: resourceId.nullable().optional(),
  },
  async (client, args) => {
    const input: UpdateInput = {
      title: args.title,
      description: args.description,
      brief: args.brief,
      type: args.type,
      parentId: args.parent_id,
      sprintId: args.sprint_id,
      status: args.status,
      position: args.position,
      appId: args.app_id,
      priority: args.priority,
      estimate: args.estimate,
      startDate: args.start_date,
      dueDate: args.due_date,
      labels: args.labels,
      assigneeId: args.assignee_id,
    };
    return client.updateTask(args.task_id, input);
  },
);

const deleteTask = defineTool(
  "sakoocloud_delete_task",
  "Delete a kanban task from an SakooCloud project",
  task,
  async (client, { task_id }) => {
    await client.deleteTask(task_id);
    return { success: true };
  },
);

const listSprints = defineTool(
  "sakoocloud_list_sprints",
  "List a project's sprints: the active one first, then the planned ones, then the completed ones. Use it to get a sprint_id for the task tools.",
  project,
  async (client, { project_id }) => ({ sprints: await client.tasks.listSprints(project_id) }),
);

const createSprint = defineTool(
  "sakoocloud_create_sprint",
  "Create a planned sprint. Without a name the platform numbers it. Fill it by setting sprint_id on tasks; starting and completing a sprint is done by a person in the console.",
  { ...project, name: sprintName.optional(), goal: sprintGoal.optional(), start_date: day.optional(), end_date: day.optional() },
  async (client, { project_id, name, goal, start_date, end_date }) =>
    client.tasks.createSprint(project_id, { name, goal, startDate: start_date, endDate: end_date }),
);

const updateSprint = defineTool(
  "sakoocloud_update_sprint",
  "Change the name, goal or dates of a planned or active sprint. Send only the fields to change; null clears one. An active sprint must keep both dates, and a completed sprint cannot be changed.",
  {
    sprint_id: resourceId,
    name: sprintName.regex(/\S/, "Must not be blank").optional(),
    goal: sprintGoal.nullable().optional(),
    start_date: day.nullable().optional(),
    end_date: day.nullable().optional(),
  },
  async (client, { sprint_id, name, goal, start_date, end_date }) =>
    client.tasks.updateSprint(sprint_id, { name, goal, startDate: start_date, endDate: end_date }),
);

const listTaskCriteria = defineTool(
  "sakoocloud_list_task_criteria",
  "List a task's acceptance criteria with their done state. They are the task's definition of done: read them before starting and before setting the task to done.",
  task,
  async (client, { task_id }) => ({ criteria: await client.tasks.listCriteria(task_id) }),
);

const addTaskCriterion = defineTool(
  "sakoocloud_add_task_criterion",
  "Add one acceptance criterion to a task: a single result that can be checked. A task holds at most 50.",
  { ...task, title: criterionTitle },
  async (client, { task_id, title: text }) => client.tasks.addCriterion(task_id, { title: text }),
);

const updateTaskCriterion = defineTool(
  "sakoocloud_update_task_criterion",
  "Tick, untick, rename or reorder an acceptance criterion. Set done to true only after the result was checked. Take criterion_id from sakoocloud_list_task_criteria.",
  {
    criterion_id: resourceId,
    title: criterionTitle.optional(),
    done: z.boolean().optional(),
    position: z.number().finite().optional(),
  },
  async (client, { criterion_id, title: text, done, position }) => client.tasks.updateCriterion(criterion_id, { title: text, done, position }),
);

const listTaskComments = defineTool(
  "sakoocloud_list_task_comments",
  "List a task's comments, oldest first. Read them for decisions and questions that are not in the description.",
  task,
  async (client, { task_id }) => ({ comments: await client.tasks.listComments(task_id) }),
);

const addTaskComment = defineTool(
  "sakoocloud_add_task_comment",
  "Comment on a task, for example to report progress, a result or a question. The project's members see it, so never put secrets in it.",
  { ...task, body: z.string().max(10_000).regex(/\S/, "Must not be blank") },
  async (client, { task_id, body }) => client.tasks.addComment(task_id, { body }),
);

export const taskTools: ToolDefinition[] = [
  listTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  listSprints,
  createSprint,
  updateSprint,
  listTaskCriteria,
  addTaskCriterion,
  updateTaskCriterion,
  listTaskComments,
  addTaskComment,
];
