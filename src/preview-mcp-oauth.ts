import { AuthorizationError, CimdFetchError, OAuthProvider, type AuthRequest } from "@cloudflare/workers-oauth-provider";
import { handleMcpRequest } from "./preview-worker-router.mjs";
import { renderConsentScopes, withRequiredMcpScope } from "./preview-mcp-oauth-scopes.mjs";

const AUTHORIZE_PATH = "/_oauth/authorize";
const TOKEN_PATH = "/_oauth/token";
const REGISTER_PATH = "/_oauth/register";
const SCOPES = ["mcp:access", "offline_access"];
const TURNSTILE_ACTION = "mcp_oauth_authorize";
const encoder = new TextEncoder();

type PreviewOAuthEnv = {
  OAUTH_KV: KVNamespace;
  MCP_OAUTH_PASSPHRASE?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  [key: string]: unknown;
};
type McpHandler = { fetch(request: Request, env: any, ctx: any): Response | Promise<Response> };
type WorkerHandler = { fetch(request: Request, env: any, ctx: any): Response | Promise<Response> };
type Logger = { log(...args: unknown[]): void; error(...args: unknown[]): void };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}
function htmlResponse(html: string, baseHeaders?: HeadersInit, status = 200) {
  const headers = new Headers(baseHeaders);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("content-security-policy", "default-src 'none'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  headers.set("x-content-type-options", "nosniff");
  return new Response(html, { status, headers });
}
function errorResponse(message: string, status: number) {
  return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}
function authorizationPage(details: {
  clientName: string;
  clientDomain?: string;
  redirectHost: string;
  redirectIsLoopback: boolean;
  scope: string[];
}, handle: string, siteKey: string, actionUrl: string, headers?: HeadersInit) {
  const scopes = renderConsentScopes(details.scope);
  const domain = details.clientDomain
    ? '<p>Published by <strong>' + escapeHtml(details.clientDomain) + "</strong>.</p>"
    : "<p>This client's identity is not verified by a published domain.</p>";
  const loopback = details.redirectIsLoopback
    ? "<p><strong>This sends access to an app running on your computer.</strong> Continue only if you initiated this connection.</p>"
    : "";
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorize browser access</title><style>body{font:16px system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;margin:0;background:#f7f7f8;color:#202124}.panel{box-sizing:border-box;width:min(34rem,calc(100% - 2rem));padding:2rem;background:white;border:1px solid #ddd;border-radius:1rem}label{display:block;margin:.6rem 0}input[type=password]{box-sizing:border-box;width:100%;padding:.7rem;margin:.4rem 0 1rem}button{padding:.7rem 1rem;margin:.5rem .5rem 0 0}small{color:#555}</style></head><body><main class="panel"><h1>Authorize Creator Workspace MCP</h1><p><strong>' + escapeHtml(details.clientName) + '</strong> is requesting access.</p>' + domain + '<p>Authorization will be returned to <strong>' + escapeHtml(details.redirectHost) + "</strong>.</p>" + loopback + "<h2>Permissions</h2>" + scopes + '<form id="mcp-oauth-authorization" method="post" action="' + escapeHtml(actionUrl) + '"><input type="hidden" name="handle" value="' + escapeHtml(handle) + '"><h2>Shared passphrase</h2><label for="passphrase">Enter the private workspace passphrase</label><input id="passphrase" name="passphrase" type="password" autocomplete="current-password" required><div class="cf-turnstile" data-sitekey="' + escapeHtml(siteKey) + '" data-action="' + TURNSTILE_ACTION + '"></div><p><small>The passphrase is sent only to this Worker over HTTPS and is never included in OAuth tokens.</small></p><button name="decision" value="approve">Authorize</button><button name="decision" value="deny" formnovalidate>Cancel</button></form></main><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></body></html>';
  return htmlResponse(html, headers);
}
async function constantTimePassphraseMatch(candidate: string, expected: string) {
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  const a = new Uint8Array(left), b = new Uint8Array(right);
  let difference = candidate.length ^ expected.length;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
async function verifyTurnstile(token: string, request: Request, secret: string) {
  if (!token || token.length > 2048) return false;
  const params = new URLSearchParams({ secret, response: token });
  const remoteIp = request.headers.get("cf-connecting-ip");
  if (remoteIp) params.set("remoteip", remoteIp);
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return false;
    const result = await response.json() as { success?: boolean; action?: string; hostname?: string };
    return result.success === true && result.action === TURNSTILE_ACTION && result.hostname === new URL(request.url).hostname;
  } catch {
    return false;
  }
}
async function authorize(request: Request, env: PreviewOAuthEnv) {
  const url = new URL(request.url);
  const oauth = env.OAUTH_PROVIDER as {
    parseAuthRequest(request: Request): Promise<AuthRequest>;
    describeConsent(request: AuthRequest): Promise<{ clientName: string; clientDomain?: string; redirectHost: string; redirectIsLoopback: boolean; scope: string[] }>;
    beginConsent(request: AuthRequest): Promise<{ handle: string; headers: Headers }>;
    approveConsent(request: Request, handle: string, options?: { scope?: string[] }): Promise<{ request: AuthRequest; headers: Headers }>;
    denyConsent(request: Request, handle: string): Promise<{ headers: Headers }>;
    completeAuthorization(options: { request: AuthRequest; userId: string; metadata: Record<string, unknown>; scope: string[]; props: Record<string, unknown> }): Promise<{ redirectTo: string }>;
  };
  const passphrase = typeof env.MCP_OAUTH_PASSPHRASE === "string" ? env.MCP_OAUTH_PASSPHRASE : "";
  const siteKey = typeof env.TURNSTILE_SITE_KEY === "string" ? env.TURNSTILE_SITE_KEY : "";
  const siteSecret = typeof env.TURNSTILE_SECRET_KEY === "string" ? env.TURNSTILE_SECRET_KEY : "";
  if (!env.OAUTH_KV || passphrase.length < 32 || !siteKey || !siteSecret) {
    return errorResponse("MCP OAuth is not configured. Contact the workspace administrator.", 503);
  }

  try {
    if (request.method === "GET") {
      const oauthRequest = withRequiredMcpScope(await oauth.parseAuthRequest(request));
      const details = await oauth.describeConsent(oauthRequest);
      const transaction = await oauth.beginConsent(oauthRequest);
      return authorizationPage(details, transaction.handle, siteKey, request.url, transaction.headers);
    }
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, POST" } });
    if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site") {
      return errorResponse("Cross-origin authorization requests are not allowed.", 403);
    }
    const form = await request.formData();
    const handle = String(form.get("handle") ?? "");
    if (!handle) return errorResponse("Authorization form expired. Restart the MCP connection.", 400);
    if (form.get("decision") === "deny") {
      const denied = await oauth.denyConsent(request, handle);
      const headers = new Headers(denied.headers);
      headers.set("location", denied.redirectTo);
      return new Response(null, { status: 302, headers });
    }
    if (form.get("decision") !== "approve") return errorResponse("Choose authorize or cancel.", 400);
    const captcha = String(form.get("cf-turnstile-response") ?? "");
    if (!await verifyTurnstile(captcha, request, siteSecret)) {
      return errorResponse("Turnstile verification failed or expired. Restart the MCP connection and try again.", 403);
    }
    const submittedPassphrase = String(form.get("passphrase") ?? "");
    if (submittedPassphrase.length > 256 || !await constantTimePassphraseMatch(submittedPassphrase, passphrase)) {
      return errorResponse("The passphrase was not accepted. Restart the MCP connection to try again.", 403);
    }
    const selectedScopes = form.getAll("scope").map(value => String(value));
    if (!selectedScopes.includes("mcp:access")) return errorResponse("The mcp:access permission is required to use this service.", 400);
    const approved = await oauth.approveConsent(request, handle, { scope: selectedScopes });
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: "shared-mcp-passphrase",
      metadata: { authorizationMethod: "shared-passphrase" },
      scope: approved.request.scope,
      props: { principal: "shared-mcp-passphrase" }
    });
    const headers = new Headers(approved.headers);
    headers.set("location", redirectTo);
    headers.set("cache-control", "no-store");
    return new Response(null, { status: 302, headers });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      if (error.redirectTo) return Response.redirect(error.redirectTo, 302);
      return errorResponse(error.description, 400);
    }
    if (error instanceof CimdFetchError) return errorResponse("The requesting MCP client metadata could not be verified.", 400);
    throw error;
  }
}

