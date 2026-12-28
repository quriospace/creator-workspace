import { createCapabilityRuntimeFromManifest, createTurnstileGate } from "@creator-workspace/runtime";
import { createIdentitySessionHandler } from "@creator-workspace/capability-identity";
import * as ideaTags from "@creator-workspace/capability-idea-tags";
import * as turnstile from "@creator-workspace/capability-turnstile";
import * as data from "@creator-workspace/capability-data";
import * as ai from "@creator-workspace/capability-ai";
import * as cloudflareTurnstileProvider from "@creator-workspace/provider-cloudflare-turnstile";
import cloudflareTurnstileProviderManifest from "@creator-workspace/provider-cloudflare-turnstile/package.json" with { type: "json" };
import * as cloudflareAIProvider from "@creator-workspace/provider-cloudflare-ai";
import cloudflareAIProviderManifest from "@creator-workspace/provider-cloudflare-ai/package.json" with { type: "json" };
import * as supabaseDataProvider from "@creator-workspace/provider-supabase-data";
import supabaseDataProviderManifest from "@creator-workspace/provider-supabase-data/package.json" with { type: "json" };
import applicationManifest from "../package.json" with { type: "json" };
import ideaTagsPackageManifest from "@creator-workspace/capability-idea-tags/package.json" with { type: "json" };
import turnstilePackageManifest from "@creator-workspace/capability-turnstile/package.json" with { type: "json" };
import dataPackageManifest from "@creator-workspace/capability-data/package.json" with { type: "json" };
import aiPackageManifest from "@creator-workspace/capability-ai/package.json" with { type: "json" };
import { COLLECTION_SUMMARY_PROMPT, IDEA_EXPLORATION_PROMPT, IDEA_IMPROVEMENT_PROMPT, IDEA_TOPIC_DISCOVERY_PROMPT, IDEA_GARDEN_SEED_PROMPT, COLLECTION_IDEA_GENERATION_PROMPT } from "./ai-prompts.mjs";

function responseSetCookies(headers) {
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const cookie = headers.get("set-cookie");
  return cookie ? [cookie] : [];
}

function finalizeResponse(response, setCookies = []) {
  if (!setCookies.length) return response;
  const existingCookies = responseSetCookies(response.headers);
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const cookie of [...existingCookies, ...setCookies]) headers.append("set-cookie", cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function parseAIJson(text) {
  const normalized = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(normalized); }
  catch {
    const start = normalized.indexOf("{");
    const end = normalized.lastIndexOf("}");
    if (start < 0 || end <= start) throw new SyntaxError("AI did not return a JSON object.");
    return JSON.parse(normalized.slice(start, end + 1));
  }
}
function parseTopicSuggestions(text) {
  if (typeof text !== "string") throw new Error("AI returned no topic suggestions.");
  const seen = new Set();
  const topics = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^(?:(?:[-*•])|(?:\d+[.)]))\s*/, "");
    if (!line) continue;
    const match = line.match(/^(.{3,70}?)\s*(?:—|–|::|\|)\s*(.{20,120})$/);
    if (!match) continue;
    const title = match[1].trim().replace(/\s+/g, " ");
    const description = match[2].trim().replace(/\s+/g, " ");
    const key = title.toLocaleLowerCase();
    if (title.length < 3 || title.length > 70 || description.length < 20 || description.length > 120 || seen.has(key)) continue;
    seen.add(key);
    topics.push({ title, description });
    if (topics.length === 6) break;
  }
  if (topics.length !== 6) throw new Error("AI did not return six usable topic suggestions.");
  return topics;
}
async function generateAI(capabilities, request) {
  try {
    return await capabilities.invoke("ai.generate", request);
  } catch (error) {
    if (error?.retryable !== true) throw error;
    await new Promise(resolve => setTimeout(resolve, 200));
    return capabilities.invoke("ai.generate", request);
  }
}
async function generateValidatedAI(capabilities, request, validate, repairInstruction, route) {
  let lastError;
  let lastResult;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const attemptRequest = attempt === 1 ? request : {
      ...request,
      messages: [
        ...request.messages,
        ...(lastResult?.text ? [{ role: "assistant", content: lastResult.text }] : []),
        { role: "user", content: repairInstruction }
      ]
    };
    const result = await generateAI(capabilities, attemptRequest);
    try {
      return { value: validate(parseAIJson(result.text)), result };
    } catch (error) {
      lastError = error;
      lastResult = result;
      console.warn("Idea Garden structured AI response rejected", {
        route, attempt,
        reason: error instanceof SyntaxError ? "invalid_json" : error.reason || "invalid_shape",
        finishReason: result.finishReason || "unknown",
        outputLength: typeof result.text === "string" ? result.text.length : 0
      });
    }
  }
  const error = new Error("AI returned an unusable structured response.");
  error.finishReason = lastResult?.finishReason;
  error.reason = lastError instanceof SyntaxError ? "invalid_json" : lastError?.reason || "invalid_shape";
  throw error;
}
function validateGardenSeed(value) {
  const collectionName = typeof value?.collectionName === "string" ? value.collectionName.trim() : "";
  if (collectionName.length < 3 || collectionName.length > 80 || !Array.isArray(value?.ideas) || value.ideas.length !== 5) throw new Error("AI returned an invalid starter garden.");
  const seen = new Set();
  const ideas = value.ideas.map(idea => {
    const title = typeof idea?.title === "string" ? idea.title.trim() : "";
    const note = typeof idea?.note === "string" ? idea.note.trim() : "";
    const key = title.toLocaleLowerCase();
    if (title.length < 3 || title.length > 120 || note.length < 20 || note.length > 500 || seen.has(key)) throw new Error("AI returned an invalid starter garden.");
    seen.add(key);
    return { title, note };
  });
  return { collectionName, ideas };
}

