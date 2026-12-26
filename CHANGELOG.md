# Changelog

## Unreleased

Needs `@sakoocloud/sdk` 0.14.

- Task tools know epics, sprints, start dates, briefs, parents and estimates, and every current status and priority.
- New tools for one task, sprints, acceptance criteria and comments.
- `sakoocloud_list_tasks` filters by status, sprint, type and assignee, and leaves descriptions out unless `include_description` is true.
- Task tools check ids, dates and lengths before calling the API.
- Hosted server: customers sign in through the browser, a machine user's key keeps working for CI, and it offers building
  and operating tools, filtered by what the caller may do.

## 0.12.2 — 2026-12-23

- The file that holds your login stays readable by you only after a token refresh.
- `sakoocloud_create_ticket` and `sakoocloud_reply_ticket` no longer take `attachment_urls`: the API refuses it.

## 0.12.1 — 2026-12-14

- Direct DNS setup to CDN and omit the retired standalone zone quota from billing summaries.

## 0.12.0 — 2026-12-09

Needs `@sakoocloud/sdk` 0.10.

### Added
- 78 tools (279 in all): CDN (domains, purge, metrics, DNS, SSL, caching, security settings and rules,
  reports, troubleshooting), support tickets, migrations, log drains, AI gateway, platform status, app and
  database events and log history, database parameters, Kafka and Meilisearch reads, bucket custom domains,
  registry tags and artifacts, function test requests and build logs, billing profile, invoices and agent plans.
- `purge`, `abort`, `cutover`, `close` and `decline` tools are destructive and ask for confirmation.
- Log-history tools strip credentials from every line, like the existing log tools.

### Changed
- The skills guard also checks that every argument shown for a tool exists in its input schema.

### Never exposed
- Secrets (AI key create/rotate, log-drain secrets, bucket key credentials, database companion password,
  CDN origin certificate keys) and money moves (paying invoices, buying plans, changing a CDN plan).

## 0.11.0 — 2026-12-09

Requires `@sakoocloud/sdk` ^0.9.0 (published to npm first).

### Added
- `sakoocloud_detect_runtime { path }`: picks the SakooCloud runtime for a local folder with the
  same rules as the CLI (works without login; returns names of deciding files, never contents).
- `sakoocloud_diagnose { app_id, deploy_id? }`: app status, platform diagnosis, latest deployment,
  redacted build and runtime log tails and next steps in one call.
- Apps: `get_app_diagnosis`, `get_app_replicas`, `get_runtime_versions`, `set_app_allowlist`,
  `cancel_deployment`.
- Databases: `get_database_tls`, `set_database_tls`, `list_database_extensions`,
  `enable_database_extension`, `disable_database_extension`, `upgrade_database_image`.
- Storage and registry: `list_storage_regions`, `get_storage_pricing`, `get_registry_pricing`,
  `get_bucket_policy`, `set_bucket_policy`, `delete_bucket_policy`, `list_bucket_keys`,
  `delete_bucket_key`.
- MCP prompts `debug_failure`, `deploy_project`, `migrate_to_sakoocloud`, and server
  `instructions` that explain login, the starting tools and the safety rules to any AI.
- README: quickstart, troubleshooting, agent skills and plugins.

### Changed
- Without a login the server now starts; every API tool answers "Not logged in to SakooCloud" with
  the command to run, instead of the process exiting.
- `sakoocloud_create_app.runtime` is an enum of the 28 runtimes; `sakoocloud_update_app` accepts
  `internal_only`.
- Bucket size is capped at 1024 GB; bucket and registry descriptions no longer mention a free
  allowance; price text says VAT is added on top.
- The server reports its real package version.

## 0.10.0 — 2026-12-01

SakooCloud moved to pay-as-you-go on 2026-12-01: fixed plans and add-ons are retired, replaced by
feature packages (`fp-start`, `fp-dev`, `fp-pro`, `fp-business`) plus hourly CPU / RAM / disk /
backup charges from the wallet. Requires `@sakoocloud/sdk` ^0.8.0 (published to npm first).

### Added (all read-only)
- Prices and sizes: `sakoocloud_get_priced_tiers`, `sakoocloud_get_public_tiers`,
  `sakoocloud_estimate_price` (also prices a resize via `resize_resource_id`),
  `sakoocloud_estimate_public_price`.
- Package and wallet: `sakoocloud_get_plan_status`, `sakoocloud_preview_plan_change`,
  `sakoocloud_preview_plan_downgrade`, `sakoocloud_get_wallet_forecast`,
  `sakoocloud_get_wallet_spend`, `sakoocloud_get_budget`.
- Backups cost: `sakoocloud_get_account_backup_usage`, `sakoocloud_get_backup_usage`,
  `sakoocloud_list_account_backups`, `sakoocloud_list_backup_schedules`.
- `sakoocloud_create_database` accepts `backup_schedule` and `backup_retention_days`.
- Public price lists and quota reads run without a confirmation prompt; tools that disclose the
  wallet balance ask first, like `get_wallet`.

### Changed
- Sizes: `cpu_limit` / `memory_limit` take any size as a pair (rounded up to the next step).
  Descriptions no longer say off-tier sizes are rejected.
- `sakoocloud_get_plans` describes the feature packages; `get_usage` describes the account quota;
  `get_tiers` points to `get_priced_tiers`.
- The skill (`skills/sakoocloud/SKILL.md`) and README describe pay-as-you-go. Purchases, package
  switches, top-ups and budget changes stay out of the tool set — the user does them in the
  dashboard.
- `pnpm-lock.yaml` resolves `@sakoocloud/sdk` from npm again (it pointed at a local `file:` link).

### Removed
- `sakoocloud_get_addons`: add-ons are retired, nothing is for sale. `get_my_addons` stays as
  purchase history.
