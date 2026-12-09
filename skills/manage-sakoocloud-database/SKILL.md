---
name: manage-sakoocloud-database
description: >
  Create and run managed databases on SakooCloud. Use when the user says "create a database",
  "I need Postgres/Redis/MongoDB/MySQL/MariaDB/Valkey/Memcached/RabbitMQ/Kafka", "link the
  database to my app", "database backups", "restore a backup", "clone a database", "open the
  database to the internet", "enable TLS/SSL on the database", "Postgres extension",
  "upgrade the database image", "database logs/metrics", or "resize the database". Credentials
  are never fetched by the agent.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Manage a SakooCloud database

Managed databases live inside a project next to its apps. Engines: postgres, redis, mongo, mysql,
mariadb, valkey, memcached, rabbitmq, kafka.

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
Resolve the database with `sakoocloud_list_databases` `{ project_id? }` and use `db_id`.

## Create and link

1. `sakoocloud_get_database_versions`: pick an available version for the engine.
2. Price it: `sakoocloud_get_priced_tiers` `{ kind: "database", engine }` and
   `sakoocloud_estimate_price` `{ kind: "database", db_type, disk_gb, cpu_milli?, memory_mi?, backup?,
   backup_keep?, project_id }`. Show hourly and monthly cost (VAT is added on top) and fix any
   `violations` (engine minimums). Backups and disk are part of the bill.
3. Backups are opt-in: the console creates databases with backups off. Ask the user whether they want
   automatic backups and how long to keep them; do not enable them silently. Then
   `sakoocloud_create_database` `{ project_id, name, type, version, storage_gb, cpu_limit, memory_limit,
   replica_set?, backup_schedule, backup_retention_days }` (`replica_set` is for mongo only;
   `backup_schedule: null` means no automatic backups; retention is 1-30 days and more days means more stored GB).
4. Wait until `sakoocloud_get_database` `{ db_id }` reports ready.
5. Link an app: `sakoocloud_link_db` `{ app_id, database_id, env_prefix? }` injects the connection
   variables (for example `DATABASE_URL`) into the app, then `sakoocloud_redeploy_app` so it takes effect.
   Undo with `sakoocloud_unlink_db` `{ app_id, link_id }`.

Credentials: the agent never fetches database passwords or connection strings. If the user needs them
for a client tool, send them to the dashboard or the CLI's secure delivery.

## Public access

Apps in the same project should use the link, not the public endpoint.
`sakoocloud_enable_db_public_access` `{ db_id }` exposes the database to the internet. Explain the risk,
recommend TLS (below), and ask. `sakoocloud_disable_db_public_access` closes it and breaks anything
connecting that way; name what will break and ask.

## TLS

1. `sakoocloud_get_database_tls` `{ db_id }` returns `supported`, `enabled`, `requirable`, `required`.
2. `sakoocloud_set_database_tls` `{ db_id, enabled?: true, required?: boolean }`. Turning TLS on or
   requiring it restarts the database once (data is kept). Requiring TLS refuses non-TLS clients,
   including apps in the project that connect without TLS. List the linked apps with
   `sakoocloud_get_app_links` first and ask for approval; enable TLS before requiring it.

## PostgreSQL extensions and image upgrade

- `sakoocloud_list_database_extensions` `{ db_id }`: each extension is `enabled`, `available` or
  `needs_upgrade`; `requiresPreload` means a restart is needed.
- `sakoocloud_enable_database_extension` `{ db_id, name }` (write, confirm).
  `sakoocloud_disable_database_extension` `{ db_id, name }` is destructive: dependent objects can break.
- `needs_upgrade` means the image must be upgraded first: `sakoocloud_upgrade_database_image`
  `{ db_id, enableAfter? }` restarts the database. Take a backup first and ask.

## Backups, restore, clone

- `sakoocloud_list_backups` `{ db_id }`, `sakoocloud_create_backup` `{ db_id }` (on demand).
- `sakoocloud_set_backup_schedule` `{ db_id, schedule }`: one of `"0 * * * *"` (hourly), `"0 */12 * * *"`
  (12h), `"0 2 * * *"` (daily), `"0 2 * * 0"` (weekly), `"0 2 1 * *"` (monthly), in UTC; any other cron
  is refused; `null` turns automatic backups off.
- Stored backups are billed per GB after the allowance: `sakoocloud_get_backup_usage` shows the figures.
- To test a restore safely use `sakoocloud_clone_backup` `{ db_id, backup_id, name, cpu_limit?,
  memory_limit?, storage_gb? }`: it creates a new database and costs money while it runs.
- `sakoocloud_restore_backup` `{ db_id, backup_id }` overwrites the live database. Offer the clone
  first, state the data loss, and ask. `sakoocloud_delete_backup` is permanent.

## Resize, logs, metrics

- `sakoocloud_update_database` `{ db_id, storage_gb?, cpu_limit?, memory_limit? }`: storage only grows.
  Estimate with `resize_resource_id` first and ask.
- `sakoocloud_get_database_logs` `{ db_id, cursor? }`, `sakoocloud_get_database_metrics` `{ db_id, range? }`.
- `sakoocloud_delete_database` destroys the data; confirm the name and that a backup exists.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