export function createPreviewMcpOAuthProvider(
  origin: string,
  dependencies: {
    worker: WorkerHandler;
    mcpHandler: McpHandler;
    mcpSseHandler: McpHandler;
    logger?: Logger;
  }
) {
  const { worker, mcpHandler, mcpSseHandler, logger = console } = dependencies;
  return new OAuthProvider<PreviewOAuthEnv>({
    apiRoute: ["/mcp", "/sse"],
    apiHandler: {
      async fetch(request, env, ctx) {
        const pathname = new URL(request.url).pathname;
        const isMcp = pathname === "/mcp" || pathname.startsWith("/mcp/");
        const allowed = isMcp ? ["GET", "POST", "DELETE", "OPTIONS"] : ["GET", "POST", "OPTIONS"];
        if (!allowed.includes(request.method)) return new Response("Method Not Allowed", { status: 405, headers: { allow: allowed.join(", ") } });
        const scopes = (ctx as ExecutionContext & { auth?: { scope?: string[] } }).auth?.scope ?? [];
        if (!scopes.includes("mcp:access")) {
          const metadata = new URL("/.well-known/oauth-protected-resource", request.url).href;
          return new Response(null, { status: 403, headers: {
            "cache-control": "no-store",
            "www-authenticate": `Bearer error="insufficient_scope", scope="mcp:access", resource_metadata="${metadata}"`,
          } });
        }
        const handler = isMcp ? mcpHandler : mcpSseHandler;
        return handleMcpRequest(() => handler.fetch(request, env, ctx), request, logger);
      }
    },
    defaultHandler: {
      async fetch(request, env, ctx) {
        if (new URL(request.url).pathname === AUTHORIZE_PATH) return authorize(request, env);
        return worker.fetch(request, env, ctx);
      }
    },
    authorizeEndpoint: AUTHORIZE_PATH,
    tokenEndpoint: TOKEN_PATH,
    clientRegistrationEndpoint: REGISTER_PATH,
    scopesSupported: SCOPES,
    requiredScopes: ["mcp:access"],
    clientIdMetadataDocumentEnabled: true,
    resourceMetadata: {
      resource: new URL("/", origin).href,
      authorization_servers: [origin],
      resource_name: "Creator Workspace Browser MCP"
    }
  });
}
