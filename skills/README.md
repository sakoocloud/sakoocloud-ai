# SakooCloud agent skills

Ten task-focused [Agent Skills](https://agentskills.io) for working with SakooCloud through the
`@sakoocloud/ai` MCP server. Each skill is a folder with one `SKILL.md`.

| Skill | Use it to |
| --- | --- |
| `connect-sakoocloud` | Install the CLI, log in, add the MCP server to your client, pick a region, verify |
| `deploy-to-sakoocloud` | Turn a project into an app: detect the runtime, price, create, deploy, env, database, environments |
| `debug-sakoocloud-app` | Find why a deploy or app failed, starting from `sakoocloud_diagnose`, and fix it |
| `operate-sakoocloud-app` | Status, logs, metrics, alerts, restart, scaling, public address, IP allowlist, cron, secrets, team |
| `manage-sakoocloud-database` | Create and run databases: links, TLS, public access, extensions, backups, restore, clone |
| `manage-sakoocloud-storage` | Buckets, container registry, persistent disks and disk backups |
| `configure-sakoocloud-domain` | Custom domains, certificates, managed DNS and common DNS mistakes |
| `optimize-sakoocloud-cost` | Estimate prices, read package, wallet and spend, right-size from metrics (read-only) |
| `build-sakoocloud-functions` | Serverless functions, triggers, source and metrics |
| `migrate-to-sakoocloud` | Move a project from another platform: inventory, map, plan, execute, DNS cut-over last |

## Install

Claude Code (installs the skills and the MCP server together):

```bash
claude plugin marketplace add sakoocloud/sakoocloud-ai
claude plugin install sakoocloud@sakoocloud
```

Codex:

```bash
codex plugin marketplace add sakoocloud/sakoocloud-ai
```

then add the `sakoocloud` plugin from that marketplace.

Other agents (Cursor, Copilot, Gemini CLI and more):

```bash
npx skills add sakoocloud/sakoocloud-ai
```

Skills installed this way do not add the MCP server. Add it yourself; the `connect-sakoocloud`
skill shows the exact snippet for each client.

## MCP server and login

The Claude Code and Codex plugins register the MCP server (`npx -y @sakoocloud/ai`) for you. Claude
reads it from the `mcpServers` block in `.claude-plugin/plugin.json`. Codex reads the same block from
the root `.mcp.json`, which Claude ignores because the plugin manifest already declares it.

There is no API key to configure. Log in once and the server uses the saved session:

```bash
npm i -g @sakoocloud/cli
sakoo login
```
