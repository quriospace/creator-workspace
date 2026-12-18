import { createCapabilityRuntimeFromManifest, createTurnstileGate } from "@creator-workspace/runtime";
import { createIdentitySessionHandler } from "@creator-workspace/capability-identity";
import * as ideaTags from "@creator-workspace/capability-idea-tags";
import * as turnstile from "@creator-workspace/capability-turnstile";
import { createSiteverifyHostService } from "@creator-workspace/provider-cloudflare-turnstile";
import applicationManifest from "../package.json" with { type: "json" };
import ideaTagsPackageManifest from "@creator-workspace/capability-idea-tags/package.json" with { type: "json" };
import turnstilePackageManifest from "@creator-workspace/capability-turnstile/package.json" with { type: "json" };

const packages = {
  "@creator-workspace/capability-idea-tags": {
    create: ideaTags.createCapability,
    metadata: ideaTagsPackageManifest.creatorWorkspaceCapability,
    version: ideaTagsPackageManifest.version,
    rootExport: ideaTagsPackageManifest.exports["."]
  },
  "@creator-workspace/capability-turnstile": {
    create: turnstile.createCapability,
    metadata: turnstilePackageManifest.creatorWorkspaceCapability,
    version: turnstilePackageManifest.version,
    rootExport: turnstilePackageManifest.exports["."]
  }
};

async function createCapabilities(env, fetcher) {
  return createCapabilityRuntimeFromManifest(applicationManifest, packages, {
    services: {
      "turnstile.siteverify": createSiteverifyHostService({ secret: env.TURNSTILE_SECRET_KEY, fetcher })
    }
  });
}

export function createWorker({ fetcher = fetch, capabilitiesFactory = createCapabilities } = {}) {
  let capabilitiesPromise;
  const handleIdentitySession = createIdentitySessionHandler({ fetcher });

  function getCapabilities(env) {
    if (!capabilitiesPromise) {
      const initialization = capabilitiesFactory(env, fetcher);
      capabilitiesPromise = initialization;
      initialization.catch(() => {
        if (capabilitiesPromise === initialization) capabilitiesPromise = undefined;
      });
    }
    return capabilitiesPromise;
  }

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const capabilities = await getCapabilities(env);

      if (url.pathname === "/health" && request.method === "GET") {
        const sourceCommit = typeof env.SOURCE_COMMIT === "string" && env.SOURCE_COMMIT
          ? env.SOURCE_COMMIT
          : null;
        return Response.json(
          { application: "idea-garden", status: "ok", sourceCommit, capabilities: capabilities.capabilities.map(item => item.id) },
          { headers: { "cache-control": "no-store" } }
        );
      }

      const turnstileConfig = applicationManifest.creatorWorkspace.capabilities.turnstile.config || {};
      const gate = createTurnstileGate({
        applicationId: applicationManifest.creatorWorkspace.id,
        enabled: turnstileConfig.enabled !== false,
        siteKey: env.TURNSTILE_SITE_KEY,
        siteverifyConfigured: Boolean(env.TURNSTILE_SECRET_KEY),
        sessionSecret: env.TURNSTILE_SESSION_SECRET,
        verify: input => capabilities.invoke("turnstile.verify", input)
      });
      const securityResponse = await gate(request);
      if (securityResponse) {
        if (url.pathname === "/api/identity/session") {
          const headers = new Headers(securityResponse.headers);
          headers.set("x-cw-identity-gate", "blocked");
          return new Response(securityResponse.body, {
            status: securityResponse.status,
            statusText: securityResponse.statusText,
            headers
          });
        }
        return securityResponse;
      }

      if (url.pathname === "/api/identity/session") return handleIdentitySession(request, env);

      if (url.pathname === "/api/ideas/tags" && request.method === "POST") {
        try {
          const input = await request.json();
          const tags = await capabilities.invoke("ideas.suggestTags", input);
          return Response.json({ tags }, { headers: { "cache-control": "no-store" } });
        } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : "Unable to suggest tags." }, { status: 400 });
        }
      }

      return env.ASSETS.fetch(request);
    }
  };
}

export default createWorker();
