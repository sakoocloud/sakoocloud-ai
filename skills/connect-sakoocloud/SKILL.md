---
name: connect-sakoocloud
description: >
  Set up SakooCloud for an AI tool. Use when the user says "connect to SakooCloud", "install the
  SakooCloud MCP server", "sakoo login", "sakoocloud tools are missing", "Not authenticated",
  "which region am I on", or when any sakoocloud_* tool is unavailable. Covers installing the
  CLI, logging in, adding the MCP server to Claude Code, Cursor, Claude Desktop and Codex,
  choosing a region, and verifying with sakoocloud_whoami.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Connect to SakooCloud

Wire the `@sakoocloud/ai` MCP server into the user's AI tool so the `sakoocloud_*` tools work.
Authentication is a one-time browser login. No API key goes into any config file.

## Before you start

If the Claude Code or Codex plugin for SakooCloud is installed, the MCP server is already
registered and only the login step below is needed. Otherwise follow the steps for the user's
client. Every other SakooCloud skill sends the user here when the tools are missing.

## Workflow

1. Check whether the tools exist: call `sakoocloud_whoami`. If it returns the account, stop here.
   If the tool does not exist, the MCP server is not added (step 3). If it errors with
   "Not authenticated", the user has not logged in (step 2).
2. Install the CLI and log in once. The MCP server reads and refreshes the credentials that
   `sakoo login` saves, so nothing goes stale:

   ```bash
   npm i -g @sakoocloud/cli
   sakoo login
   ```

   Ask the user to run these themselves in their terminal; the login opens a browser.
3. Add the MCP server for the client in use.

   Claude Code:

   ```bash
   claude mcp add sakoocloud -- npx -y @sakoocloud/ai
   ```

   Cursor (`~/.cursor/mcp.json` or the project's `.cursor/mcp.json`) and Claude Desktop
   (`claude_desktop_config.json`):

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

   Codex (`~/.codex/config.toml`):

   ```toml
   [mcp_servers.sakoocloud]
   command = "npx"
   args = ["-y", "@sakoocloud/ai"]
   ```

   Restart the client after editing the file so it picks up the new server.
4. Pick a region if the account has more than one. `sakoocloud_list_regions` shows the regions
   the user can deploy to. The region is a CLI setting: tell the user to run
   `sakoo region use <slug>` and restart the MCP server (restart the client). Login itself
   is region-agnostic.
5. Verify: call `sakoocloud_whoami` and show the user the account it returns. Then call
   `sakoocloud_list_projects` to confirm the regional API answers.

## Troubleshooting

- `Not authenticated`: the user has not run `sakoo login`, or the session was revoked. Run it again.
- Tools missing after adding the server: the client was not restarted, or `npx` is not on its
  PATH (Node 18 or newer is required). Check with `npx -y @sakoocloud/ai --help` in a terminal.
- Wrong region or empty project list: check `sakoo region use` and confirm which region the user means.
- CI or headless machines only: the server accepts `SAKOOCLOUD_API_KEY` in its process
  environment, set from the CI secret store. Never write that key into a committed config,
  a prompt or a log.

## What the tools cannot do

Credentials never travel through the MCP server. Creating API keys, bucket keys and reading
database, bucket or registry credentials is done by the user in the dashboard or with the CLI.
Purchases, top-ups, package switches and budget changes are also dashboard-only. When a task
needs one of these, say so and tell the user where to do it.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
