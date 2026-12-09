import { createApiHandler } from "../platform/runtime/router.js";
import { handleBrowserSessionApiRequest } from "../platform/browser/api.js";
export { BrowserSessionDO, BrowserSessionDirectoryDO } from "../platform/browser/session.js";
import { buildType, capabilityModules, projectCatalog, projectModules } from "./generated/runtime-registry.js";
import type { RuntimeEnvironment } from "../platform/runtime/contracts.js";
import type { BrowserSessionEnvironment } from "../platform/browser/contracts.js";
const api = createApiHandler({ capabilityModules, projectModules }, buildType, projectCatalog);
export default {
  async fetch(request: Request, env: RuntimeEnvironment, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/v1/browser-sessions" || url.pathname.startsWith("/api/v1/browser-sessions/")) {
      return handleBrowserSessionApiRequest(request, env as BrowserSessionEnvironment);
    }
    if (url.pathname.startsWith("/api/")) return api(request, env, ctx);
    return env.ASSETS.fetch(request);
  }
};