function validateGeneratedIdeas(value) {
  if (!Array.isArray(value?.ideas) || value.ideas.length !== 5) throw new Error("AI returned an invalid idea set.");
  const seen = new Set();
  return value.ideas.map(idea => {
    const title = typeof idea?.title === "string" ? idea.title.trim() : "";
    const note = typeof idea?.note === "string" ? idea.note.trim() : "";
    const key = title.toLocaleLowerCase();
    if (title.length < 3 || title.length > 120 || note.length < 20 || note.length > 500 || seen.has(key)) throw new Error("AI returned an invalid idea set.");
    seen.add(key);
    return { title, note };
  });
}

const packages = {
  "@creator-workspace/capability-idea-tags": { module: ideaTags, manifest: ideaTagsPackageManifest },
  "@creator-workspace/capability-turnstile": { module: turnstile, manifest: turnstilePackageManifest },
  "@creator-workspace/capability-data": { module: data, manifest: dataPackageManifest },
  "@creator-workspace/capability-ai": { module: ai, manifest: aiPackageManifest }
};

const providers = {
  "@creator-workspace/provider-cloudflare-turnstile": { module: cloudflareTurnstileProvider, manifest: cloudflareTurnstileProviderManifest },
  "@creator-workspace/provider-cloudflare-ai": { module: cloudflareAIProvider, manifest: cloudflareAIProviderManifest },
  "@creator-workspace/provider-supabase-data": { module: supabaseDataProvider, manifest: supabaseDataProviderManifest }
};

