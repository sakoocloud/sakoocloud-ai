---
name: operate-sakoocloud-app
description: >
  Run and maintain a deployed SakooCloud app. Use when the user says "app status", "restart my
  app", "stop/start the app", "scale up", "add replicas", "autoscaling", "show logs", "metrics",
  "alert me when CPU is high", "make the app private", "restrict by IP", "allowlist", "add a cron
  job", "manage secrets", "project env vars", "invite a teammate", "activity log", or "kanban
  tasks". Covers status, replicas, logs, metrics, alerts, restart/stop/start, scaling, public
  address, IP allowlist, cron jobs, secrets, project env, team and tasks.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Operate a SakooCloud app

Day-two work on apps that already exist. Deploying a new app is `deploy-to-sakoocloud`; a failure
is `debug-sakoocloud-app`.

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
Resolve the app with `sakoocloud_list_apps` `{ project_id? }` and use its id.

## Status, logs, metrics

- `sakoocloud_get_app` `{ app_id }`: status, runtime, size, address. `sakoocloud_get_app_replicas`
  `{ app_id }`: running replicas and their state.
- `sakoocloud_get_runtime_logs` `{ app_id, lines }`: recent logs (asks for confirmation).
- `sakoocloud_get_app_metrics` `{ app_id, range }` (e.g. `"1h"`, `"24h"`): CPU, memory, traffic.
- `sakoocloud_get_app_links` `{ app_id }`: linked databases.
- Alerts: `sakoocloud_create_alert_rule` `{ resource_id, resource_type, metric, operator, threshold,
  duration_minutes?, notify_via? }` (for example CPU `gt` 80 for 5 minutes); manage with
  `sakoocloud_list_alert_rules`, `sakoocloud_toggle_alert_rule` `{ rule_id, enabled }`,
  `sakoocloud_delete_alert_rule` `{ rule_id }`.

## Restart, stop, start

`sakoocloud_restart_app`, `sakoocloud_stop_app`, `sakoocloud_start_app` (all `{ app_id }`). Stopping
takes the app offline; a restart drops in-flight requests. Say so and ask. Stopped apps still hold
their disks.

## Scaling

Use `sakoocloud_update_app` `{ app_id, cpu_limit?, memory_limit?, replicas?, autoscale_enabled?,
autoscale_min?, autoscale_max? }`. Replicas multiply the CPU and memory bill.

1. Read current usage with `sakoocloud_get_app_metrics`.
2. `sakoocloud_estimate_price` `{ kind: "app", resize_resource_id: app_id, replicas?, cpu_milli?,
   memory_mi?, autoscale_min?, autoscale_max? }`. Autoscaling is billed at its maximum footprint
   when it scales out; show `deltaMonthly` for the maximum.
3. Ask for approval, then apply. Send cpu and memory together.

## Public address and IP allowlist

- Public address on/off: `sakoocloud_update_app` `{ app_id, internal_only }`. `true` removes the
  public address (only other apps in the project can call it); `false` exposes it. Both change who can
  reach the app; ask first and name the effect.
- IP allowlist: `sakoocloud_set_app_allowlist` `{ app_id, sources }` where `sources` is a list of
  IPs or CIDR ranges. An empty list opens the app to everyone. Setting a list blocks every other
  address, including the user's own if it is missing; confirm their current IP is included.

## Cron jobs

`sakoocloud_create_cron` `{ appId, name, schedule, command, timezone?, enabled? }` (5-field cron,
timezone defaults to Asia/Tehran, command runs in the app's container). Manage with
`sakoocloud_list_crons`, `sakoocloud_get_cron`, `sakoocloud_update_cron` `{ cron_id, ... }`,
`sakoocloud_run_cron` `{ cron_id }` (fires now), `sakoocloud_get_cron_runs`,
`sakoocloud_get_cron_run_logs` `{ cron_id, job_name }`, `sakoocloud_delete_cron`.

## Secrets and environment

- Secrets: `sakoocloud_create_secret` `{ project_id, name, type, data }` (`registry` for private
  image pulls with `{ registry, username, password }`, `kv` for key/value). Values are write-only.
  `sakoocloud_assign_secret_to_app` / `sakoocloud_unassign_secret_from_app` redeploy the app; say so.
  `sakoocloud_update_secret` replaces the data; `sakoocloud_delete_secret` is destructive.
  Get the secret values from the user, never from files or logs.
- App env: `sakoocloud_get_env` `{ app_id }` returns names; `include_values: true` shows non-secret
  values after confirmation. `sakoocloud_set_env`, `sakoocloud_delete_env_var` `{ app_id, key }`.
- Project env (shared by all apps; app-level wins on conflict): `sakoocloud_get_project_env`,
  `sakoocloud_set_project_env` `{ project_id, vars }`, `sakoocloud_delete_project_env_var`.
- Any env or secret change needs `sakoocloud_redeploy_app` to take effect.

## Team, activity, tasks

- `sakoocloud_invite_member` `{ project_id, email, role }` (admin, developer or viewer),
  `sakoocloud_list_members`, `sakoocloud_update_member_role` `{ project_id, user_id, role }`,
  `sakoocloud_remove_member` `{ project_id, user_id }`, `sakoocloud_list_invites`,
  `sakoocloud_cancel_invite` `{ token }`. Inviting or removing someone is a write; confirm the email and role.
- `sakoocloud_get_activity` `{ project_id }`: audit log of who changed what.
- Tasks: `sakoocloud_list_tasks` `{ project_id, status?, sprint_id?, type?, assignee_id? }`, `sakoocloud_get_task`,
  `sakoocloud_create_task`, `sakoocloud_update_task`, `sakoocloud_delete_task`. Sprints: `sakoocloud_list_sprints`,
  `sakoocloud_create_sprint`, `sakoocloud_update_sprint`. Definition of done: `sakoocloud_list_task_criteria`,
  `sakoocloud_add_task_criterion`, `sakoocloud_update_task_criterion`. Discussion: `sakoocloud_list_task_comments`,
  `sakoocloud_add_task_comment`.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
