---
name: migrate-to-sakoocloud
description: >
  Move a project to SakooCloud from another platform. Use when the user says "migrate to
  SakooCloud", "move from Liara", "move from ArvanCloud", "leave Heroku", "move from Render",
  "I have a docker-compose file", "move from a VPS", "switch hosting", "what will it cost to move",
  or "move my database and domain". Builds an inventory, maps it to SakooCloud resources, shows a
  plan and monthly estimate, then executes step by step with approval; DNS cut-over comes last.
license: Proprietary
metadata:
  version: "0.12.1"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Migrate to SakooCloud

Plan first, show the plan and price, then execute one step at a time. The old platform keeps running until
the final DNS cut-over, so the user can roll back by leaving DNS alone.

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
You need the project folder (absolute path) and which platform it comes from.

## 1. Inventory

Read the project; do not ask for what the files already say. Look for: service definitions
(`docker-compose.yml`, `Procfile`, `app.json`, `render.yaml`, `liara.json`, platform config), runtime
files, `.env.example` (names only, never the values), database engines and versions, cron or worker
processes, object storage use, custom domains and where their DNS lives, persistent volumes, build and
start commands, ports, and anything that talks to a private network. Write the inventory as a table and
ask the user about gaps. Ask the user to export env values themselves; never have them paste secrets into chat.

## 2. Map

| Source | SakooCloud |
| --- | --- |
| Web service, worker | App (`sakoocloud_create_app`), one per service |
| Postgres, MySQL, Mongo, Redis and others | Database (`manage-sakoocloud-database`); check `sakoocloud_get_database_versions` |
| Volume or local files | Persistent disk, or a bucket for user uploads (`manage-sakoocloud-storage`) |
| S3 / object storage | Bucket |
| Cron job | App cron (`operate-sakoocloud-app`) |
| Serverless function | Function (`build-sakoocloud-functions`) |
| Domain | Custom domain, optional CDN DNS or external DNS (`configure-sakoocloud-domain`) |
| Image in another registry | Deploy by `image_tag`, or push to the SakooCloud registry |

For every service call `sakoocloud_detect_runtime` `{ path }` with the service's folder and use its `runtime`.
Do not write Dockerfiles unless detection finds nothing and the user agrees; ask when both a Dockerfile and a
native runtime exist. For docker-compose, each service is a separate app and databases in the file become managed
databases rather than containers.

## 3. Plan and estimate

Pick sizes from the current platform's limits or metrics. Use `sakoocloud_get_priced_tiers` and
`sakoocloud_estimate_price` per resource (apps, databases, disks, buckets via `sakoocloud_get_storage_pricing`)
and add the totals. Present: the resource list, one monthly total (VAT is added on top), the wallet runway
from `sakoocloud_get_wallet_forecast`, the order of steps, what the user must do themselves, and the
risks. Ask for approval of the plan. Never quote prices from memory.

## 4. Execute, step by step

Ask for approval before each group; stop on the first error and re-read state.

1. Project: `sakoocloud_list_projects` or `sakoocloud_create_project`.
2. Databases first (apps need them), then storage.
3. Apps: `sakoocloud_create_app`, source (git or image; a local folder needs the user to run `sakoo deploy`),
   env via `sakoocloud_set_env` with values the user supplies, `sakoocloud_link_db`, then deploy.
4. Smoke test on the SakooCloud address from `sakoocloud_get_app`. Fix with `debug-sakoocloud-app`.
5. Crons, secrets, alerts, team members as listed in the plan.

## 5. Data moves (the user runs these)

The agent does not move data. Explain each move and give the commands for the user's machine; the user
supplies credentials in their own shell.

- Database: dump from the old host (`pg_dump`, `mysqldump`, `mongodump`, `redis` export), restore into the new
  database. To connect from outside, SakooCloud needs public access on that database
  (`sakoocloud_enable_db_public_access`, with TLS from `manage-sakoocloud-database`); close it again when
  finished. Get connection details from the dashboard or CLI. For a clean cut-over: freeze writes on the old
  system, take the final dump, restore, then switch.
- Objects: copy with `rclone` or `aws s3 sync` between buckets using keys the user created in the dashboard.
  Verify counts and sizes against the old bucket.
- Files on volumes: archive and restore with the disk backup flow in `manage-sakoocloud-storage`.

## 6. DNS cut-over, last

1. Lower the TTL at the old DNS provider a day ahead.
2. Add the domain to the app and verify it (`configure-sakoocloud-domain`); confirm the certificate is issued.
3. Switch the records. Watch the new app (`sakoocloud_get_runtime_logs`, `sakoocloud_get_app_metrics`).
4. Keep the old platform running for a few days, then let the user decide when to delete it. Do not delete anything
   on the old platform.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