async function createCapabilities(env, fetcher) {
  return createCapabilityRuntimeFromManifest(applicationManifest, packages, { providers, env, fetcher });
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
  async function getIdentitySession(request, env, sessionContext) {
    const sessionRequest = new Request(request.url, { method: "GET", headers: { cookie: request.headers.get("cookie") || "" } });
    const response = await handleIdentitySession(sessionRequest, env);
    const rotatedCookies = responseSetCookies(response.headers);
    if (rotatedCookies.length && sessionContext) sessionContext.setCookies.push(...rotatedCookies);
    if (!response.ok) return { response };
    let session;
    try { session = await response.json(); }
    catch { return { response: Response.json({ error: "Unable to verify the shared identity session." }, { status: 503, headers: { "cache-control": "no-store" } }) }; }
    return { session };
  }
  async function requireUser(request, env, sessionContext) {
    const auth = await getIdentitySession(request, env, sessionContext);
    if (auth.response) return { response: auth.response };
    if (!auth.session?.user || typeof auth.session.user.id !== "string") {
      return { response: Response.json({ error: "Continue as guest or sign in to save garden data." }, { status: 401, headers: { "cache-control": "no-store" } }) };
    }
    return { userId: auth.session.user.id };
  }
  async function requirePermanentUser(request, env, sessionContext) {
    const auth = await getIdentitySession(request, env, sessionContext);
    if (auth.response) return { response: auth.response };
    const user = auth.session?.user;
    if (!user || typeof user.id !== "string") {
      return { response: Response.json({ error: "Sign in with a registered account to use AI tools." }, { status: 401, headers: { "cache-control": "no-store" } }) };
    }
    if (user.isAnonymous !== false) {
      return { response: Response.json({ error: "AI tools are available to registered accounts only. Upgrade your guest account or sign in." }, { status: 403, headers: { "cache-control": "no-store" } }) };
    }
    return { userId: user.id };
  }
  async function readJson(request) {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      const error = new TypeError("Expected application/json."); error.status = 400; throw error;
    }
    const text = await request.text();
    if (text.length > 12_000) { const error = new TypeError("Request body is too large."); error.status = 413; throw error; }
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      const error = new TypeError("Expected a JSON object."); error.status = 400; throw error;
    }
    return value;
  }
  function gardenErrorStatus(error) {
    if (Number.isInteger(error?.status)) return error.status;
    const message = String(error?.message || "");
    if (/23505|duplicate key/i.test(message)) return 409;
    if (/23503|foreign key/i.test(message)) return 400;
    if (/Database (?:read|insert|update|delete) failed/.test(message)) return 503;
    if (error instanceof SyntaxError || error instanceof TypeError) return 400;
    return 500;
  }
  async function handleRequest(request, env, sessionContext) {
      const url = new URL(request.url);
    const capabilities = await getCapabilities(env);
    if (url.pathname === "/health" && request.method === "GET") {
      const sourceCommit = typeof env.SOURCE_COMMIT === "string" && env.SOURCE_COMMIT ? env.SOURCE_COMMIT : null;
      return Response.json({ application: "idea-garden", status: "ok", sourceCommit, capabilities: capabilities.capabilities.map(item => item.id) }, { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/api/identity/session") return handleIdentitySession(request, env);
    const turnstileConfig = applicationManifest.creatorWorkspaceApp.capabilities.turnstile.config || {};
    const gate = createTurnstileGate({
      applicationId: applicationManifest.creatorWorkspaceApp.id,
      enabled: turnstileConfig.enabled !== false,
      siteKey: env.TURNSTILE_SITE_KEY,
      siteverifyConfigured: Boolean(env.TURNSTILE_SECRET_KEY),
      sessionSecret: env.TURNSTILE_SESSION_SECRET,
      verify: input => capabilities.invoke("turnstile.verify", input)
    });
    const securityResponse = await gate(request);
    if (securityResponse) return securityResponse;
    if (url.pathname === "/api/ai/status" && request.method !== "GET") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
    if (url.pathname === "/api/ai/status" && request.method === "GET") {
      const auth = await requirePermanentUser(request, env, sessionContext);
      if (auth.response) return auth.response;
      try {
        const status = await capabilities.invoke("ai.status");
        return Response.json(status, { headers: { "cache-control": "no-store" } });
      } catch {
        return Response.json({ error: "AI availability could not be checked." }, { status: 503, headers: { "cache-control": "no-store" } });
      }
    }
    if (url.pathname.startsWith("/api/ai/")) {
      if (request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { "cache-control": "no-store" } });
      const auth = await requirePermanentUser(request, env, sessionContext);
      if (auth.response) return auth.response;
      try {
        const status = await capabilities.invoke("ai.status");
        if (!status.available) return Response.json({ error: "AI tools are not enabled in this environment." }, { status: 503, headers: { "cache-control": "no-store" } });
        if (url.pathname === "/api/ai/topics") {
          const request = {
            messages: [
              { role: "system", content: IDEA_TOPIC_DISCOVERY_PROMPT },
              { role: "user", content: "Suggest six different topics for a personal idea garden. Return six lines in the exact format: Topic title — one-sentence description. No JSON, numbering, bullets, headings or extra text." }
            ],
            options: { temperature: 0.65, maxOutputTokens: 512 }
          };
          try {
            const result = await generateAI(capabilities, request);
            const topics = parseTopicSuggestions(result.text);
            return Response.json({ topics }, { headers: { "cache-control": "no-store" } });
          } catch {
            return Response.json({ error: "AI could not create a usable topic list. Please try again." }, { status: 502, headers: { "cache-control": "no-store" } });
          }
        }
        if (url.pathname === "/api/ai/topics/build") {
          const input = await readJson(request);
          const title = typeof input.topic?.title === "string" ? input.topic.title.trim() : "";
          const description = typeof input.topic?.description === "string" ? input.topic.description.trim() : "";
          if (title.length < 3 || title.length > 70 || description.length < 20 || description.length > 180) {
            return Response.json({ error: "Choose a valid suggested topic before building a garden." }, { status: 400, headers: { "cache-control": "no-store" } });
          }
          const generationRequest = {
            messages: [
              { role: "system", content: IDEA_GARDEN_SEED_PROMPT },
              { role: "user", content: JSON.stringify({ selectedTopic: { title, description } }) }
            ],
            options: { temperature: 0.75, maxOutputTokens: 768 }
          };
          let seed;
          try {
            ({ value: seed } = await generateValidatedAI(capabilities, generationRequest, validateGardenSeed,
              "Return exactly five distinct ideas and a 3-80 character collection name as compact valid JSON. Keep each note 20-500 characters. No markdown or commentary.", url.pathname));
          } catch { return Response.json({ error: "AI could not create a usable starter garden. Please choose another topic or try again." }, { status: 502, headers: { "cache-control": "no-store" } }); }
          let collection;
          const createdIdeas = [];
          try {
            const collections = await capabilities.invoke("data.insert", { table: "collections", values: { name: seed.collectionName }, userId: auth.userId });
            collection = collections[0];
            if (!collection?.id) throw new Error("The starter collection could not be saved.");
            for (const idea of seed.ideas) {
              const rows = await capabilities.invoke("data.insert", {
                table: "ideas", values: { title: idea.title, note: idea.note, collection_id: collection.id }, userId: auth.userId
              });
              if (!rows[0]?.id) throw new Error("A starter idea could not be saved.");
              createdIdeas.push(rows[0]);
            }
          } catch {
            await Promise.all(createdIdeas.map(idea => capabilities.invoke("data.delete", { table: "ideas", id: idea.id, userId: auth.userId }).catch(() => {})));
            if (collection?.id) await capabilities.invoke("data.delete", { table: "collections", id: collection.id, userId: auth.userId }).catch(() => {});
            return Response.json({ error: "The starter garden could not be saved completely. Cleanup was attempted; refresh the garden and check before retrying." }, { status: 503, headers: { "cache-control": "no-store" } });
          }
          return Response.json({ topic: { title, description }, collection, ideas: createdIdeas }, { status: 201, headers: { "cache-control": "no-store" } });
        }
        const collectionIdeasMatch = url.pathname.match(/^\/api\/ai\/collections\/([^/]+)\/ideas$/);
        if (collectionIdeasMatch) {
          const collectionId = decodeURIComponent(collectionIdeasMatch[1]);
          const collections = await capabilities.invoke("data.select", { table: "collections", filters: { id: collectionId }, limit: 1, userId: auth.userId });
          const collection = collections[0];
          if (!collection) return Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
          const request = {
            messages: [
              { role: "system", content: COLLECTION_IDEA_GENERATION_PROMPT },
              { role: "user", content: JSON.stringify({ collection: collection.name }) }
            ],
            options: { temperature: 0.72, maxOutputTokens: 768 }
          };
          let ideas;
          try {
            ({ value: ideas } = await generateValidatedAI(capabilities, request, validateGeneratedIdeas,
              "Return exactly five distinct ideas as compact valid JSON. Each title must be 3-120 characters and each note 20-500 characters. No markdown or commentary.", url.pathname));
          } catch { return Response.json({ error: "AI could not create a usable set of ideas. Please try again." }, { status: 502, headers: { "cache-control": "no-store" } }); }
          const createdIdeas = [];
          try {
            for (const idea of ideas) {
              const rows = await capabilities.invoke("data.insert", {
                table: "ideas", values: { title: idea.title, note: idea.note, collection_id: collectionId }, userId: auth.userId
              });
              if (!rows[0]?.id) throw new Error("A generated idea could not be saved.");
              createdIdeas.push(rows[0]);
            }
          } catch {
            await Promise.all(createdIdeas.map(idea => capabilities.invoke("data.delete", { table: "ideas", id: idea.id, userId: auth.userId }).catch(() => {})));
            return Response.json({ error: "The generated ideas could not all be saved. Cleanup was attempted; refresh the collection before retrying." }, { status: 503, headers: { "cache-control": "no-store" } });
          }
          return Response.json({ ideas: createdIdeas }, { status: 201, headers: { "cache-control": "no-store" } });
        }
        const ideaMatch = url.pathname.match(/^\/api\/ai\/ideas\/([^/]+)\/(improve|explore)$/);
        if (ideaMatch) {
          const ideaId = decodeURIComponent(ideaMatch[1]);
          const action = ideaMatch[2];
          const rows = await capabilities.invoke("data.select", { table: "ideas", filters: { id: ideaId }, limit: 1, userId: auth.userId });
          const idea = rows[0];
          if (!idea) return Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
          const system = action === "improve" ? IDEA_IMPROVEMENT_PROMPT : IDEA_EXPLORATION_PROMPT;
          const result = await generateAI(capabilities, {
            messages: [
              { role: "system", content: system },
              { role: "user", content: JSON.stringify({ title: idea.title, note: idea.note || "" }) }
            ],
            options: { temperature: 0.35, maxOutputTokens: action === "improve" ? 320 : 512 }
          });
          if (action === "improve" && result.text.length > 2000) {
            return Response.json({ error: "The improved description is too long to apply. Please try again." }, { status: 502, headers: { "cache-control": "no-store" } });
          }
          return Response.json({ text: result.text }, { headers: { "cache-control": "no-store" } });
        }
        const collectionMatch = url.pathname.match(/^\/api\/ai\/collections\/([^/]+)\/summary$/);
        if (collectionMatch) {
          const collectionId = decodeURIComponent(collectionMatch[1]);
          const collections = await capabilities.invoke("data.select", { table: "collections", filters: { id: collectionId }, limit: 1, userId: auth.userId });
          const collection = collections[0];
          if (!collection) return Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
          const ideas = await capabilities.invoke("data.select", {
            table: "ideas", filters: { collection_id: collectionId }, orderBy: "created_at",
            ascending: false, limit: 20, userId: auth.userId
          });
          if (!ideas.length) return Response.json({ error: "Add at least one idea to this collection before summarizing it." }, { status: 400, headers: { "cache-control": "no-store" } });
          const result = await generateAI(capabilities, {
            messages: [
              { role: "system", content: COLLECTION_SUMMARY_PROMPT },
              { role: "user", content: JSON.stringify({
                collection: collection.name,
                includedIdeas: ideas.map(idea => ({ title: idea.title, note: (idea.note || "").slice(0, 300) })),
                note: ideas.length === 20 ? "The 20 most recently created ideas are included; this may not be the entire collection." : ""
              }) }
            ],
            options: { temperature: 0.25, maxOutputTokens: 640 }
          });
          return Response.json({ text: result.text, includedIdeas: ideas.length }, { headers: { "cache-control": "no-store" } });
        }
        return Response.json({ error: "AI action not found." }, { status: 404, headers: { "cache-control": "no-store" } });
      } catch (error) {
        const invalid = error?.category === "invalid_request";
        const providerResponse = error?.category === "provider_error";
        console.warn("Idea Garden AI request failed", {
          route: url.pathname,
          category: typeof error?.category === "string" ? error.category : "unknown",
          retryable: error?.retryable === true
        });
        return Response.json(
          { error: invalid ? "The AI request is invalid." : providerResponse ? "The AI provider returned an unusable response. Please try again." : "AI is temporarily unavailable. Please try again." },
          { status: invalid ? 400 : providerResponse ? 502 : 503, headers: { "cache-control": "no-store" } }
        );
      }
    }
    if (url.pathname === "/api/ideas/tags" && request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
    if (url.pathname === "/api/ideas/tags" && request.method === "POST") {
      try {
        const input = await readJson(request);
        const tags = await capabilities.invoke("ideas.suggestTags", input);
        return Response.json({ tags }, { headers: { "cache-control": "no-store" } });
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : "Unable to suggest tags." }, { status: gardenErrorStatus(error), headers: { "cache-control": "no-store" } });
      }
    }
    if (url.pathname.startsWith("/api/garden")) {
      const auth = await requireUser(request, env, sessionContext);
      if (auth.response) return auth.response;
      const userId = auth.userId;
      const invoke = (operation, input) => capabilities.invoke("data." + operation, { ...input, userId });
      try {
        if (url.pathname === "/api/garden" && request.method !== "GET") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
        if (url.pathname === "/api/garden/collections" && request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
        if (url.pathname === "/api/garden/ideas" && request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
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
          if (!rows[0]?.id) throw new Error("Collection was not saved.");
          return Response.json({ collection: rows[0] }, { status: 201, headers: { "cache-control": "no-store" } });
        }
        const collectionMatch = url.pathname.match(/^\/api\/garden\/collections\/([^/]+)$/);
        if (collectionMatch && !["PATCH", "DELETE"].includes(request.method)) return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "PATCH, DELETE", "cache-control": "no-store" } });
        if (collectionMatch && request.method === "PATCH") {
          const id = decodeURIComponent(collectionMatch[1]);
          const input = await readJson(request);
          const name = typeof input.name === "string" ? input.name.trim() : "";
          if (!name || name.length > 80) return Response.json({ error: "Collection name must be between 1 and 80 characters." }, { status: 400 });
          const rows = await invoke("update", { table: "collections", id, values: { name } });
          return rows.length ? Response.json({ collection: rows[0] }, { headers: { "cache-control": "no-store" } }) : Response.json({ error: "Collection not found." }, { status: 404 });
        }
        if (collectionMatch && request.method === "DELETE") {
          const id = decodeURIComponent(collectionMatch[1]);
          const rows = await invoke("delete", { table: "collections", id });
          return rows.length ? new Response(null, { status: 204, headers: { "cache-control": "no-store" } }) : Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
        }
        if (url.pathname === "/api/garden/ideas" && request.method === "POST") {
          const input = await readJson(request);
          const title = typeof input.title === "string" ? input.title.trim() : "";
          const note = typeof input.note === "string" ? input.note.trim() : "";
          const collectionId = typeof input.collectionId === "string" ? input.collectionId : "";
          if (Object.hasOwn(input, "tags") && (!Array.isArray(input.tags) || input.tags.some(tag => typeof tag !== "string"))) return Response.json({ error: "Tags must be supplied as a list of strings." }, { status: 400 });
          const tagNames = [...new Set((Array.isArray(input.tags) ? input.tags : []).filter(tag => typeof tag === "string").map(tag => tag.trim().toLowerCase()).filter(Boolean))];
          if (!title || title.length > 120 || note.length > 2000 || !collectionId || tagNames.length > 8 || tagNames.some(tag => tag.length > 32)) return Response.json({ error: "Enter a valid idea, note, collection and up to eight tags (32 characters each)." }, { status: 400 });
          const collections = await invoke("select", { table: "collections", filters: { id: collectionId }, limit: 1 });
          if (!collections.length) return Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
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
            if (tags.length) await invoke("insert", { table: "idea_tags", values: tags.map(tag => ({ idea_id: idea.id, tag_id: tag.id })), onConflict: "idea_id,tag_id" });
            return Response.json({ idea, tags }, { status: 201, headers: { "cache-control": "no-store" } });
          } catch (error) {
            await invoke("delete", { table: "ideas", id: idea.id }).catch(() => {});
            throw error;
          }
        }
        const ideaMatch = url.pathname.match(/^\/api\/garden\/ideas\/([^/]+)$/);
        if (ideaMatch && !["PATCH", "DELETE"].includes(request.method)) return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "PATCH, DELETE", "cache-control": "no-store" } });
        if (ideaMatch && request.method === "PATCH") {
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
          if (typeof input.collectionId === "string") {
            const collectionId = input.collectionId.trim();
            if (!collectionId) return Response.json({ error: "Choose a collection for this idea." }, { status: 400 });
            const collections = await invoke("select", { table: "collections", filters: { id: collectionId }, limit: 1 });
            if (!collections.length) return Response.json({ error: "Collection not found." }, { status: 404 });
            values.collection_id = collectionId;
          }
          const hasTags = Object.hasOwn(input, "tags");
          if (hasTags && (!Array.isArray(input.tags) || input.tags.some(tag => typeof tag !== "string"))) return Response.json({ error: "Tags must be supplied as a list of strings." }, { status: 400 });
          const tagNames = hasTags ? [...new Set(input.tags.filter(tag => typeof tag === "string").map(tag => tag.trim().toLowerCase()).filter(Boolean))] : [];
          if (hasTags && (tagNames.length > 8 || tagNames.some(tag => tag.length > 32))) return Response.json({ error: "Use up to eight tags, each 32 characters or fewer." }, { status: 400 });
          if (!Object.keys(values).length && !hasTags) return Response.json({ error: "Provide a title, note or tags to update." }, { status: 400 });
          const existingIdeas = await invoke("select", { table: "ideas", filters: { id }, limit: 1 });
          if (!existingIdeas.length) return Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
          if (hasTags) {
            const currentLinks = await invoke("select", { table: "idea_tags", filters: { idea_id: id }, orderBy: "created_at" });
            const currentTagIds = new Set(currentLinks.map(link => link.tag_id));
            const desiredTags = [];
            for (const name of tagNames) {
              const inserted = await invoke("insert", { table: "tags", values: { name }, onConflict: "user_id,name" });
              if (inserted[0]) desiredTags.push(inserted[0]);
              else {
                const existing = await invoke("select", { table: "tags", filters: { name }, limit: 1 });
                if (existing[0]) desiredTags.push(existing[0]);
              }
            }
            const desiredTagIds = new Set(desiredTags.map(tag => tag.id));
            const additions = desiredTags.filter(tag => !currentTagIds.has(tag.id));
            if (additions.length) await invoke("insert", { table: "idea_tags", values: additions.map(tag => ({ idea_id: id, tag_id: tag.id })), onConflict: "idea_id,tag_id" });
            const removals = [...currentTagIds].filter(tagId => !desiredTagIds.has(tagId));
            for (const tagId of removals) await invoke("delete", { table: "idea_tags", filters: { idea_id: id, tag_id: tagId } });
          }
          const rows = Object.keys(values).length ? await invoke("update", { table: "ideas", id, values }) : existingIdeas;
          if (!rows.length) return Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
          return Response.json({ idea: rows[0] }, { headers: { "cache-control": "no-store" } });
        }
        if (ideaMatch && request.method === "DELETE") {
          const id = decodeURIComponent(ideaMatch[1]);
          const rows = await invoke("delete", { table: "ideas", id });
          return rows.length ? new Response(null, { status: 204, headers: { "cache-control": "no-store" } }) : Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
        }
        return Response.json({ error: "Not found." }, { status: 404 });
      } catch (error) {
        const status = gardenErrorStatus(error);
        return Response.json({ error: error instanceof Error ? error.message : "Garden data request failed." }, { status, headers: { "cache-control": "no-store" } });
      }
    }

      const capabilities = await getCapabilities(env);
      if (url.pathname === "/health" && request.method === "GET") {
        const sourceCommit = typeof env.SOURCE_COMMIT === "string" && env.SOURCE_COMMIT ? env.SOURCE_COMMIT : null;
        return Response.json({ application: "idea-garden", status: "ok", sourceCommit, capabilities: capabilities.capabilities.map(item => item.id) }, { headers: { "cache-control": "no-store" } });
      }
      if (url.pathname === "/api/identity/session") return handleIdentitySession(request, env);
      const turnstileConfig = applicationManifest.creatorWorkspaceApp.capabilities.turnstile.config || {};
      const gate = createTurnstileGate({
        applicationId: applicationManifest.creatorWorkspaceApp.id,
        enabled: turnstileConfig.enabled !== false,
        siteKey: env.TURNSTILE_SITE_KEY,
        siteverifyConfigured: Boolean(env.TURNSTILE_SECRET_KEY),
        sessionSecret: env.TURNSTILE_SESSION_SECRET,
        verify: input => capabilities.invoke("turnstile.verify", input)
      });
      const securityResponse = await gate(request);
      if (securityResponse) return securityResponse;
      if (url.pathname === "/api/ai/status" && request.method !== "GET") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
      if (url.pathname === "/api/ai/status" && request.method === "GET") {
        const auth = await requirePermanentUser(request, env, sessionContext);
        if (auth.response) return auth.response;
        try {
          const status = await capabilities.invoke("ai.status");
          return Response.json(status, { headers: { "cache-control": "no-store" } });
        } catch {
          return Response.json({ error: "AI availability could not be checked." }, { status: 503, headers: { "cache-control": "no-store" } });
        }
      }
      if (url.pathname.startsWith("/api/ai/")) {
        if (request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { "cache-control": "no-store" } });
        const auth = await requirePermanentUser(request, env, sessionContext);
        if (auth.response) return auth.response;
        try {
          const status = await capabilities.invoke("ai.status");
          if (!status.available) return Response.json({ error: "AI tools are not enabled in this environment." }, { status: 503, headers: { "cache-control": "no-store" } });
          if (url.pathname === "/api/ai/topics") {
            const request = {
              messages: [
                { role: "system", content: IDEA_TOPIC_DISCOVERY_PROMPT },
                { role: "user", content: "Suggest six different topics for a personal idea garden. Return six lines in the exact format: Topic title — one-sentence description. No JSON, numbering, bullets, headings or extra text." }
              ],
              options: { temperature: 0.65, maxOutputTokens: 512 }
            };
            try {
              const result = await generateAI(capabilities, request);
              const topics = parseTopicSuggestions(result.text);
              return Response.json({ topics }, { headers: { "cache-control": "no-store" } });
            } catch {
              return Response.json({ error: "AI could not create a usable topic list. Please try again." }, { status: 502, headers: { "cache-control": "no-store" } });
            }
          }
          if (url.pathname === "/api/ai/topics/build") {
            const input = await readJson(request);
            const title = typeof input.topic?.title === "string" ? input.topic.title.trim() : "";
            const description = typeof input.topic?.description === "string" ? input.topic.description.trim() : "";
            if (title.length < 3 || title.length > 70 || description.length < 20 || description.length > 180) {
              return Response.json({ error: "Choose a valid suggested topic before building a garden." }, { status: 400, headers: { "cache-control": "no-store" } });
            }
            const generationRequest = {
              messages: [
                { role: "system", content: IDEA_GARDEN_SEED_PROMPT },
                { role: "user", content: JSON.stringify({ selectedTopic: { title, description } }) }
              ],
              options: { temperature: 0.75, maxOutputTokens: 768 }
            };
            let seed;
            try {
              ({ value: seed } = await generateValidatedAI(capabilities, generationRequest, validateGardenSeed,
                "Return exactly five distinct ideas and a 3-80 character collection name as compact valid JSON. Keep each note 20-500 characters. No markdown or commentary.", url.pathname));
            } catch { return Response.json({ error: "AI could not create a usable starter garden. Please choose another topic or try again." }, { status: 502, headers: { "cache-control": "no-store" } }); }
            let collection;
            const createdIdeas = [];
            try {
              const collections = await capabilities.invoke("data.insert", { table: "collections", values: { name: seed.collectionName }, userId: auth.userId });
              collection = collections[0];
              if (!collection?.id) throw new Error("The starter collection could not be saved.");
              for (const idea of seed.ideas) {
                const rows = await capabilities.invoke("data.insert", {
                  table: "ideas", values: { title: idea.title, note: idea.note, collection_id: collection.id }, userId: auth.userId
                });
                if (!rows[0]?.id) throw new Error("A starter idea could not be saved.");
                createdIdeas.push(rows[0]);
              }
            } catch {
              const cleanupResults = await Promise.all(createdIdeas.map(idea =>
                capabilities.invoke("data.delete", { table: "ideas", id: idea.id, userId: auth.userId }).then(() => true, () => false)
              ));
              if (collection?.id) {
                cleanupResults.push(await capabilities.invoke("data.delete", {
                  table: "collections", id: collection.id, userId: auth.userId
                }).then(() => true, () => false));
              }
              const cleanupIncomplete = cleanupResults.some(result => !result);
              const error = cleanupIncomplete
                ? "The starter garden could not be saved completely. Cleanup was incomplete; partial data may remain. Refresh the garden and check before retrying."
                : "The starter garden could not be saved completely. Cleanup completed; refresh the garden before retrying.";
              return Response.json({ error }, { status: 503, headers: { "cache-control": "no-store" } });
            }
            return Response.json({ topic: { title, description }, collection, ideas: createdIdeas }, { status: 201, headers: { "cache-control": "no-store" } });
          }
          const collectionIdeasMatch = url.pathname.match(/^\/api\/ai\/collections\/([^/]+)\/ideas$/);
          if (collectionIdeasMatch) {
            const collectionId = decodeURIComponent(collectionIdeasMatch[1]);
            const collections = await capabilities.invoke("data.select", { table: "collections", filters: { id: collectionId }, limit: 1, userId: auth.userId });
            const collection = collections[0];
            if (!collection) return Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
            const request = {
              messages: [
                { role: "system", content: COLLECTION_IDEA_GENERATION_PROMPT },
                { role: "user", content: JSON.stringify({ collection: collection.name }) }
              ],
              options: { temperature: 0.72, maxOutputTokens: 768 }
            };
            let ideas;
            try {
              ({ value: ideas } = await generateValidatedAI(capabilities, request, validateGeneratedIdeas,
                "Return exactly five distinct ideas as compact valid JSON. Each title must be 3-120 characters and each note 20-500 characters. No markdown or commentary.", url.pathname));
            } catch { return Response.json({ error: "AI could not create a usable set of ideas. Please try again." }, { status: 502, headers: { "cache-control": "no-store" } }); }
            const createdIdeas = [];
            try {
              for (const idea of ideas) {
                const rows = await capabilities.invoke("data.insert", {
                  table: "ideas", values: { title: idea.title, note: idea.note, collection_id: collectionId }, userId: auth.userId
                });
                if (!rows[0]?.id) throw new Error("A generated idea could not be saved.");
                createdIdeas.push(rows[0]);
              }
            } catch {
              await Promise.all(createdIdeas.map(idea => capabilities.invoke("data.delete", { table: "ideas", id: idea.id, userId: auth.userId }).catch(() => {})));
              return Response.json({ error: "The generated ideas could not all be saved. Cleanup was attempted; refresh the collection before retrying." }, { status: 503, headers: { "cache-control": "no-store" } });
            }
            return Response.json({ ideas: createdIdeas }, { status: 201, headers: { "cache-control": "no-store" } });
          }
          const ideaMatch = url.pathname.match(/^\/api\/ai\/ideas\/([^/]+)\/(improve|explore)$/);
          if (ideaMatch) {
            const ideaId = decodeURIComponent(ideaMatch[1]);
            const action = ideaMatch[2];
            const rows = await capabilities.invoke("data.select", { table: "ideas", filters: { id: ideaId }, limit: 1, userId: auth.userId });
            const idea = rows[0];
            if (!idea) return Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
            const system = action === "improve" ? IDEA_IMPROVEMENT_PROMPT : IDEA_EXPLORATION_PROMPT;
            const result = await generateAI(capabilities, {
              messages: [
                { role: "system", content: system },
                { role: "user", content: JSON.stringify({ title: idea.title, note: idea.note || "" }) }
              ],
              options: { temperature: 0.35, maxOutputTokens: action === "improve" ? 320 : 512 }
            });
            if (action === "improve" && result.text.length > 2000) {
              return Response.json({ error: "The improved description is too long to apply. Please try again." }, { status: 502, headers: { "cache-control": "no-store" } });
            }
            return Response.json({ text: result.text }, { headers: { "cache-control": "no-store" } });
          }
          const collectionMatch = url.pathname.match(/^\/api\/ai\/collections\/([^/]+)\/summary$/);
          if (collectionMatch) {
            const collectionId = decodeURIComponent(collectionMatch[1]);
            const collections = await capabilities.invoke("data.select", { table: "collections", filters: { id: collectionId }, limit: 1, userId: auth.userId });
            const collection = collections[0];
            if (!collection) return Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
            const ideas = await capabilities.invoke("data.select", {
              table: "ideas", filters: { collection_id: collectionId }, orderBy: "created_at",
              ascending: false, limit: 20, userId: auth.userId
            });
            if (!ideas.length) return Response.json({ error: "Add at least one idea to this collection before summarizing it." }, { status: 400, headers: { "cache-control": "no-store" } });
            const result = await generateAI(capabilities, {
              messages: [
                { role: "system", content: COLLECTION_SUMMARY_PROMPT },
                { role: "user", content: JSON.stringify({
                  collection: collection.name,
                  includedIdeas: ideas.map(idea => ({ title: idea.title, note: (idea.note || "").slice(0, 300) })),
                  note: ideas.length === 20 ? "The 20 most recently created ideas are included; this may not be the entire collection." : ""
                }) }
              ],
              options: { temperature: 0.25, maxOutputTokens: 640 }
            });
            return Response.json({ text: result.text, includedIdeas: ideas.length }, { headers: { "cache-control": "no-store" } });
          }
          return Response.json({ error: "AI action not found." }, { status: 404, headers: { "cache-control": "no-store" } });
        } catch (error) {
          const invalid = error?.category === "invalid_request";
          const providerResponse = error?.category === "provider_error";
          console.warn("Idea Garden AI request failed", {
            route: url.pathname,
            category: typeof error?.category === "string" ? error.category : "unknown",
            retryable: error?.retryable === true
          });
          return Response.json(
            { error: invalid ? "The AI request is invalid." : providerResponse ? "The AI provider returned an unusable response. Please try again." : "AI is temporarily unavailable. Please try again." },
            { status: invalid ? 400 : providerResponse ? 502 : 503, headers: { "cache-control": "no-store" } }
          );
        }
      }
      if (url.pathname === "/api/ideas/tags" && request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
      if (url.pathname === "/api/ideas/tags" && request.method === "POST") {
        try {
          const input = await readJson(request);
          const tags = await capabilities.invoke("ideas.suggestTags", input);
          return Response.json({ tags }, { headers: { "cache-control": "no-store" } });
        } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : "Unable to suggest tags." }, { status: gardenErrorStatus(error), headers: { "cache-control": "no-store" } });
        }
      }
      if (url.pathname.startsWith("/api/garden")) {
        const auth = await requireUser(request, env, sessionContext);
        if (auth.response) return auth.response;
        const userId = auth.userId;
        const invoke = (operation, input) => capabilities.invoke("data." + operation, { ...input, userId });
        try {
          if (url.pathname === "/api/garden" && request.method !== "GET") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
          if (url.pathname === "/api/garden/collections" && request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
          if (url.pathname === "/api/garden/ideas" && request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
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
            if (!rows[0]?.id) throw new Error("Collection was not saved.");
            return Response.json({ collection: rows[0] }, { status: 201, headers: { "cache-control": "no-store" } });
          }
          const collectionMatch = url.pathname.match(/^\/api\/garden\/collections\/([^/]+)$/);
          if (collectionMatch && !["PATCH", "DELETE"].includes(request.method)) return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "PATCH, DELETE", "cache-control": "no-store" } });
          if (collectionMatch && request.method === "PATCH") {
            const id = decodeURIComponent(collectionMatch[1]);
            const input = await readJson(request);
            const name = typeof input.name === "string" ? input.name.trim() : "";
            if (!name || name.length > 80) return Response.json({ error: "Collection name must be between 1 and 80 characters." }, { status: 400 });
            const rows = await invoke("update", { table: "collections", id, values: { name } });
            return rows.length ? Response.json({ collection: rows[0] }, { headers: { "cache-control": "no-store" } }) : Response.json({ error: "Collection not found." }, { status: 404 });
          }
          if (collectionMatch && request.method === "DELETE") {
            const id = decodeURIComponent(collectionMatch[1]);
            const rows = await invoke("delete", { table: "collections", id });
            return rows.length ? new Response(null, { status: 204, headers: { "cache-control": "no-store" } }) : Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
          }
          if (url.pathname === "/api/garden/ideas" && request.method === "POST") {
            const input = await readJson(request);
            const title = typeof input.title === "string" ? input.title.trim() : "";
            const note = typeof input.note === "string" ? input.note.trim() : "";
            const collectionId = typeof input.collectionId === "string" ? input.collectionId : "";
            if (Object.hasOwn(input, "tags") && (!Array.isArray(input.tags) || input.tags.some(tag => typeof tag !== "string"))) return Response.json({ error: "Tags must be supplied as a list of strings." }, { status: 400 });
            const tagNames = [...new Set((Array.isArray(input.tags) ? input.tags : []).filter(tag => typeof tag === "string").map(tag => tag.trim().toLowerCase()).filter(Boolean))];
            if (!title || title.length > 120 || note.length > 2000 || !collectionId || tagNames.length > 8 || tagNames.some(tag => tag.length > 32)) return Response.json({ error: "Enter a valid idea, note, collection and up to eight tags (32 characters each)." }, { status: 400 });
            const collections = await invoke("select", { table: "collections", filters: { id: collectionId }, limit: 1 });
            if (!collections.length) return Response.json({ error: "Collection not found." }, { status: 404, headers: { "cache-control": "no-store" } });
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
              if (tags.length) await invoke("insert", { table: "idea_tags", values: tags.map(tag => ({ idea_id: idea.id, tag_id: tag.id })), onConflict: "idea_id,tag_id" });
              return Response.json({ idea, tags }, { status: 201, headers: { "cache-control": "no-store" } });
            } catch (error) {
              await invoke("delete", { table: "ideas", id: idea.id }).catch(() => {});
              throw error;
            }
          }
          const ideaMatch = url.pathname.match(/^\/api\/garden\/ideas\/([^/]+)$/);
          if (ideaMatch && !["PATCH", "DELETE"].includes(request.method)) return Response.json({ error: "Method not allowed." }, { status: 405, headers: { allow: "PATCH, DELETE", "cache-control": "no-store" } });
          if (ideaMatch && request.method === "PATCH") {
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
            if (typeof input.collectionId === "string") {
              const collectionId = input.collectionId.trim();
              if (!collectionId) return Response.json({ error: "Choose a collection for this idea." }, { status: 400 });
              const collections = await invoke("select", { table: "collections", filters: { id: collectionId }, limit: 1 });
              if (!collections.length) return Response.json({ error: "Collection not found." }, { status: 404 });
              values.collection_id = collectionId;
            }
            const hasTags = Object.hasOwn(input, "tags");
            if (hasTags && (!Array.isArray(input.tags) || input.tags.some(tag => typeof tag !== "string"))) return Response.json({ error: "Tags must be supplied as a list of strings." }, { status: 400 });
            const tagNames = hasTags ? [...new Set(input.tags.filter(tag => typeof tag === "string").map(tag => tag.trim().toLowerCase()).filter(Boolean))] : [];
            if (hasTags && (tagNames.length > 8 || tagNames.some(tag => tag.length > 32))) return Response.json({ error: "Use up to eight tags, each 32 characters or fewer." }, { status: 400 });
            if (!Object.keys(values).length && !hasTags) return Response.json({ error: "Provide a title, note or tags to update." }, { status: 400 });
            const existingIdeas = await invoke("select", { table: "ideas", filters: { id }, limit: 1 });
            if (!existingIdeas.length) return Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
            if (hasTags) {
              const currentLinks = await invoke("select", { table: "idea_tags", filters: { idea_id: id }, orderBy: "created_at" });
              const currentTagIds = new Set(currentLinks.map(link => link.tag_id));
              const desiredTags = [];
              for (const name of tagNames) {
                const inserted = await invoke("insert", { table: "tags", values: { name }, onConflict: "user_id,name" });
                if (inserted[0]) desiredTags.push(inserted[0]);
                else {
                  const existing = await invoke("select", { table: "tags", filters: { name }, limit: 1 });
                  if (existing[0]) desiredTags.push(existing[0]);
                }
              }
              const desiredTagIds = new Set(desiredTags.map(tag => tag.id));
              const additions = desiredTags.filter(tag => !currentTagIds.has(tag.id));
              if (additions.length) await invoke("insert", { table: "idea_tags", values: additions.map(tag => ({ idea_id: id, tag_id: tag.id })), onConflict: "idea_id,tag_id" });
              const removals = [...currentTagIds].filter(tagId => !desiredTagIds.has(tagId));
              for (const tagId of removals) await invoke("delete", { table: "idea_tags", filters: { idea_id: id, tag_id: tagId } });
            }
            const rows = Object.keys(values).length ? await invoke("update", { table: "ideas", id, values }) : existingIdeas;
            if (!rows.length) return Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
            return Response.json({ idea: rows[0] }, { headers: { "cache-control": "no-store" } });
          }
          if (ideaMatch && request.method === "DELETE") {
            const id = decodeURIComponent(ideaMatch[1]);
            const rows = await invoke("delete", { table: "ideas", id });
            return rows.length ? new Response(null, { status: 204, headers: { "cache-control": "no-store" } }) : Response.json({ error: "Idea not found." }, { status: 404, headers: { "cache-control": "no-store" } });
          }
          return Response.json({ error: "Not found." }, { status: 404 });
        } catch (error) {
          const status = gardenErrorStatus(error);
          return Response.json({ error: error instanceof Error ? error.message : "Garden data request failed." }, { status, headers: { "cache-control": "no-store" } });
        }
      }
  }

  return {
    async fetch(request, env) {
      const sessionContext = { setCookies: [] };
      const response = await handleRequest(request, env, sessionContext);
      return finalizeResponse(response, sessionContext.setCookies);
    }
  };
}
export default createWorker();
