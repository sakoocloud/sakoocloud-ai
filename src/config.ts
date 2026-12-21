import Conf from "conf";
import { SakooCloudClient } from "@sakoocloud/sdk";

/**
 * Credential resolution — the same store the CLI writes, so `sakoo login` once is all it
 * takes. No env-var dance, no restart-with-env, no plaintext key in your shell profile.
 *
 * Priority:
 *   1. SAKOOCLOUD_API_KEY / SAKOOCLOUD_TOKEN env  → an `sakoo_sk_…` key (CI/headless). Never expires.
 *   2. The CLI login store (`sakoo login`)  → a JWT + refresh token. Auto-refreshed and
 *      persisted back to the store, so a long-lived server never goes stale mid-session.
 *   3. Neither → no client: the server still starts and every API tool tells the user to log in.
 *
 * The store is the exact `conf` project the CLI uses (projectName "sakoocloud"), so its path is
 * resolved per-OS by conf/env-paths (macOS ~/Library/Preferences, Linux ~/.config,
 * Windows %APPDATA%) — identical on every machine, no hardcoded paths.
 */

interface CliConfigSchema {
  token: string;
  refreshToken: string;
  apiUrl: string;
  accountUrl: string;
  region: string;
}

// Must match sakoocloud-cli/src/lib/config.ts (projectName + these keys) so we read the same file.
const store = new Conf<CliConfigSchema>({
  projectName: "sakoocloud",
  // The CLI keeps this file private; without a mode every token refresh here would reopen it to other users.
  configFileMode: 0o600,
  defaults: {
    token: "",
    refreshToken: "",
    apiUrl: "https://api.sakoocloud.ir",
    accountUrl: "https://account.sakoocloud.ir",
    region: "",
  },
});

// The CLI stores bare origins (no /v1); the SDK expects the /v1 base. Normalize.
const withV1 = (url: string): string => `${url.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1`;

/** Returns null when nobody is logged in, so the server can still start and explain it to the AI. */
export function createClient(): SakooCloudClient | null {
  // Bases: explicit env override, else whatever region the CLI is pointed at.
  const apiUrl = withV1(process.env.SAKOOCLOUD_API_URL ?? store.get("apiUrl"));
  const accountUrl = withV1(process.env.SAKOOCLOUD_ACCOUNT_URL ?? store.get("accountUrl"));

  // env wins — an explicit API key is the deliberate CI/headless override.
  const envKey = process.env.SAKOOCLOUD_API_KEY ?? process.env.SAKOOCLOUD_TOKEN;
  if (envKey) {
    // API-key path: no refresh token, no interceptor — the SDK sets the header once.
    return new SakooCloudClient({ apiUrl, accountUrl, token: envKey });
  }

  const token = store.get("token");
  if (!token) return null;

  const refreshToken = store.get("refreshToken");
  return new SakooCloudClient({
    apiUrl,
    accountUrl,
    token,
    refreshToken: refreshToken || undefined,
    // Persist rotated tokens back to the shared store so CLI and MCP stay in lockstep.
    onTokenRefresh: ({ access_token, refresh_token }) => {
      store.set("token", access_token);
      store.set("refreshToken", refresh_token);
    },
  });
}
