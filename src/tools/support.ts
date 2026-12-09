import { z } from "zod";
import { defineTool, pageNumber, pageSize, resourceId } from "./shared.js";
import type { ToolDefinition } from "./shared.js";

const LOGIN_SESSION = "Needs a login session (`npx -y @sakoocloud/cli login`), not an API key.";
const ticket = { ticket_id: resourceId };
const migration = { migration_id: resourceId };
const dataMigration = { data_migration_id: resourceId };
const drain = { app_id: resourceId, drain_id: resourceId };
const attachmentUrls = z.array(z.string().url().max(2048)).max(5).optional().describe("http(s) links");
const isoDateOrTimestamp = z.string().max(40).regex(/^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2})?)?$/);

// Support tickets (account plane)
const listTicketDepartments = defineTool(
  "sakoocloud_list_ticket_departments",
  `List the active support ticket departments. ${LOGIN_SESSION}`,
  {},
  async (client) => client.tickets.listDepartments(),
);

const listTicketCategories = defineTool(
  "sakoocloud_list_ticket_categories",
  `List the active support ticket categories; a new ticket needs one. ${LOGIN_SESSION}`,
  {},
  async (client) => client.tickets.listCategories(),
);

const listTickets = defineTool(
  "sakoocloud_list_tickets",
  `List the user's support tickets (every status except closed unless a status is given), optionally searching subject and reference. ${LOGIN_SESSION}`,
  {
    status: z.enum(["PENDING", "ANSWERED", "CLOSED"]).optional(),
    q: z.string().max(150).optional(),
    page: pageNumber,
    limit: pageSize,
  },
  async (client, { status, q, page, limit }) => client.tickets.list({ status, q, page, limit }),
);

const getTicket = defineTool(
  "sakoocloud_get_ticket",
  `Get a support ticket with all of its messages. ${LOGIN_SESSION}`,
  ticket,
  async (client, { ticket_id }) => client.tickets.get(ticket_id),
);

const createTicket = defineTool(
  "sakoocloud_create_ticket",
  `Open a support ticket. Take category_id from sakoocloud_list_ticket_categories and department_id from sakoocloud_list_ticket_departments (the default department is used when omitted). ${LOGIN_SESSION}`,
  {
    subject: z.string().min(3).max(150),
    priority: z.enum(["LOW", "MEDIUM", "HIGH"]),
    category_id: resourceId,
    department_id: resourceId.optional(),
    resource_arn: z.string().min(1).max(512).optional().describe("ARN of the project, app, database or bucket the ticket is about"),
    message: z.string().min(5).max(5000),
    attachment_urls: attachmentUrls,
  },
  async (client, args) =>
    client.tickets.create({
      subject: args.subject,
      priority: args.priority,
      categoryId: args.category_id,
      departmentId: args.department_id,
      resourceArn: args.resource_arn,
      message: args.message,
      attachmentUrls: args.attachment_urls,
    }),
);

const replyTicket = defineTool(
  "sakoocloud_reply_ticket",
  `Add a reply to a support ticket. ${LOGIN_SESSION}`,
  { ...ticket, content: z.string().min(1).max(5000), attachment_urls: attachmentUrls },
  async (client, { ticket_id, content, attachment_urls }) =>
    client.tickets.createMessage(ticket_id, { content, attachmentUrls: attachment_urls }),
);

const closeTicket = defineTool(
  "sakoocloud_close_ticket",
  `Close a support ticket (DESTRUCTIVE — the ticket can no longer be answered). ${LOGIN_SESSION}`,
  ticket,
  async (client, { ticket_id }) => client.tickets.close(ticket_id),
);

// Migrations
const listMigrations = defineTool(
  "sakoocloud_list_migrations",
  "List the site and app migrations of a project, newest first",
  { project_id: resourceId, page: pageNumber, limit: pageSize },
  async (client, { project_id, page, limit }) => client.migrations.list(project_id, { page, limit }),
);

