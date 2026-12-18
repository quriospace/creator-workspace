import { createCapabilityRuntimeFromManifest } from "@creator-workspace/runtime";
import * as ideaTags from "@creator-workspace/capability-idea-tags";
import applicationManifest from "../package.json" with { type: "json" };
import ideaTagsPackageManifest from "@creator-workspace/capability-idea-tags/package.json" with { type: "json" };

const capabilities = await createCapabilityRuntimeFromManifest(applicationManifest, {
  "@creator-workspace/capability-idea-tags": {
    create: ideaTags.createCapability,
    metadata: ideaTagsPackageManifest.creatorWorkspaceCapability,
    version: ideaTagsPackageManifest.version,
    rootExport: ideaTagsPackageManifest.exports["."]
  }
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      let sourceCommit = null;
      if (env.ASSETS?.fetch) {
        const info = await env.ASSETS.fetch(new Request(new URL("/build-info.json", request.url)));
        if (info.ok) { try { sourceCommit = (await info.json()).sourceCommit || null; } catch {} }
      }
      return Response.json(
        { application: "idea-garden", status: "ok", sourceCommit, capabilities: capabilities.capabilities.map(item => item.id) },
        { headers: { "cache-control": "no-store" } }
      );
    }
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
