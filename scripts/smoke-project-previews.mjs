import assert from "node:assert/strict";

const previews = JSON.parse(process.env.PROJECT_PREVIEW_URLS || "{}");
assert.ok(previews && typeof previews === "object" && !Array.isArray(previews), "Project Preview URLs must be an object");
const entries = Object.entries(previews);
assert.ok(entries.length > 0, "No independent project Preview URLs were provided");

for (const [id, rawUrl] of entries) {
  assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  const base = new URL(rawUrl);
  assert.equal(base.protocol, "https:");
  const root = await fetch(base, { redirect: "manual" });
  assert.ok([200, 302].includes(root.status), id + " root returned HTTP " + root.status);
  if (root.status === 302) {
    const challenge = new URL(root.headers.get("location"), base);
    assert.equal(challenge.pathname, "/_platform/turnstile/challenge");
    assert.equal(challenge.searchParams.get("project"), id);
  }
  const health = await fetch(new URL("/api/projects/" + id + "/health", base));
  assert.equal(health.status, 200, id + " health endpoint returned HTTP " + health.status);
  const payload = await health.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.project, id);
  assert.equal(payload.buildType, "preview");
  console.log("Independent Preview healthy: " + id + " " + base.origin);
}

if (previews.home && previews["idea-garden"]) {
  const home = new URL(previews.home);
  const garden = new URL(previews["idea-garden"]);
  const response = await fetch(new URL("/projects/idea-garden/", home), { redirect: "manual" });
  assert.equal(response.status, 302, "Home project link must redirect to the independent project Worker");
  assert.equal(new URL(response.headers.get("location"), home).origin, garden.origin);
}
