# @sakoocloud/ai

**Give your AI coding tool full control of [SakooCloud](https://sakoocloud.ir)** — the
Farsi-first **PaaS + DBaaS** for Iran. Point any MCP-capable AI (Claude Code, Cursor,
Codex, Windsurf, Copilot, Cline, …) at this package and it can create projects, deploy
apps, provision databases and object storage, push to container registries, run serverless
functions, schedule cron jobs, attach persistent disks, manage secrets, env vars, custom
domains, DNS, backups, metrics, alerts, and team members — all on your SakooCloud account,
straight from chat.

It is a thin, safe wrapper over [`@sakoocloud/sdk`](https://www.npmjs.com/package/@sakoocloud/sdk)
and speaks the **Model Context Protocol (MCP)** over **stdio**, so it plugs into every MCP
client the same way.

> **What is this, exactly?** A local program your AI tool launches. Your AI never talks
> to SakooCloud directly — it calls the `sakoocloud_*` tools this package exposes, which call
> the SakooCloud API as you. No plugin store, no browser extension. One `npx` line.

## Quickstart (3 steps)

1. **Log in once** (opens your browser; the MCP server reuses this login):

   ```bash
   npx -y @sakoocloud/cli login
   ```

2. **Add the MCP server** to your AI tool:

   - Claude Code: `claude mcp add sakoocloud -- npx -y @sakoocloud/ai`
   - Codex CLI: `codex mcp add sakoocloud -- npx -y @sakoocloud/ai`, or in `~/.codex/config.toml`:

     ```toml
     [mcp_servers.sakoocloud]
     command = "npx"
     args = ["-y", "@sakoocloud/ai"]
     ```

   - Cursor (`.cursor/mcp.json`), Claude Desktop (`claude_desktop_config.json`) and other clients:

     ```json
     {
       "mcpServers": {
         "sakoocloud": { "command": "npx", "args": ["-y", "@sakoocloud/ai"] }
       }
     }
     ```

3. **Try a prompt:** *"List my SakooCloud projects"*, or *"Deploy the project in this folder to
   SakooCloud"* (the AI calls `sakoocloud_detect_runtime` first, estimates the price and asks you
   before it creates anything). When something fails, ask *"Why did my deploy fail?"* and the AI
   calls `sakoocloud_diagnose`.

**How it works:** the server calls the SakooCloud API through `@sakoocloud/sdk` with your CLI
login. The CLI itself is only used for login and for uploading a local folder with `sakoo deploy`.

## Products

- [استقرار اپلیکیشن (PaaS)](https://sakoocloud.ir/paas) — deploy Node.js, Python, Go, PHP & Docker apps
- [دیتابیس مدیریت‌شده (DBaaS)](https://sakoocloud.ir/databases) — managed PostgreSQL, Redis, MongoDB, MySQL
- [فضای ذخیره‌سازی ابری (Object Storage)](https://sakoocloud.ir/object-storage) — S3-compatible buckets
- [توابع بدون سرور (Serverless)](https://sakoocloud.ir/serverless) — run functions without managing servers
- [همه‌ی محصولات](https://sakoocloud.ir/products)

## Why

You describe what you want — "deploy this Next.js repo and give it a Postgres" — and your
AI does it end to end: creates the project, the app, wires the git repo, provisions the
database, links them, kicks off the build, tails the logs, and hands you the live URL.
**200+ tools** cover the whole platform.

## Prerequisites

- Node.js **>= 18**
- The SakooCloud CLI login (`npx -y @sakoocloud/cli login`, once)

The MCP server reads the **same credentials the CLI login saves** — you don't paste a key anywhere, and there's no env var to keep in sync.

## Authentication

The server resolves your credentials in this order:

1. **CLI login (recommended).** The CLI stores a session (a short-lived access
   token + a refresh token) in your OS config dir. The MCP server reads it, and **refreshes
   it automatically** in the background — a long-running editor session never goes stale,
   and you never restart anything. This is why there's no env var and no "reload your
   shell" dance.
2. **`SAKOOCLOUD_API_KEY` env var (CI / headless).** Set an `sakoo_sk_…` key when there's no
   interactive login — e.g. a cron job or a remote box. It takes precedence over the login
   store when present. Create one with `sakoo keys create "ci"` or from **Settings →
   API Keys** in the dashboard. API keys don't expire (no refresh needed).

> **Why not just an API key in the config?** A full-access key sitting in a shell profile
> or an `.mcp.json` is a long-lived, plaintext, all-powerful credential — anyone who reads
> that file owns your account. The login session is short-lived and auto-rotated, and it
> lives in a `0600` file in your OS config dir, not in a project file you might commit.
> Keys remain the right tool for CI, where there's no human to log in.

### Configuration (optional overrides)

| Variable               | Purpose                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `SAKOOCLOUD_API_KEY`     | An `sakoo_sk_…` key. Use for CI/headless; overrides the login store when set.           |
| `SAKOOCLOUD_TOKEN`       | Alias for `SAKOOCLOUD_API_KEY` (matches the CLI's CI variable).                         |
| `SAKOOCLOUD_API_URL`     | Regional resource plane base URL. Override for self-host / dev.                       |
| `SAKOOCLOUD_ACCOUNT_URL` | Global identity plane (auth, regions, billing reads).                                 |
| `SAKOOCLOUD_REGION`      | A region's `api_url` to pin the resource plane to a specific region.                  |

> **Two planes.** SakooCloud separates a *global account plane* (who you are, regions,
> billing) from *regional resource planes* (where your apps and databases actually run).
> The package handles the split for you; `sakoo region use <slug>` (or `SAKOOCLOUD_REGION`)
> picks the region, and the MCP server follows it.

## Wiring it into an AI tool

First run `npx -y @sakoocloud/cli login` once. Then add the server — **no `--env`, no key in the file**:

### Claude Code

```bash
claude mcp add sakoocloud -- npx -y @sakoocloud/ai
```

Or add it to `.mcp.json` in your project (safe to commit — no secret in it):

```json
{
  "mcpServers": {
    "sakoocloud": {
      "command": "npx",
      "args": ["-y", "@sakoocloud/ai"]
    }
  }
}
```

### Codex CLI

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.sakoocloud]
command = "npx"
args = ["-y", "@sakoocloud/ai"]
```

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "sakoocloud": {
      "command": "npx",
      "args": ["-y", "@sakoocloud/ai"]
    }
  }
}
```

### Windsurf / Cline / Continue / any other MCP client

Launch `npx -y @sakoocloud/ai` as a **stdio** MCP server. It picks up your `sakoo login`
session automatically. The config blocks above are the same shape every client uses — copy
one and change the file it goes in.

### CI / headless

No interactive login available? Set an API key in the server's environment instead:

```json
{
  "mcpServers": {
    "sakoocloud": {
      "command": "npx",
      "args": ["-y", "@sakoocloud/ai"],
      "env": { "SAKOOCLOUD_API_KEY": "sakoo_sk_xxx" }
    }
  }
}
```

## Tools

**279 tools**, all `sakoocloud_`-prefixed, grouped by resource:

### Identity & regions

`whoami`, `list_regions`

### Projects & team

`list_projects`, `create_project`, `get_project`, `update_project`, `delete_project`,
`list_members`, `invite_member`, `remove_member`, `update_member_role`, `list_invites`,
`cancel_invite`, `get_activity`

### Apps

`detect_runtime` (local, works without login: call it before `create_app`), `list_apps`,
`create_app`, `get_app`, `update_app` (also `internal_only`), `delete_app`, `start_app`,
`stop_app`, `restart_app`, `deploy_app`, `redeploy_app`, `get_app_replicas`,
`get_app_diagnosis`, `set_app_allowlist`, `get_runtime_versions`, `get_source_upload_url`,
`get_source_download_url`

### Environments (staging / development / promote)

`list_environments`, `create_environment`, `promote_app`

### Deployments & logs

`diagnose` (first call when anything failed), `list_deployments`, `get_deployment`,
`cancel_deployment`, `rollback_deployment`, `retry_deployment`, `get_build_logs`,
`get_runtime_logs`

`diagnose { app_id, deploy_id? }` gathers app status, the platform diagnosis, the latest (or
given) deployment, the last 80 redacted build lines of a failed deployment and the last 80
runtime lines of a crashing app, plus next steps. A failing sub-call shows as `"unavailable"`.

Use `get_deployment` for status, image, timing, and failure details. Both log tools
require confirmation and return up to `lines` entries (default 100, maximum 1,000).
Build logs default to the latest lines. Pass `cursor: 0` to read from the beginning
and use the returned cursor until `done` is true. Runtime logs tail the current pod.

### Env vars

`get_env`, `set_env`, `delete_env_var`

`get_env` returns app variable names by default. With `include_values: true` and
confirmation, it also returns values the API marks as non-secret.

### App ↔ DB links

`get_app_links`, `link_db`, `unlink_db`

### Domains & TLS

`list_domains`, `add_domain`, `verify_domain`, `remove_domain`, `upload_cert`

### GitHub integration

`get_github_install_url`, `list_github_repos`, `github_disconnect`

### Databases

`list_databases`, `get_database_versions`, `create_database`, `get_database`,
`update_database`, `delete_database`,
`enable_db_public_access`, `disable_db_public_access`, `get_database_logs`,
`get_database_tls`, `set_database_tls` (turning TLS on or requiring it restarts the database
once), `list_database_extensions`, `enable_database_extension`, `disable_database_extension`,
`upgrade_database_image` (PostgreSQL)

### Backups

`list_backups`, `create_backup`, `restore_backup`, `clone_backup`, `set_backup_schedule`,
`delete_backup`

### CDN DNS

Use `list_cdn_domains`, `list_cdn_plans`, `add_cdn_domain`, `verify_cdn_domain`,
`list_cdn_dns_records`, `create_cdn_dns_record`, `update_cdn_dns_record`,
`delete_cdn_dns_record` and `set_cdn_dns_record_proxy`. Records can use `proxied: false`
for DNS-only. Choose a plan with the user after reviewing prices; never create one automatically.
Existing external DNS providers can still be used. See [CDN setup](https://docs.sakoocloud.ir/cdn/setup).

The standalone DNS tools (`list_dns_zones`, `create_dns_zone`, `verify_dns_zone`,
`delete_dns_zone`, `list_dns_records`, `upsert_dns_record`, `delete_dns_record`) remain for
compatibility only; standalone zone creation is inactive.

### One-click templates

`list_templates`, `get_template`, `deploy_template`, `get_template_deployment`

### Metrics & tiers

`get_app_metrics`, `get_database_metrics`, `get_tiers` (unpriced presets)

### Billing (read-only, pay-as-you-go)

Billing is a feature package (`fp-start`, `fp-dev`, `fp-pro`, `fp-business`) plus hourly
CPU / RAM / disk / backup charges from the wallet. Every figure comes from the API. Prices are
net: 10% VAT is added on top of every charge, and there is no free tier.

- **Prices and sizes:** `get_priced_tiers`, `get_public_tiers`, `estimate_price` (also prices
  a resize), `estimate_public_price`
- **Package and wallet:** `get_plans`, `get_plan_status`, `preview_plan_change`,
  `preview_plan_downgrade`, `get_wallet`, `get_wallet_forecast`, `get_wallet_spend`,
  `get_wallet_transactions`, `get_budget`, `get_invoices`
- **Quota and backups:** `get_usage`, `get_account_backup_usage`, `get_backup_usage`,
  `list_account_backups`, `list_backup_schedules`
- **Other:** `get_agent_usage`, `get_my_addons` (history — add-ons are retired)

### Alerts

`list_alert_rules`, `create_alert_rule`, `toggle_alert_rule`, `delete_alert_rule`

### Notifications

`get_notifications`, `get_unread_count`, `mark_notification_read`,
`mark_all_notifications_read`

### Tasks and sprints

`list_tasks`, `get_task`, `create_task`, `update_task`, `delete_task`, `list_sprints`, `create_sprint`,
`update_sprint`, `list_task_criteria`, `add_task_criterion`, `update_task_criterion`, `list_task_comments`,
`add_task_comment`

`list_tasks` leaves descriptions out unless `include_description` is true. An epic holds tasks, a subtask follows its
parent's sprint, and the criteria are a task's definition of done.

### Object storage (S3 buckets)

`list_all_buckets`, `list_buckets`, `create_bucket`, `get_bucket`, `update_bucket`,
`delete_bucket`,
`list_bucket_objects`, `get_bucket_object_download_url`, `delete_bucket_object`,
`create_bucket_folder`, `get_bucket_cors`, `put_bucket_cors`, `delete_bucket_cors`,
`get_bucket_versioning`, `put_bucket_versioning`, `get_bucket_lifecycle`,
`put_bucket_lifecycle`, `delete_bucket_lifecycle`, `get_bucket_policy`, `set_bucket_policy`,
`delete_bucket_policy`, `list_bucket_keys`, `delete_bucket_key`, `list_storage_regions`,
`get_storage_pricing`

Every bucket is paid, billed hourly on its reserved size (10 to 1024 GB); there is no free
bucket. Access keys are created and rotated by the user in the dashboard or CLI; the tools
only list (id, name, permissions) and delete them.

### Container registry

`list_all_registries`, `list_registries`, `create_registry`, `get_registry`,
`update_registry`, `list_registry_repositories`, `delete_registry`, `get_registry_pricing`

Registry storage is paid by reserved GB; there is no free allowance.

### Serverless functions

`list_functions`, `create_function`, `get_function`, `update_function`, `delete_function`,
`get_function_source`, `redeploy_function`, `get_function_metrics`,
`list_function_triggers`, `create_function_trigger`, `delete_function_trigger`

### Cron jobs

`list_crons`, `create_cron`, `get_cron`, `update_cron`, `delete_cron`, `run_cron`,
`get_cron_runs`, `get_cron_run_logs`

### Persistent disks

`list_disks`, `create_disk`, `get_disk`, `update_disk`, `attach_disk`, `detach_disk`,
`delete_disk`

### Disk backups

`list_disk_backups`, `create_disk_backup`, `get_disk_backup_download_url`,
`presign_disk_backup_restore`, `restore_disk_backup`, `delete_disk_backup`

### Secret manager

`list_project_secrets`, `create_secret`, `update_secret`, `delete_secret`,
`list_app_secrets`, `assign_secret_to_app`, `unassign_secret_from_app`

### Project-wide env vars

`get_project_env`, `set_project_env`, `delete_project_env_var`

### API keys

`list_api_keys`, `revoke_api_key`

### CDN

`list_cdn_plans`, `list_cdn_domains`, `get_cdn_domain`, `add_cdn_domain`, `verify_cdn_domain`,
`delete_cdn_domain`, `purge_cdn_cache`, `get_cdn_metrics`, `list_cdn_dns_records`, `create_cdn_dns_record`,
`update_cdn_dns_record`, `delete_cdn_dns_record`, `set_cdn_dns_record_proxy`, `get_cdn_ssl`, `update_cdn_ssl`,
`list_cdn_ssl_orders`, `retry_cdn_ssl_order`, `get_cdn_caching`, `update_cdn_caching`,
`get_cdn_firewall_settings`, `list_cdn_firewall_rules`, `get_cdn_waf_settings`, `list_cdn_waf_rules`,
`get_cdn_ddos_settings`, `get_cdn_rate_limit_settings`, `get_cdn_traffic_report`, `get_cdn_status_report`,
`get_cdn_error_logs`, `run_cdn_troubleshoot`, `get_cdn_troubleshoot`

### Support, migrations, log drains, AI gateway

`list_ticket_departments`, `list_ticket_categories`, `list_tickets`, `get_ticket`, `create_ticket`,
`reply_ticket`, `close_ticket` (tickets need a `sakoo login` session, not an API key);
`list_migrations`, `get_migration`, `list_data_migrations`, `get_data_migration`;
`list_log_drains`, `update_log_drain`, `delete_log_drain`, `test_log_drain`;
`list_ai_models`, `list_ai_keys`, `delete_ai_key`, `get_ai_usage_summary`

### Platform status, events and history

`get_platform_status`, `list_project_attention`, `get_project_activity_summary`, `get_project_pool_usage`,
`list_app_events`, `get_app_log_history`, `get_deployment_vulnerabilities`, `retry_domain_ssl`,
`check_app_name`, `list_database_events`, `retry_database`, `list_database_linked_apps`,
`get_database_params`, `update_database_params`, `get_database_log_history`, `list_kafka_topics`,
`list_meili_indexes`, `list_bucket_domains`, `add_bucket_domain`, `verify_bucket_domain`,
`delete_bucket_domain`, `list_registry_tags`, `list_registry_artifacts`, `test_function_request`,
`get_function_build_logs`, `get_billing_profile`, `get_invoice`, `list_agent_plans`, `get_current_agent_plan`

Never exposed as tools: anything that returns a secret (AI key create/rotate, log-drain secrets, bucket key
credentials, database companion password, origin certificate keys) and anything that moves money (paying
invoices, buying plans, changing a CDN plan).

## Prompts

The server also offers MCP prompts (slash commands in clients that show them):
`debug_failure` (`app_id`, `deploy_id?`), `deploy_project` (`path`) and
`migrate_to_sakoocloud` (`path`, `from?`).

## Agent skills and plugins

Step-by-step guides ship as agent skills next to the MCP server:

- **Claude Code:** `claude plugin marketplace add sakoocloud/sakoocloud-ai`, then
  `claude plugin install sakoocloud@sakoocloud`
- **Codex:** reads the same skills from this repository's `skills/` folder
- **Any agent (`skills` CLI):** `npx skills add sakoocloud/sakoocloud-ai`

## Troubleshooting

- **"Not logged in to SakooCloud":** run `npx -y @sakoocloud/cli login` in a terminal, then restart
  the MCP server (restart your AI tool). In CI set `SAKOOCLOUD_API_KEY`. The server starts without
  a login so the AI can tell you this; `sakoocloud_detect_runtime` works either way.
- **Wrong region (you see no apps):** run `npx -y @sakoocloud/cli region use <slug>`, then restart
  the MCP server.
- **Server does not start:** use Node.js 18 or newer (`node --version`).

## Bundled skill

This package ships an **SakooCloud skill** (`skills/sakoocloud/SKILL.md`) that teaches your AI
how to actually use these tools well — the project→app→database model, the deploy flow,
how to poll build logs, how to link a database, and which calls are destructive. MCP
clients that support skills load it automatically; others can read it for the same
guidance.

## Scope & safety

Designed so a well-meaning-but-fallible AI can drive real infrastructure without
foot-guns:

- **Billing is read-only.** Prices, estimates, quota, package state, wallet runway,
  budget and backup costs are exposed. Package switches, wallet **top-ups** and budget
  changes are intentionally **not** — money moves are a human decision in the dashboard.
  Tools that disclose balances ask for confirmation first; public price lists do not.
- **Sign-in is not exposed.** No login, register, password change, or device-code flow —
  your `sakoo login` session (or an API key) already establishes identity. GitHub
  **repo access** (for deploys) is exposed; GitHub/Google **sign-in** is not.
- **API-key metadata and revocation are exposed.** `list_api_keys` and `revoke_api_key`
  require an `admin`-scoped key or a full login session. Creating a key returns a plaintext
  credential, so it is intentionally unavailable through MCP; use the Console or CLI.
- **Mutating and unreviewed calls require confirmation.** The server asks through MCP form
  elicitation before executing them. If the client does not support form elicitation, the
  call fails closed without invoking the SakooCloud API. Tool descriptions also flag
  DESTRUCTIVE operations
  (`delete_project`, `delete_app`, `delete_database`, `delete_bucket`, `delete_registry`,
  `delete_function`, `delete_disk`, `delete_backup`, `delete_dns_zone`, `delete_dns_record`,
  `restore_backup`, `restore_disk_backup`, `disable_db_public_access`, `revoke_api_key`,
  `cancel_deployment`, `delete_bucket_key`, `delete_bucket_policy`,
  `disable_database_extension`, …).
  Low-risk reviewed reads run without this extra prompt; client approval settings may add
  another confirmation layer.
- **Tarball / interactive ops need the CLI.** `deploy_app` supports `git` and `image`
  fully; `source_type: "upload"` deploys a tarball your AI can't stream — run
  `sakoo deploy` for local-folder deploys. Likewise an **interactive shell / one-off
  exec** into a running container is a streaming WebSocket, not a request/response tool —
  use `sakoo shell` / `sakoo run`.
- **Credentials stay out of MCP.** Retrieving or rotating database, bucket, and registry
  credentials and creating API keys are intentionally unavailable; use the Console or CLI.
  Environment secret values never return; rotate them by replacing values with `set_env`
  (write-only).

## Remote server

For operators. `src/remote/` is an HTTP server with a part of these tools, for clients that cannot run a local process. It
is not in the npm package.

- `POST /mcp` only (Streamable HTTP, JSON answers, no sessions). `GET /healthz` is for probes.
- **Sign-in, for people.** A client that sends no token gets a 401 that points to
  `/.well-known/oauth-protected-resource/mcp`. From there it opens the SakooCloud sign-in, where the customer chooses the
  projects and the access. The server has the account service exchange the client's token (`sakoo_mcp_at_…`) for a
  credential of at most 10 minutes, keeps that in memory only, and never sends the token to the API.
- **A key, for CI.** `Authorization: Bearer sakoo_sk_mu_…` with a machine user's key. Account keys and login tokens are
  refused.
- Both need the `remote-mcp` feature flag on the account.
- The tools are in `src/remote/allow-list.ts`, each with the permission it needs. A caller sees only the tools its access
  allows. Nothing deletes or restores data, shows secrets, or reads local files. Apps are deployed from public container
  images; a Git repository is connected in the console.
- Start it with `npm run build && npm run start:remote`, or build the `Dockerfile`. Put TLS in front of it.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8080` | Port to listen on |
| `SAKOOCLOUD_API_URL` | `https://api.sakoocloud.ir` | The only API it calls; https, except for localhost or a cluster service name |
| `SAKOOCLOUD_ACCOUNT_INTERNAL_URL` | none | The account service that exchanges tokens; same rule for the address. Set it together with the next one, or neither: then only machine keys work |
| `MCP_TO_ACCOUNT_INTERNAL_API_KEY` | none | The key for that exchange. Sent nowhere else |
| `MCP_RESOURCE_URL` | `https://mcp.sakoocloud.ir/mcp` | The public address of this server, ending in `/mcp`; tokens are issued for it |
| `MCP_AUTHORIZATION_SERVER` | `https://account.sakoocloud.ir` | Where clients sign their users in |
| `MCP_ALLOWED_ORIGINS` | none | Comma-separated browser origins; a request without an `Origin` is accepted |
| `MCP_TRUSTED_PROXY_HOPS` | `0` | Proxies in front that append to `X-Forwarded-For`. With `0` behind a proxy, all clients share one address limit |
| `MCP_ADDRESS_REQUESTS_PER_MINUTE` | `1200` | Limit per client address, before the token is read. Customers of a hosted assistant share its addresses, so the next limit is the real one |
| `MCP_KEY_REQUESTS_PER_MINUTE` | `120` | Limit per connection or key |
| `MCP_KEY_CONCURRENT_REQUESTS` | `8` | Requests one connection or key may have running |
| `MCP_REQUEST_TIMEOUT_MS` | `30000` | Limit for one whole request |
| `MCP_UPSTREAM_TIMEOUT_MS` | `10000` | Limit for one API call, and for one exchange |
| `MCP_MAX_UPSTREAM_BYTES` | `10485760` | Largest API answer it reads |

A bad value stops the start. Limits and the key check are kept in memory: each replica counts on its own, so two replicas
allow up to twice the numbers above, and turning the feature flag off takes up to 60 seconds to be seen. A revoked key stops
at once, because the API checks it on every call. An ended connection is found the same way: the server forgets its
credential and answers 401, so the client signs in again. On SIGTERM the server finishes running requests for up to 8 seconds.

Each request writes one JSON line: time, method, tool, status (499 = the client left first), duration, and 8 characters of
a hash that names the connection or key. Tokens, keys, arguments, results and addresses are never logged.

## Development

```bash
npm install        # pulls @sakoocloud/sdk from the registry
npm run type-check # tsc --noEmit
npm run build      # tsc → dist/
npm test           # build + security regression tests
npm start          # runs dist/index.js (uses your CLI login)
```

The tool surface tracks `@sakoocloud/sdk`. When the SDK gains a capability, add a matching
`ToolDefinition` in `src/tools.ts` and list it in the `tools` array — one wrapper per SDK
method.

## License

Proprietary. See [LICENSE](./LICENSE).