const getMigration = defineTool(
  "sakoocloud_get_migration",
  "Get a site or app migration with its state, artifacts, execution steps and next action",
  migration,
  async (client, { migration_id }) => client.migrations.get(migration_id),
);

const listDataMigrations = defineTool(
  "sakoocloud_list_data_migrations",
  "List the database and storage data migrations, optionally only the active or finished ones",
  { filter: z.enum(["all", "active", "done"]).optional(), page: pageNumber, limit: pageSize },
  async (client, { filter, page, limit }) => client.dataMigrations.list({ filter, page, limit }),
);

const getDataMigration = defineTool(
  "sakoocloud_get_data_migration",
  "Get a database or storage data migration with its stages, progress and verification",
  dataMigration,
  async (client, { data_migration_id }) => client.dataMigrations.get(data_migration_id),
);

// Log drains
const listLogDrains = defineTool(
  "sakoocloud_list_log_drains",
  "List an app's log drains (destination, status and header names; never header values or the signing secret)",
  { app_id: resourceId },
  async (client, { app_id }) => client.logDrains.list(app_id),
);

const updateLogDrain = defineTool(
  "sakoocloud_update_log_drain",
  "Change an app log drain's format, HTTPS destination URL or enabled switch; fields left out keep their value. Headers are not editable here",
  {
    ...drain,
    format: z.enum(["http", "otlp"]).optional(),
    url: z.string().url().max(2048).startsWith("https://").optional(),
    enabled: z.boolean().optional(),
  },
  async (client, { app_id, drain_id, format, url, enabled }) => client.logDrains.update(app_id, drain_id, { format, url, enabled }),
);

const deleteLogDrain = defineTool(
  "sakoocloud_delete_log_drain",
  "Delete an app's log drain (DESTRUCTIVE — logs stop shipping to its destination)",
  drain,
  async (client, { app_id, drain_id }) => {
    await client.logDrains.delete(app_id, drain_id);
    return { success: true };
  },
);

const testLogDrain = defineTool(
  "sakoocloud_test_log_drain",
  "Send one sample log batch to an app log drain's destination and report the HTTP status it answered with",
  drain,
  async (client, { app_id, drain_id }) => client.logDrains.test(app_id, drain_id),
);

// AI gateway
const listAiModels = defineTool(
  "sakoocloud_list_ai_models",
  "List the models of the SakooCloud AI gateway with their prices",
  {},
  async (client) => client.aiGateway.listModels(),
);

const listAiKeys = defineTool(
  "sakoocloud_list_ai_keys",
  "List the user's AI gateway keys (name, status and budget; never the key value)",
  { page: pageNumber, limit: pageSize },
  async (client, { page, limit }) => client.aiGateway.listKeys({ page, limit }),
);

const deleteAiKey = defineTool(
  "sakoocloud_delete_ai_key",
  "Delete an AI gateway key (DESTRUCTIVE — anything still using it stops working)",
  { key_id: resourceId },
  async (client, { key_id }) => client.aiGateway.deleteKey(key_id),
);

const getAiUsageSummary = defineTool(
  "sakoocloud_get_ai_usage_summary",
  "Get the AI gateway usage summary (requests, tokens, cost per day and per model), optionally for one key and a date range",
  { key_id: resourceId.optional(), start_date: isoDateOrTimestamp.optional(), end_date: isoDateOrTimestamp.optional() },
  async (client, { key_id, start_date, end_date }) => client.aiGateway.getUsageSummary({ keyId: key_id, startDate: start_date, endDate: end_date }),
);

export const supportTools: ToolDefinition[] = [
  listTicketDepartments,
  listTicketCategories,
  listTickets,
  getTicket,
  createTicket,
  replyTicket,
  closeTicket,
  listMigrations,
  getMigration,
  listDataMigrations,
  getDataMigration,
  listLogDrains,
  updateLogDrain,
  deleteLogDrain,
  testLogDrain,
  listAiModels,
  listAiKeys,
  deleteAiKey,
  getAiUsageSummary,
];
