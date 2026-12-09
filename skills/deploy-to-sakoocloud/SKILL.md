---
name: deploy-to-sakoocloud
description: >
  Deploy a project to SakooCloud. Use when the user says "deploy this", "put this app online",
  "host my project on SakooCloud", "create an app", "deploy from GitHub", "deploy a Docker image",
  "set env vars", "connect a database to my app", "staging and production", "promote to
  production", or "install WordPress/n8n/Ghost". Detects the runtime from the project folder,
  prices it, creates the project and app, deploys from git, image or local folder, links
  databases, sets environment variables and follows the deployment.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Deploy to SakooCloud

Turn the user's project folder into a running app. Detect first, price second, create third.

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
You need the absolute path of the project folder; the MCP server's working directory is not the project.

## Workflow

1. Detect the runtime. Always call `sakoocloud_detect_runtime` `{ path }` first and use its `runtime`.
   - Never write a Dockerfile when a runtime was detected.
   - If `hasDockerfile` is true and `nativeRuntime` is also set, ask the user which to use
     (prefer the native runtime unless the Dockerfile is required).
   - If nothing was detected, ask the user. Write a Dockerfile only if they agree.
   - Valid runtimes: nodejs, nextjs, bun, deno, react, vue, angular, nuxt, sveltekit, astro,
     tanstack-start, solid-start, qwik, hono, python, django, flask, go, php, laravel, dotnet,
     rails, ruby, spring-boot, rust, static, docker, helm.
2. Pick the language version if the project needs a specific one: `sakoocloud_get_runtime_versions`
   lists the versions per toolchain (and which are LTS).
3. Choose the project: `sakoocloud_list_projects` and confirm with the user, or
   `sakoocloud_create_project` `{ name, description? }`.
4. Price it. `sakoocloud_get_priced_tiers` `{ kind: "app", project_id? }` gives presets and bounds;
   `sakoocloud_estimate_price` `{ kind, cpu_milli?, memory_mi?, replicas?, project_id? }` returns the
   hourly and monthly cost, wallet runway and `violations`. Show the figures exactly as returned (VAT
   is added on top of every price). If `violations` is not empty the size cannot be created; explain
   and propose another. Never quote a price from memory.
5. Create the app after the user approves: `sakoocloud_create_app`
   `{ project_id, name, runtime, port?, cpu_limit, memory_limit, root_dir? }`. Send cpu and memory
   together (e.g. `"500m"` and `"512Mi"`). Set `port` when the app does not listen on 3000. Use
   `root_dir` for a monorepo sub-folder.
6. Choose the source:
   - Git: `sakoocloud_update_app` `{ app_id, git_repo_url, git_branch, git_auto_deploy: true }`, then
     `sakoocloud_deploy_app` `{ app_id, source_type: "git", git_commit_sha? }`. For private repos,
     `sakoocloud_get_github_install_url` gives the user a link to authorize the GitHub app, then
     `sakoocloud_list_github_repos` confirms the repo is visible.
   - Prebuilt image: `sakoocloud_deploy_app` `{ app_id, source_type: "image", image_tag }`. A private
     registry needs a registry secret (see `operate-sakoocloud-app`).
   - Local folder: the agent cannot upload files. Tell the user to run `sakoo deploy` in the
     project directory.
7. Environment variables: `sakoocloud_set_env` `{ app_id, vars: [{ key, value, is_secret?, is_build_time? }] }`.
   Mark secrets `is_secret: true` and anything needed during the build `is_build_time: true`. Ask the
   user for values; never invent them or copy them from `.env` into chat. A change needs a redeploy:
   `sakoocloud_redeploy_app` `{ app_id }`.
8. Database: create one with `manage-sakoocloud-database`, then `sakoocloud_link_db`
   `{ app_id, database_id, env_prefix? }` injects the connection variables. Redeploy afterwards.
9. Follow the deployment: `sakoocloud_get_deployment` `{ app_id, deploy_id }` until it is ready. If it
   fails, switch to `debug-sakoocloud-app` and call `sakoocloud_diagnose`.
10. Report the app's address from `sakoocloud_get_app` and what it costs per month.

## Environments and promotion

- `sakoocloud_list_environments` `{ app_id }`, `sakoocloud_create_environment`
  `{ app_id, environment: "staging" }`.
- `sakoocloud_promote_app` `{ app_id, to, confirm_production? }` moves the built image to another
  environment without rebuilding. Promoting to production needs `confirm_production: true`; ask the
  user first.

## One-click templates (WordPress, n8n, Ghost and others)

1. `sakoocloud_list_templates`, then `sakoocloud_get_template` `{ slug }` for the required `variables`.
2. After the price is approved: `sakoocloud_deploy_template` `{ slug, project_id, app_name, variables? }`.
3. Poll `sakoocloud_get_template_deployment` `{ id }` until it is ready.

## Notes

- Everything in a project shares one private network: apps reach linked databases directly.
- Changing env, links, secrets or config does not take effect until the app redeploys.
- Replicas multiply the CPU and memory bill. Keep one replica unless the user asks for more.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
