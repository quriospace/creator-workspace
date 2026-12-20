const REQUIRED_MCP_SCOPE = "mcp:access";

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char] ?? char);
}

export function withRequiredMcpScope(authRequest) {
  const requestedScopes = Array.isArray(authRequest.scope) ? authRequest.scope : [];
  return {
    ...authRequest,
    scope: [...new Set([...requestedScopes, REQUIRED_MCP_SCOPE])]
  };
}

export function renderConsentScopes(scopes) {
  const visibleScopes = [...new Set([...(Array.isArray(scopes) ? scopes : []), REQUIRED_MCP_SCOPE])];
  return visibleScopes.map(scope => {
    const escaped = escapeHtml(scope);
    if (scope === REQUIRED_MCP_SCOPE) {
      return '<label><input type="checkbox" form="mcp-oauth-authorization" checked disabled> ' + escaped + ' (required)</label>' +
        '<input type="hidden" form="mcp-oauth-authorization" name="scope" value="' + escaped + '">';
    }
    return '<label><input type="checkbox" form="mcp-oauth-authorization" name="scope" value="' + escaped + '" checked> ' + escaped + '</label>';
  }).join("<br>");
}

export function toSameOriginFormAction(actionUrl) {
  const action = new URL(actionUrl);
  return action.pathname + action.search;
}
