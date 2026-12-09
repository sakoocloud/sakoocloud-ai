---
name: build-sakoocloud-functions
description: >
  Build serverless functions on SakooCloud. Use when the user says "serverless function", "FaaS",
  "lambda-style handler", "HTTP function", "scheduled function", "cron function", "queue
  trigger", "update the function code", "redeploy the function", "function metrics", or "function
  build failed". Covers creating functions, triggers (http, cron, queue), source, redeploys and
  metrics.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Build SakooCloud functions

Small handlers that run on demand: an HTTP endpoint, a schedule, or a queue message. For long-running
services use an app (`deploy-to-sakoocloud`); for a command that runs inside an existing app on a
schedule, use an app cron job (`operate-sakoocloud-app`).

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
Pick the project with `sakoocloud_list_projects`. Resolve a function with `sakoocloud_list_functions`.

## Create and ship

1. No MCP tool prices functions (`sakoocloud_estimate_price` covers apps and databases only). Say so, point the
   user to the dashboard price for functions, and ask before creating anything.
2. `sakoocloud_create_function` `{ project_id, name, entryFile?, code?, memoryMb?, timeoutSec? }`.
   `code` is an inline Node.js handler (about 256 KB at most); `entryFile` names the exported handler,
   such as `index.handler`. Keep memory and timeout as low as the work allows, since both are billed.
3. Write the handler to the user's code first, review it with them, then pass it. Do not embed secrets in the
   code. Read them from environment or a secret.
4. `sakoocloud_get_function` `{ function_id }` until the build is ready. If the build failed, read the
   function and its source with `sakoocloud_get_function_source`, fix the code, and redeploy.
5. Settings: `sakoocloud_update_function` `{ function_id, name?, entryFile?, memoryMb?, timeoutSec? }`.
6. New source: `sakoocloud_redeploy_function` `{ function_id, code }` replaces the code and rebuilds.
   Read the current source first and show what changes; ask before replacing production code.

## Triggers

`sakoocloud_create_function_trigger` `{ function_id, type, cronSchedule?, queueRef?, enabled? }`:

- `http`: gives the function a public URL. Anyone with the URL can call it, so validate inputs and
  authenticate in the handler when the work is not public.
- `cron`: needs `cronSchedule` (5-field cron expression).
- `queue`: needs `queueRef`.

List with `sakoocloud_list_function_triggers` `{ function_id }`; remove with
`sakoocloud_delete_function_trigger`. Check what an existing trigger does before disabling or deleting it.

## Observe

- `sakoocloud_get_function_metrics` `{ function_id, range? }`: invocations, errors, duration, memory. Use
  it to right-size memory and timeout, and check cost with `optimize-sakoocloud-cost`.
- `sakoocloud_get_function` returns the status and the last build outcome.
- `sakoocloud_delete_function` is permanent; confirm the name.

## Common problems

- Build fails: syntax or missing dependency in `code`; fix and redeploy.
- Timeouts: raise `timeoutSec` only after checking what the handler waits on.
- Out of memory: check metrics, raise `memoryMb` after estimating the price.
- Handler not found: `entryFile` does not match the exported name.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
