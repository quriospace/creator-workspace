const DOMAIN_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function parseAllowedDomains(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("BROWSER_MCP_ALLOWED_DOMAINS must contain at least one exact test domain.");
  }
  const domains = [...new Set(value.split(",").map(item => item.trim().toLowerCase()).filter(Boolean))];
  if (!domains.length) throw new Error("BROWSER_MCP_ALLOWED_DOMAINS must contain at least one exact test domain.");
  for (const domain of domains) {
    if (!DOMAIN_PATTERN.test(domain)) {
      throw new Error("Invalid Browser MCP test domain: " + domain + ". Use comma-separated exact hostnames without scheme, port, path, wildcard or IP address.");
    }
  }
  return domains;
}
