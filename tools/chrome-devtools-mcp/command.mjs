export function buildChromeDevToolsCommand(environment = process.env) {
  const accountId = environment.CLOUDFLARE_ACCOUNT_ID?.trim();
  const providerSessionId = environment.BROWSER_PROVIDER_SESSION_ID?.trim();
  const apiToken = environment.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !/^[a-f0-9]{32}$/i.test(accountId)) throw new Error("CLOUDFLARE_ACCOUNT_ID must be the 32-character Cloudflare account ID.");
  if (!providerSessionId) throw new Error("BROWSER_PROVIDER_SESSION_ID must be the providerSessionId returned by the Kit Browser Session API.");
  if (!apiToken) throw new Error("CLOUDFLARE_API_TOKEN is required to authenticate the direct CDP connection.");
  const wsEndpoint = "wss://api.cloudflare.com/client/v4/accounts/" + accountId +
    "/browser-run/devtools/browser/" + encodeURIComponent(providerSessionId);
  const wsHeaders = JSON.stringify({ Authorization: "Bearer " + apiToken });
  return { command: process.platform === "win32" ? "npx.cmd" : "npx",
    args: ["-y", "chrome-devtools-mcp@latest", "--wsEndpoint", wsEndpoint, "--wsHeaders", wsHeaders] };
}
