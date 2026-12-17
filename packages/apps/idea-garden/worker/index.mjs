import { createCapabilityRuntime } from "@creator-workspace/runtime";
import { createCapability as createIdeaTags } from "@creator-workspace/capability-idea-tags";
import applicationManifest from "../package.json" with { type: "json" };
import ideaTagsPackageManifest from "@creator-workspace/capability-idea-tags/package.json" with { type: "json" };

const capabilityPackages = new Map([
  [ideaTagsPackageManifest.name, ideaTagsPackageManifest.creatorWorkspaceCapability]
]);
const expectedCapabilities = Object.entries(applicationManifest.creatorWorkspace.capabilities).map(([id, declaration]) => {
  const metadata = capabilityPackages.get(declaration.package);
  if (!metadata) throw new Error("Capability package metadata is not loaded for declared capability: " + id);
  if (metadata.id !== id) throw new Error("Capability package " + declaration.package + " declares id " + metadata.id + ", expected " + id + ".");
  return { id, provides: metadata.provides };
});

const capabilities = await createCapabilityRuntime([
  {
    id: "idea-tags",
    create: createIdeaTags,
    config: applicationManifest.creatorWorkspace.capabilities["idea-tags"]?.config
  }
], { expectedCapabilities });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json(
        { application: "idea-garden", status: "ok", capabilities: capabilities.capabilities.map(item => item.id) },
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
