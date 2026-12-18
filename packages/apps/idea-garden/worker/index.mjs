import { createCapabilityRuntimeFromManifest, createTurnstileGate } from "@creator-workspace/runtime";
import { createIdentitySessionHandler } from "@creator-workspace/capability-identity";
import * as ideaTags from "@creator-workspace/capability-idea-tags";
import * as turnstile from "@creator-workspace/capability-turnstile";
import * as data from "@creator-workspace/capability-data";
import { createSiteverifyHostService } from "@creator-workspace/provider-cloudflare-turnstile";
import { createSupabaseDataService } from "@creator-workspace/provider-supabase-data";
import applicationManifest from "../package.json" with { type: "json" };
import ideaTagsPackageManifest from "@creator-workspace/capability-idea-tags/package.json" with { type: "json" };
import turnstilePackageManifest from "@creator-workspace/capability-turnstile/package.json" with { type: "json" };
import dataPackageManifest from "@creator-workspace/capability-data/package.json" with { type: "json" };

const packages = {
  "@creator-workspace/capability-idea-tags": { create: ideaTags.createCapability, metadata: ideaTagsPackageManifest.creatorWorkspaceCapability, version: ideaTagsPackageManifest.version, rootExport: ideaTagsPackageManifest.exports["."] },
  "@creator-workspace/capability-turnstile": { create: turnstile.createCapability, metadata: turnstilePackageManifest.creatorWorkspaceCapability, version: turnstilePackageManifest.version, rootExport: turnstilePackageManifest.exports["."] },
  "@creator-workspace/capability-data": { create: data.createCapability, metadata: dataPackageManifest.creatorWorkspaceCapability, version: dataPackageManifest.version, rootExport: dataPackageManifest.exports["."] }
};

async function createCapabilities(env, fetcher) {
  const schema = applicationManifest.creatorWorkspace.data.schema;
  let dataStore;
  const lazyDataStore = async input => {
    if (!dataStore) dataStore = createSupabaseDataService({
      url: env.SUPABASE_URL,
      serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
      schema,
      fetcher
    });
    return dataStore(input);
  };
  return createCapabilityRuntimeFromManifest(applicationManifest, packages, {
    services: {
      "turnstile.siteverify": createSiteverifyHostService({ secret: env.TURNSTILE_SECRET_KEY, fetcher }),
      "data.store": lazyDataStore
    }
  });
}

