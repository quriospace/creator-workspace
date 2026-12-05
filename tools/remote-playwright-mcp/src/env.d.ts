declare namespace Cloudflare {
  interface Env {
    REMOTE_BROWSER_ACCESS_TEAM_DOMAIN?: string;
    REMOTE_BROWSER_ACCESS_POLICY_AUD?: string;
    REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL?: string;
    REMOTE_BROWSER_AUTH_MODE?: string;
    REMOTE_BROWSER_ENABLED?: string;
    REMOTE_BROWSER_BEARER_TOKEN?: string;
    BROWSER_SESSION_DO: DurableObjectNamespace;
    BROWSER_SESSION_DIRECTORY: DurableObjectNamespace;
  }
}
