import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const site = new URL("../site/", import.meta.url);
const [html, app, css] = await Promise.all([
  readFile(new URL("index.html", site), "utf8"),
  readFile(new URL("app.js", site), "utf8"),
  readFile(new URL("styles.css", site), "utf8")
]);

test("workspace pages do not repeat the old identity banner or initial loading message", () => {
  assert.doesNotMatch(html, /YOUR WORKSPACE|Private to your identity/);
  assert.match(html, /id="data-status"[^>]*hidden/);
});

test("collection and idea breadcrumbs identify each resource type", () => {
  assert.match(app, /crumb-type/);
  assert.match(app, /type:"COLLECTION"/);
  assert.match(app, /type:"IDEA"/);
});

test("collection and idea cards share resource action patterns and ideas can be deleted in-place", () => {
  assert.match(app, /function resourceActions\(items\)/);
  assert.match(app, /function ideaCard\(idea\)[\s\S]*?data-action="delete-idea"/);
  assert.match(app, /function collectionCard\(collection\)[\s\S]*?data-action="delete-collection"/);
  assert.match(app, /class="resource-card-actions"/);
});

test("planting and editing use the same idea composer and the idea editor cannot move collections", () => {
  assert.match(app, /function ideaComposer\(/);
  assert.match(app, /ideaComposer\(\{\}\)/);
  assert.match(app, /ideaComposer\(\{ editing: true, idea \}\)/);
  assert.doesNotMatch(app, /move-collection|name="collectionId"/);
  assert.match(app, /body: JSON\.stringify\(\{ title: String\(values\.get\("title"\)[\s\S]*?note: String\(values\.get\("note"\)/);
});

test("destructive actions use the accessible in-app confirmation dialog", () => {
  assert.match(html, /id="confirm-dialog"/);
  assert.match(app, /async function deleteCollection[\s\S]*?await confirmAction/);
  assert.match(app, /async function deleteIdea[\s\S]*?await confirmAction/);
  assert.doesNotMatch(app, /\bconfirm\s*\(/);
});

test("shared cards, editor fields, breadcrumbs and loading feedback use readable typography", () => {
  assert.match(css, /\.resource-card-actions/);
  assert.match(css, /\.idea-composer/);
  assert.match(css, /\.breadcrumbs\{[^}]*font-size:\.9rem/);
  assert.match(css, /\.loading-dots\{[^}]*font-weight:600/);
});


test("navigation scrolls to top and breadcrumbs stack resource type and title",()=>{assert.ok(app.includes("window.scrollTo"));assert.ok(css.includes("flex-direction:column"));assert.ok(css.includes("border-bottom:1px solid #e4e9df"))});
test("idea creation and editing both support tags and tag suggestions",()=>{assert.ok(app.includes("edit-idea-tags"));assert.ok(app.includes('tags: String(values.get("tags")'));assert.ok(app.includes("async function suggestTags"))});
test("collection creation navigates directly to the created collection",()=>{assert.ok(app.includes("created?.collection?.id"));assert.ok(app.includes('location.hash = "#/collections/"'))});
test("plant and save actions expose busy states and completion feedback",()=>{assert.ok(app.includes("Planting…"));assert.ok(app.includes("Saving your changes…"));assert.ok(app.includes("Idea planted successfully."));assert.ok(app.includes("Idea changes saved."));assert.ok(css.includes(".button-spinner"))});
test("idea editor and AI panels use full available width",()=>{assert.ok(css.includes(".idea-detail{width:100%;max-width:none"));assert.ok(css.includes(".idea-ai-panel{width:100%;max-width:none"))});
test("identity refresh is serialized and signed-out state is explicit",()=>{assert.ok(app.includes("identityRefreshing"));assert.ok(app.includes("Not signed in"))});


test("AI status distinguishes disabled environments from availability-check failures", () => {
  const refresh = app.slice(app.indexOf("async function refreshAIStatus"), app.indexOf("function clearIdentityReconnectMarker"));
  assert.match(refresh, /AI is currently unavailable in this environment/);
  assert.match(refresh, /AI availability could not be checked/);
  assert.match(refresh, /error\.gateRedirect \|\| error\.authRedirect/);
  assert.match(app, /esc\(state\.aiStatusMessage \|\| "AI is currently unavailable in this environment\."\)/);
});

test("expired shared identity reconnects through Identity Hub and prevents redirect loops", () => {
  assert.match(app, /function reconnectExpiredIdentity\(\)/);
  assert.match(app, /if \(result\.expired\)[\s\S]*?reconnectExpiredIdentity\(\)/);
  assert.match(app, /cw_identity_reconnect/);
  assert.match(app, /state\.identity\.getAuthUrl\(\{ mode: "login", returnTo: returnUrl\.href \}\)/);
  assert.match(app, /Your shared identity could not be restored\. Please sign in again\./);
  assert.match(app, /clearIdentityReconnectMarker\(\)/);
});

test("idea forms bind submit handlers directly and recover protected mutations after Turnstile expiry",()=>{assert.ok(app.includes("function bindIdeaForms"));assert.ok(app.includes('createForm.addEventListener("submit", createIdea)'));assert.ok(app.includes('editForm.addEventListener("submit", saveIdea)'));assert.ok(app.includes("redirectForGate"));assert.ok(app.includes("resumePendingMutation"));assert.ok(app.includes("pendingMutationKey"));assert.ok(app.includes("redirectForIdentity"));assert.ok(app.includes("response.status === 401 && path.startsWith(\"/api/garden/\")"))});
test("idea composer uses a distinct capture heading and a visibly labelled tags field",()=>{assert.ok(app.includes("Start with a thought"));assert.ok(app.includes("NEW IDEA"));assert.ok(app.includes('for="\' + tagInputId + \'">Tags</label>'))});
test("breadcrumbs remain left-aligned and vertically centered while resource cards separate actions",()=>{assert.ok(css.includes(".breadcrumbs{justify-content:flex-start;text-align:left;align-items:center}"));assert.ok(css.includes(".breadcrumbs .crumb-type{font-size:.58rem"));assert.ok(css.includes(".resource-card ul{border-bottom:0"))});

test("idea submit handlers resolve the form element even when invoked by a delegated container",()=>{assert.ok(app.includes("function submittedForm(event, selector)"));assert.ok(app.includes("event.submitter?.form"));assert.ok(app.includes("event.target?.closest?.(selector)"));assert.ok(app.includes("candidate instanceof HTMLFormElement"));assert.ok(app.includes("document.querySelector(selector)"))});


test("idea form submission resolves only a real form element and binds each rendered form once",()=>{assert.ok(app.includes("function submittedForm(event, selector)"));assert.ok(app.includes("candidate instanceof HTMLFormElement"));assert.ok(app.includes('document.querySelector(selector)'));assert.ok(app.includes('createForm.dataset.submitBound !== "true"'));assert.ok(app.includes('editForm.dataset.submitBound !== "true"'))});
test("rename and delete dialogs remain open and show busy labels until their requests finish",()=>{assert.ok(app.includes('Saving…'));assert.ok(app.includes('setConfirmationBusy(true, "Deleting…")'));assert.ok(app.includes("closeConfirmation();"));assert.ok(app.includes('!dialogForm.querySelector(\'button[type="submit"]\').disabled'));assert.ok(app.includes('!$("#confirm-accept").disabled'))});
test("idea and collection use the same resource heading and AI output placement",()=>{assert.ok(app.includes('class="resource-hero"><div class="resource-icon idea-detail-icon"'));assert.ok(app.includes('id="idea-ai-result" class="ai-output" hidden'));assert.ok(app.includes("function aiLoadingMarkup"));assert.ok(css.includes(".ai-loading-bar"))});
test("breadcrumbs align vertically without centering the trail horizontally and collection previews have action spacing",()=>{assert.ok(css.includes(".breadcrumbs{justify-content:flex-start;text-align:left;align-items:center}"));assert.ok(css.includes(".resource-card ul{padding-bottom:11px;margin-bottom:10px}"))});

test("dialog backdrop and Escape cannot dismiss rename or delete while a mutation is running",()=>{
  assert.ok(app.includes('event.target === dialog && !dialogForm.querySelector(\'button[type="submit"]\').disabled'));
  assert.ok(app.includes('event.target === confirmDialog && !$("#confirm-accept").disabled'));
  assert.ok(app.includes('event.preventDefault(); if (!$("#confirm-accept").disabled) finishConfirmation(false)'));
});


test("idea detail separates its heading from the edit card and places delete in the page header",()=>{
  assert.ok(app.includes('class="resource-actions"><button class="button button-quiet danger-text" data-action="delete-idea" data-id="\' + esc(id) + \'">Delete idea</button></div></section>'));
  assert.ok(!app.includes('type="button" data-action="delete-idea" data-id="\' + esc(idea.id) + \'">Delete idea</button>'));
  assert.ok(css.includes(".idea-detail{margin-top:24px}"));
});
test("applying an improved note disables the action and shows an applying spinner until completion",()=>{
  assert.ok(app.includes("async function applyAI(button)"));
  assert.ok(app.includes('button.innerHTML = \'<span class="button-spinner" aria-hidden="true"></span> Applying…\''));
  assert.ok(app.includes("finally {\n    button.disabled = false;"));
  assert.ok(app.includes("applyAI(button)"));
});


test("AI-created and applied changes require a successful garden refresh before showing completion", () => {
  const runAI = app.slice(app.indexOf("async function runAI"), app.indexOf("async function applyAI"));
  const applyAI = app.slice(app.indexOf("async function applyAI"), app.indexOf("async function discoverTopics"));
  const buildTopic = app.slice(app.indexOf("async function buildTopic"), app.indexOf("async function handleAction"));
  assert.ok(runAI.includes("await loadGarden({ throwOnError: true })"));
  assert.ok(runAI.includes("actionCompleted"));
  assert.ok(runAI.includes("Reload the page before generating more ideas"));
  assert.ok(applyAI.includes("await loadGarden({ throwOnError: true })"));
  assert.ok(applyAI.includes("The improved note was saved, but the workspace could not refresh"));
  assert.ok(buildTopic.includes("await loadGarden({ throwOnError: true })"));
  assert.ok(buildTopic.includes("The starter garden was created, but the workspace could not refresh"));
});


test("topic discovery shares the white AI output surface and standard AI error presentation", () => {
  assert.match(app, /id="topic-results" class="topic-results ai-output" hidden aria-live="polite"/);
  const discoverTopics = app.slice(app.indexOf("async function discoverTopics"), app.indexOf("async function buildTopic"));
  assert.match(discoverTopics, /AI COULDN’T COMPLETE THIS/);
  assert.match(discoverTopics, /data-action="discover-topics">Try again/);
  assert.match(discoverTopics, /discoverButton\.disabled = true/);
  assert.match(discoverTopics, /await api\("\/api\/ai\/topics"[\s\S]*?results = \$\("#topic-results"\)/);
  assert.match(discoverTopics, /currentButton\.disabled = !state\.aiAvailable/);
});