export function createWorker({ fetcher = fetch, capabilitiesFactory = createCapabilities } = {}) {
  let capabilitiesPromise;
  const handleIdentitySession = createIdentitySessionHandler();
  function getCapabilities(env) {
    if (!capabilitiesPromise) {
      const initialization = capabilitiesFactory(env, fetcher);
      capabilitiesPromise = initialization;
      initialization.catch(() => { if (capabilitiesPromise === initialization) capabilitiesPromise = undefined; });
    }
    return capabilitiesPromise;
  }
  async function requireUser(request, env) {
    const sessionRequest = new Request(request.url, { method: "GET", headers: { cookie: request.headers.get("cookie") || "" } });
    const response = await handleIdentitySession(sessionRequest, env);
    if (!response.ok) return { response };
    const session = await response.json();
    if (!session?.user || typeof session.user.id !== "string") {
      return { response: Response.json({ error: "Continue as guest or sign in to save garden data." }, { status: 401, headers: { "cache-control": "no-store" } }) };
    }
    return { userId: session.user.id };
  }
  async function readJson(request) {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new Error("Expected application/json.");
    const text = await request.text();
    if (text.length > 12_000) throw new Error("Request body is too large.");
    return JSON.parse(text);
  }
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const capabilities = await getCapabilities(env);
      if (url.pathname === "/health" && request.method === "GET") {
        const sourceCommit = typeof env.SOURCE_COMMIT === "string" && env.SOURCE_COMMIT ? env.SOURCE_COMMIT : null;
        return Response.json({ application: "idea-garden", status: "ok", sourceCommit, capabilities: capabilities.capabilities.map(item => item.id) }, { headers: { "cache-control": "no-store" } });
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
      if (securityResponse) return securityResponse;
      if (url.pathname === "/api/identity/session") return handleIdentitySession(request, env);
      if (url.pathname === "/api/ideas/tags" && request.method === "POST") {
        try {
          const input = await readJson(request);
          const tags = await capabilities.invoke("ideas.suggestTags", input);
          return Response.json({ tags }, { headers: { "cache-control": "no-store" } });
        } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : "Unable to suggest tags." }, { status: 400 });
        }
      }
      if (url.pathname.startsWith("/api/garden")) {
        const auth = await requireUser(request, env);
        if (auth.response) return auth.response;
        const userId = auth.userId;
        const invoke = (operation, input) => capabilities.invoke("data." + operation, { ...input, userId });
        try {
          if (url.pathname === "/api/garden" && request.method === "GET") {
            const [collections, ideas, tags, links] = await Promise.all([
              invoke("select", { table: "collections", orderBy: "created_at" }),
              invoke("select", { table: "ideas", orderBy: "created_at" }),
              invoke("select", { table: "tags", orderBy: "name", ascending: true }),
              invoke("select", { table: "idea_tags", orderBy: "created_at" })
            ]);
            return Response.json({ collections, ideas, tags, links }, { headers: { "cache-control": "no-store" } });
          }
          if (url.pathname === "/api/garden/collections" && request.method === "POST") {
            const input = await readJson(request);
            const name = typeof input.name === "string" ? input.name.trim() : "";
            if (!name || name.length > 80) return Response.json({ error: "Collection name must be between 1 and 80 characters." }, { status: 400 });
            const rows = await invoke("insert", { table: "collections", values: { name } });
            return Response.json({ collection: rows[0] }, { status: 201, headers: { "cache-control": "no-store" } });
          }
          if (url.pathname === "/api/garden/ideas" && request.method === "POST") {
            const input = await readJson(request);
            const title = typeof input.title === "string" ? input.title.trim() : "";
            const note = typeof input.note === "string" ? input.note.trim() : "";
            const collectionId = typeof input.collectionId === "string" ? input.collectionId : "";
            const tagNames = [...new Set((Array.isArray(input.tags) ? input.tags : []).filter(tag => typeof tag === "string").map(tag => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 8);
            if (!title || title.length > 120 || note.length > 2000 || !collectionId || tagNames.some(tag => tag.length > 32)) return Response.json({ error: "Enter a valid idea, note and collection." }, { status: 400 });
            const created = await invoke("insert", { table: "ideas", values: { title, note, collection_id: collectionId } });
            const idea = created[0];
            if (!idea) throw new Error("Idea was not saved.");
            try {
              const tags = [];
              for (const name of tagNames) {
                const rows = await invoke("insert", { table: "tags", values: { name }, onConflict: "user_id,name" });
                if (rows[0]) tags.push(rows[0]);
                else {
                  const existing = await invoke("select", { table: "tags", filters: { name }, limit: 1 });
                  if (existing[0]) tags.push(existing[0]);
                }
              }
              if (tags.length) await invoke("insert", { table: "idea_tags", values: tags.map(tag => ({ idea_id: idea.id, tag_id: tag.id })) });
              return Response.json({ idea, tags }, { status: 201, headers: { "cache-control": "no-store" } });
            } catch (error) {
              await invoke("delete", { table: "ideas", id: idea.id }).catch(() => {});
              throw error;
            }
          }
          if (url.pathname.startsWith("/api/garden/ideas/") && request.method === "PATCH") {
            const id = decodeURIComponent(url.pathname.slice("/api/garden/ideas/".length));
            const input = await readJson(request);
            const values = {};
            if (typeof input.title === "string") {
              const title = input.title.trim();
              if (!title || title.length > 120) return Response.json({ error: "Idea title must be between 1 and 120 characters." }, { status: 400 });
              values.title = title;
            }
            if (typeof input.note === "string") {
              const note = input.note.trim();
              if (note.length > 2000) return Response.json({ error: "Idea note must be 2,000 characters or fewer." }, { status: 400 });
              values.note = note;
            }
            if (!Object.keys(values).length) return Response.json({ error: "Provide a title or note to update." }, { status: 400 });
            const rows = await invoke("update", { table: "ideas", id, values });
            return rows.length ? Response.json({ idea: rows[0] }, { headers: { "cache-control": "no-store" } }) : Response.json({ error: "Idea not found." }, { status: 404 });
          }
          if (url.pathname.startsWith("/api/garden/ideas/") && request.method === "DELETE") {
            const id = decodeURIComponent(url.pathname.slice("/api/garden/ideas/".length));
            const rows = await invoke("delete", { table: "ideas", id });
            return rows.length ? new Response(null, { status: 204 }) : Response.json({ error: "Idea not found." }, { status: 404 });
          }
          return Response.json({ error: "Not found." }, { status: 404 });
        } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : "Garden data request failed." }, { status: 400, headers: { "cache-control": "no-store" } });
        }
      }
      return env.ASSETS.fetch(request);
    }
  };
}
export default createWorker();
