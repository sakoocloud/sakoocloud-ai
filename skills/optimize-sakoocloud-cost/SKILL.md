---
name: optimize-sakoocloud-cost
description: >
  Understand and reduce SakooCloud spending. Use when the user says "how much will this cost",
  "what am I paying", "my bill", "wallet balance", "how long will my credit last", "budget",
  "price estimate", "make it cheaper", "right-size", "I'm over quota", "which package am I on",
  "invoices", or "backup cost". Read-only: estimates, package, wallet, forecast, spend, budget and
  right-sizing from metrics. Purchases, package switches, top-ups and budget changes are done by
  the user in the dashboard.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Optimize SakooCloud cost

SakooCloud is pay-as-you-go: a feature package (read it from `sakoocloud_get_plans`) plus hourly CPU, memory, disk,
storage and backup charges taken from the wallet. VAT is added on top of every price. Never quote a
price from memory: read it from a tool and show the figures as returned (Toman).

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
Money moves are not available to the agent: buying a package, switching package, topping up the wallet
and changing the budget are done by the user in the dashboard. Say so when the need comes up.

## Estimate before any change

- `sakoocloud_get_priced_tiers` `{ kind, engine?, project_id? }`: presets, bounds and engine minimums.
- `sakoocloud_estimate_price` `{ kind, cpu_milli?, memory_mi?, disk_gb?, replicas?, autoscale_min?,
  autoscale_max?, db_type?, backup?, backup_keep?, project_id?, resize_resource_id? }`: hourly, daily and monthly
  cost, the quota, the wallet runway and `violations`. For a resize pass `resize_resource_id`; omitted axes keep
  their size and `deltaMonthly` is the change. If `violations` is not empty, the size cannot be created.
- `sakoocloud_get_public_tiers` and `sakoocloud_estimate_public_price`: "what would X cost" with no account state.
- Storage and registry: `sakoocloud_get_storage_pricing`, `sakoocloud_get_registry_pricing`.
- Replicas multiply CPU and memory cost; autoscaling can reach its maximum. Estimate the maximum.

## Read the account's money state

- Package and quota: `sakoocloud_get_plans`, `sakoocloud_get_plan_status`, `sakoocloud_get_usage` `{ project_id? }`.
  `sakoocloud_preview_plan_change` and `sakoocloud_preview_plan_downgrade` show what a switch would do; only
  the user can make it. Packages replaced add-ons; `sakoocloud_get_my_addons` is history only.
- Wallet: `sakoocloud_get_wallet`, `sakoocloud_get_wallet_forecast` (runway in hours),
  `sakoocloud_get_wallet_spend` `{ from, to, compare_from?, compare_to? }` (spend by resource, with
  period comparison), `sakoocloud_get_wallet_transactions` `{ limit?, offset? }`,
  `sakoocloud_get_invoices`, `sakoocloud_get_budget`.
- A low wallet is not a bug. Show the runway and send the user to the dashboard to top up.
- AI usage: `sakoocloud_get_agent_usage` `{ period? }`.

## Find savings

1. Spend by resource: `sakoocloud_get_wallet_spend` for the last period, sort by cost.
2. For each large app: `sakoocloud_get_app_metrics` `{ app_id, range: "24h" }` (use a week if available) for CPU and
   memory. Sustained use far below the limit means it can shrink; peaks near the limit mean it should not.
3. Estimate the smaller size with `resize_resource_id` and show `deltaMonthly`. Resize only after approval.
4. Idle resources: apps that are stopped but still hold disks, unused disks, forgotten staging environments,
   old clone databases, large buckets or registries with stale data. List with the matching `list_*`
   tools and let the user decide; deletion is theirs to approve.
5. Replicas and autoscale: one replica is the default; more only where availability needs it.
6. Backups: stored backup GB is billed after the allowance. `sakoocloud_get_backup_usage` and
   `sakoocloud_get_account_backup_usage` show stored size and cost; `sakoocloud_list_account_backups` lists them
   across projects. Shorten retention or drop schedules on databases that do not need them, after asking.
7. Don't recommend going below engine minimums or turning off backups on production data to save money
   without saying what risk it adds.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
