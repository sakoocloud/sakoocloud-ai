---
name: debug-sakoocloud-app
description: >
  Find out why a SakooCloud app failed. Use when the user says "my deploy failed", "build error",
  "app is crashing", "crash loop", "502", "it worked locally", "container keeps restarting", "out
  of memory", "image pull error", "app won't start", or pastes a failed deployment id. Starts with
  sakoocloud_diagnose, reads the code, maps the cause, proposes a fix and asks before redeploying,
  retrying, rolling back or cancelling. The console button «بررسی با هوش مصنوعی» copies a prompt
  that begins here.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Debug a SakooCloud app

Find the root cause with evidence, fix it in the user's code when the cause is there, and change
nothing on SakooCloud without approval.

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
The console's «بررسی با هوش مصنوعی» button copies a prompt with an app id (and a deployment id)
that starts with `sakoocloud_diagnose`; use those ids as given.

## Workflow

1. Call `sakoocloud_diagnose` `{ app_id, deploy_id? }` first. It returns the app state, the
   container diagnosis, the deployment, the build log tail and the runtime log tail (secrets
   redacted) and some next-step hints. Do not start with raw log calls.
2. If you need more detail, then read: `sakoocloud_get_app_diagnosis` `{ app_id }`,
   `sakoocloud_list_deployments` `{ app_id }`, `sakoocloud_get_deployment` `{ app_id, deploy_id }`,
   `sakoocloud_get_build_logs` `{ app_id, deploy_id, cursor? }` (pass `cursor: 0` and advance it until
   `done: true` to read from the start), `sakoocloud_get_runtime_logs` `{ app_id }`,
   `sakoocloud_get_app_metrics` `{ app_id, range }`. Log reads ask for confirmation.
3. Read the user's code and config around the failing step: the build script, lockfile, start
   command, port binding, environment access. Look at the files, do not guess.
4. Match the evidence to a cause (table below), state it in one or two sentences with the log line
   that proves it, and propose the smallest fix.
5. Fix what is in the code yourself. For anything on SakooCloud, tell the user what you want to
   change and wait for approval, then act and re-check with `sakoocloud_diagnose`.

## Common causes

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Build fails at install or `module not found` | Missing or mismatched dependency, lockfile out of sync, private package, wrong runtime version | Fix `package.json`/lockfile, pick a version from `sakoocloud_get_runtime_versions`, set build-time env (`is_build_time`) |
| Build passes, app unreachable or 502 | App listens on the wrong port or on `127.0.0.1` | Listen on `0.0.0.0` and on `process.env.PORT`, or set `port` with `sakoocloud_update_app` |
| Starts, then exits quickly | Missing env var, DB not linked, bad config at boot | Compare `sakoocloud_get_env` (names only) with what the code reads; `sakoocloud_link_db` |
| Exit code 1 / 2 | Application error at startup | Read the runtime log tail and fix the code |
| Exit code 137, "OOMKilled" | Out of memory | Check `sakoocloud_get_app_metrics`, then size up memory (see below) |
| Exit code 127 or 126 | Start command or binary not found/executable | Fix the start script or `root_dir` |
| `image_pull` state | Wrong image name or tag, private registry without a secret | Fix `image_tag`; add a registry secret and assign it to the app |
| `pending` for long | Quota or resources exhausted | Check `sakoocloud_get_usage` and the wallet with `optimize-sakoocloud-cost` |
| Works until a DB call fails | Database credentials/TLS/public access mismatch | See `manage-sakoocloud-database` |

## Out of memory

Never raise the size silently. Get the current usage from `sakoocloud_get_app_metrics`, price the new size
with `sakoocloud_estimate_price` `{ kind: "app", resize_resource_id: app_id, memory_mi }`, show
`deltaMonthly` and ask. Then `sakoocloud_update_app` `{ app_id, cpu_limit, memory_limit }` (send both).
Also check for a real leak before paying for more memory.

## Actions that need approval

State the effect and ask first:

- `sakoocloud_redeploy_app` `{ app_id }`: rebuilds and restarts with the current config.
- `sakoocloud_retry_deployment` `{ app_id, deploy_id }`: re-runs a failed deployment.
- `sakoocloud_rollback_deployment` `{ app_id, deploy_id }`: returns to an earlier good deployment;
  pick the last one whose status was successful from `sakoocloud_list_deployments`.
- `sakoocloud_cancel_deployment` `{ app_id, deploy_id }`: stops a build that is still running.

After any of them, call `sakoocloud_diagnose` again and report the result. If the same failure comes
back, stop and re-read; do not loop through redeploys.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
