import { Refusal } from "./refusal.js";
import type { SignInSettings } from "./settings.js";

const WELL_KNOWN = "/.well-known/oauth-protected-resource";

export const METADATA_PATHS: ReadonlySet<string> = new Set([WELL_KNOWN, `${WELL_KNOWN}/mcp`]);

/** RFC 9728: tells a client where its user signs in. */
export const resourceMetadata = ({ resourceUrl, authorizationServer }: SignInSettings): string =>
  JSON.stringify({
    resource: resourceUrl,
    authorization_servers: [authorizationServer],
    scopes_supported: ["mcp"],
    bearer_methods_supported: ["header"],
    resource_name: "SakooCloud",
  });

/** A 401 that starts the sign-in. A server without sign-in never points to it: the token could not be used here. */
export function unauthorized(message: string, signIn: SignInSettings | null, tokenWasSent: boolean): Refusal {
  const parameters = [
    ...(signIn ? [`resource_metadata="${new URL(signIn.resourceUrl).origin}${WELL_KNOWN}/mcp"`] : []),
    ...(signIn && tokenWasSent ? ['error="invalid_token"'] : []),
  ];
  return new Refusal(401, message, { "WWW-Authenticate": ["Bearer", parameters.join(", ")].filter(Boolean).join(" ") });
}
