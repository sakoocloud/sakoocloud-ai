export const NOT_LOGGED_IN_MESSAGE =
  "Not logged in to SakooCloud. Ask the user to run `npx -y @sakoocloud/cli login` in a terminal, then restart this MCP server.\n" +
  "ابتدا در ترمینال npx -y @sakoocloud/cli login را اجرا کنید و سرور MCP را دوباره راه‌اندازی کنید.";

export const SERVER_INSTRUCTIONS = `SakooCloud is an Iranian PaaS/DBaaS: apps, databases, storage, domains, DNS. Tools are prefixed sakoocloud_.

Auth: the server uses the CLI login (run \`npx -y @sakoocloud/cli login\` once) or SAKOOCLOUD_API_KEY for CI. If a tool says not logged in, tell the user to run that command and restart the MCP server.

Start: sakoocloud_whoami, then sakoocloud_list_projects. To deploy, start with sakoocloud_detect_runtime {path} and use its runtime. If anything failed, call sakoocloud_diagnose first.

Rules:
- Take ids from list/get tools; never guess them.
- Call sakoocloud_estimate_price before creating or resizing anything.
- Ask the user before deploys, deletes, resizes, public-access changes and TLS changes.
- Never ask for or print secrets.
- Prices come only from tools and are net; VAT is added on top. Purchases and top-ups are done by the user in the dashboard.

Skills: richer step-by-step guides ship as agent skills (Claude Code: \`claude plugin marketplace add sakoocloud/sakoocloud-ai\` then \`claude plugin install sakoocloud@sakoocloud\`; any agent: \`npx skills add sakoocloud/sakoocloud-ai\`).`;
