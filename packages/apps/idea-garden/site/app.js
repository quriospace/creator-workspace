import { createIdentityClient } from "@creator-workspace/capability-identity";
import publicConfig from "./config.js";

const $ = (selector, root = document) => root.querySelector(selector);
const page = $("#page-content");
const status = $("#data-status");
const dialog = $("#resource-dialog");
const confirmDialog = $("#confirm-dialog");
const dialogForm = $("#resource-dialog-form");
const dialogName = $("#dialog-name");
const dialogError = $("#dialog-error");
const state = { identity: null, user: null, garden: { collections: [], ideas: [], tags: [], links: [] }, aiAvailable: false, aiStatusMessage: "Checking AI availability…", aiBusy: false, pendingAI: null, dialogAction: null, confirmResolve: null, identityRefreshing: false, pendingMutationRunning: false, gateRedirecting: false, identityRedirecting: false, toastTimer: null };
const pendingMutationKey = "idea-garden:pending-mutation:v1";
const identityReconnectParam = "cw_identity_reconnect";
const route = () => {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "collections" && parts[1]) return { name: "collection", id: parts[1] };
  if (parts[0] === "ideas" && parts[1]) return { name: "idea", id: parts[1] };
  return { name: "home" };
};
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const collectionById = id => state.garden.collections.find(item => item.id === id);
const ideaById = id => state.garden.ideas.find(item => item.id === id);
const ideasFor = id => state.garden.ideas.filter(item => item.collection_id === id).sort((a,b) => new Date(b.created_at)-new Date(a.created_at));
const tagsFor = id => state.garden.links.filter(link => link.idea_id === id).map(link => state.garden.tags.find(tag => tag.id === link.tag_id)?.name).filter(Boolean);
function showStatus(message, error = false) {
  status.textContent = message;
  status.dataset.kind = error ? "error" : "status";
  status.hidden = !message;
  status.setAttribute("role", error ? "alert" : "status");
  if (state.toastTimer) clearTimeout(state.toastTimer);
  if (message && !error) state.toastTimer = setTimeout(() => { status.hidden = true; }, 4200);
}
function savePendingMutation(path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  if (["GET", "HEAD"].includes(method)) return;
  const target = new URL(path, location.origin);
  if (target.origin !== location.origin || !target.pathname.startsWith("/api/garden/") || !state.user?.id) return;
  sessionStorage.setItem(pendingMutationKey, JSON.stringify({
    path: target.pathname + target.search,
    options: { method, headers: options.headers || {}, body: options.body || null },
    userId: state.user.id
  }));
}
function redirectForGate(path, options = {}) {
  state.gateRedirecting = true;
  try { savePendingMutation(path, options); } catch {}
  const returnTo = location.pathname + location.search + location.hash;
  location.assign("/_platform/turnstile/challenge?return=" + encodeURIComponent(returnTo));
  const error = new Error("The security check expired. Reconnecting before retrying your action…");
  error.gateRedirect = true;
  return error;
}
function redirectForIdentity(path, options = {}) {
  if (!state.identity?.getAuthUrl || !state.user?.id) return null;
  state.identityRedirecting = true;
  try { savePendingMutation(path, options); } catch {}
  location.assign(state.identity.getAuthUrl({ mode: "login", returnTo: location.href }));
  const error = new Error("Your identity session expired. Reconnecting before retrying your action…");
  error.authRedirect = true;
  return error;
}
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, credentials: "same-origin", headers: { ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) } });
  if (response.status === 204) return null;
  let result;
  try { result = await response.json(); } catch { throw new Error(response.ok ? "The server returned an unreadable response." : "The request failed (HTTP " + response.status + ")."); }
  if (!response.ok) {
    if (response.status === 403 && result.error === "Turnstile verification required.") throw redirectForGate(path, options);
    if (response.status === 401 && path.startsWith("/api/garden/")) {
      const redirectError = redirectForIdentity(path, options);
      if (redirectError) throw redirectError;
    }
    const error = new Error(result.error || "The request failed (HTTP " + response.status + ").");
    error.status = response.status;
    throw error;
  }
  return result;
}
async function resumePendingMutation() {
  if (state.pendingMutationRunning || !state.user) return;
  let pending;
  try {
    const raw = sessionStorage.getItem(pendingMutationKey);
    if (!raw) return;
    pending = JSON.parse(raw);
    if (!pending || typeof pending.path !== "string" || !pending.path.startsWith("/api/garden/") || !pending.options || !["POST", "PATCH", "DELETE"].includes(pending.options.method) || typeof pending.userId !== "string") throw new Error("Invalid pending request.");
    if (pending.userId !== state.user.id) {
      showStatus("An interrupted change belongs to a different identity. Switch back to that account to finish it.", true);
      return;
    }
    sessionStorage.removeItem(pendingMutationKey);
  } catch {
    try { sessionStorage.removeItem(pendingMutationKey); } catch {}
    showStatus("A pending change could not be restored. Please submit it again.", true);
    return;
  }
  state.pendingMutationRunning = true;
  const deletedIdea = pending.options.method === "DELETE" ? ideaById(decodeURIComponent(pending.path.split("/").at(-1))) : null;
  try {
    const result = await api(pending.path, pending.options);
    if (pending.path === "/api/garden/collections" && pending.options.method === "POST" && result?.collection?.id) location.hash = "#/collections/" + encodeURIComponent(result.collection.id);
    else if (pending.options.method === "DELETE" && pending.path.startsWith("/api/garden/collections/")) location.hash = "#/";
    else if (pending.options.method === "DELETE" && deletedIdea) location.hash = "#/collections/" + encodeURIComponent(deletedIdea.collection_id);
    await loadGarden({ throwOnError: true });
    showStatus("Your pending change was completed after the security check.");
  } catch (error) {
    if (error.status === 401) {
      try { sessionStorage.setItem(pendingMutationKey, JSON.stringify(pending)); } catch {}
      state.user = null;
      updateIdentityUI();
      showStatus("Your identity session expired. Sign in again to finish the interrupted change.", true);
    } else if (!error.gateRedirect) showStatus(error.message, true);
  } finally { state.pendingMutationRunning = false; }
}
function updateIdentityUI() {
  const user = state.user;
  $("#identity-state").textContent = user ? (user.isAnonymous ? "Guest identity" : "Workspace account") : "Not signed in";
  $("#identity-user").textContent = user ? (user.displayName || user.email || "") : "";
  $("#identity-message").textContent = user ? "Your garden is private to this shared identity." : "Sign in or continue as a guest to start a garden.";
  $("#identity-actions").hidden = Boolean(user);
  $("#identity-account-actions").hidden = !user;
  $("#upgrade-identity").hidden = !user?.isAnonymous;
}
function renderNavigation() {
  const current = route();
  $("#idea-count").textContent = state.garden.ideas.length;
  $("[data-home-link]").classList.toggle("active", current.name === "home");
  $("#collection-nav").innerHTML = state.garden.collections.map(collection => {
    const active = current.name === "collection" && current.id === collection.id;
    return '<a class="collection-nav-link' + (active ? ' active' : '') + '" href="#/collections/' + encodeURIComponent(collection.id) + '"><span class="collection-glyph">▦</span><span class="collection-nav-name">' + esc(collection.name) + '</span><span class="collection-nav-count">' + ideasFor(collection.id).length + '</span></a>';
  }).join("") || '<p class="nav-empty">Your collections will appear here.</p>';
}
function breadcrumbs(items) {
  return '<nav class="breadcrumbs" aria-label="Breadcrumb">' + items.map((item,index) => {
    const content = (item.type ? '<span class="crumb-type">' + esc(item.type) + '</span>' : '') + '<span class="crumb-label">' + esc(item.label) + '</span>';
    return (index ? '<span class="crumb-separator" aria-hidden="true">/</span>' : '') + (item.href ? '<a href="' + item.href + '">' + content + '</a>' : '<span class="crumb-current" aria-current="page">' + content + '</span>');
  }).join("") + '</nav>';
}
function resourceActions(items) {
  return '<div class="resource-card-actions">' + items.join("") + '</div>';
}
function ideaCard(idea) {
  const tags = tagsFor(idea.id);
  return '<article class="resource-card idea-card"><div class="resource-card-top"><span class="resource-type">IDEA</span><span class="resource-card-mark">✳</span></div><h3><a href="#/ideas/' + encodeURIComponent(idea.id) + '">' + esc(idea.title) + '</a></h3><p>' + esc(idea.note || "An idea waiting to be developed.") + '</p><div class="resource-card-meta">' + (tags.length ? esc(tags.slice(0,3).map(tag => "#" + tag).join("  ")) : '<span class="muted">No tags yet</span>') + '</div>' + resourceActions([
    '<a class="button button-primary" href="#/ideas/' + encodeURIComponent(idea.id) + '">Open idea <span>→</span></a>',
    '<button class="button button-quiet danger-text" data-action="delete-idea" data-id="' + esc(idea.id) + '">Delete</button>'
  ]) + '</article>';
}
function collectionCard(collection) {
  const ideas = ideasFor(collection.id);
  const preview = ideas.slice(0,3).map(idea => '<li>' + esc(idea.title) + '</li>').join("");
  return '<article class="resource-card collection-card"><div class="resource-card-top"><span class="resource-type">COLLECTION</span><span class="collection-symbol">▤</span></div><h3><a href="#/collections/' + encodeURIComponent(collection.id) + '">' + esc(collection.name) + '</a></h3><p>' + ideas.length + (ideas.length === 1 ? ' idea' : ' ideas') + ' · Updated ' + (collection.updated_at ? new Date(collection.updated_at).toLocaleDateString() : "recently") + '</p><ul>' + (preview || '<li class="muted">A clear space for your next ideas.</li>') + '</ul>' + resourceActions([
    '<a class="button button-primary" href="#/collections/' + encodeURIComponent(collection.id) + '">Open collection <span>→</span></a>',
    '<button class="button button-quiet" data-action="rename-collection" data-id="' + esc(collection.id) + '">Rename</button>',
    '<button class="button button-quiet danger-text" data-action="delete-collection" data-id="' + esc(collection.id) + '">Delete</button>'
  ]) + '</article>';
}
function ideaComposer({ editing = false, idea = null }) {
  const titleId = editing ? "edit-title" : "new-idea-title";
  const noteId = editing ? "edit-note" : "new-idea-note";
  const formId = editing ? "idea-edit-form" : "idea-create-form";
  const tags = editing ? tagsFor(idea.id) : [];
  const tagInputId = editing ? "edit-idea-tags" : "new-idea-tags";
  const tagControls = '<div class="idea-field tag-field"><label for="' + tagInputId + '">Tags</label><div class="idea-tag-tools"><input id="' + tagInputId + '" name="tags" maxlength="256" value="' + (editing ? esc(tags.join(", ")) : '') + '" placeholder="Tags, separated by commas (optional)"><button class="button button-secondary" type="button" data-action="suggest-tags">Suggest tags</button></div><p id="tag-status" class="inline-status" role="status"></p><div id="tag-suggestions" class="tag-suggestions" aria-label="Suggested tags"></div></div>';
  const footer = editing
    ? '<div class="editor-footer"><span id="idea-save-status" class="inline-status" role="status">Changes are saved only when you choose Save.</span><div><button class="button button-primary" type="submit">Save changes →</button></div></div>'
    : '<div class="editor-footer"><span class="inline-status">You can edit this idea any time.</span><button class="button button-primary" type="submit">Plant idea →</button></div>';
  return '<form id="' + formId + '" class="idea-composer"><div class="idea-composer-heading"><div><p class="eyebrow">' + (editing ? 'EDIT IDEA' : 'NEW IDEA') + '</p><h2>' + (editing ? 'Shape the thought.' : 'Start with a thought') + '</h2></div></div><div class="idea-fields"><div class="idea-field"><label for="' + titleId + '">Idea title</label><input id="' + titleId + '" name="title" maxlength="120" value="' + (editing ? esc(idea.title) : '') + '" placeholder="What’s the thought?" required></div><div class="idea-field"><label for="' + noteId + '">Notes and thinking</label><textarea id="' + noteId + '" name="note" rows="' + (editing ? '8' : '4') + '" maxlength="2000" placeholder="Capture the context, questions and possibilities…">' + (editing ? esc(idea.note || "") : '') + '</textarea></div></div>' + tagControls + footer + '</form>';
}
function renderHome() {
  const collections = state.garden.collections;
  const registered = Boolean(state.user && state.user.isAnonymous === false);
  page.innerHTML = '<section class="page-intro home-intro"><div><p class="eyebrow">A SPACE FOR CURIOSITY</p><h1>Good ideas need<br><em>room to grow.</em></h1><p class="intro-copy">Collect the sparks, connect the dots, and give your next thought somewhere to go.</p></div><div class="intro-art" aria-hidden="true"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><span class="orbit-seed">✳</span><span class="orbit-dot dot-one"></span><span class="orbit-dot dot-two"></span></div></section>' +
    '<section class="metric-strip"><div><strong>' + collections.length + '</strong><span>Collections</span></div><div><strong>' + state.garden.ideas.length + '</strong><span>Ideas planted</span></div><div><strong>' + collections.filter(item => ideasFor(item.id).length).length + '</strong><span>Growing spaces</span></div></section>' +
    '<section class="section-block"><div class="section-heading"><div><p class="eyebrow">YOUR THINKING SPACES</p><h2>Collections</h2><p>Each collection is a focused space for a line of thought.</p></div><button class="button button-secondary" data-action="new-collection">＋ New collection</button></div>' +
    (collections.length ? '<div class="collection-grid">' + collections.map(collectionCard).join("") + '</div>' : '<div class="empty-panel"><span class="empty-illustration">✳</span><h3>Start with a collection</h3><p>Give a subject its own space. You can add ideas one at a time or ask AI to help you get started.</p><button class="button button-primary" data-action="new-collection">Create your first collection →</button></div>') + '</section>' +
    '<section class="discovery-panel"><div class="discovery-copy"><p class="eyebrow">A LITTLE CREATIVE SERENDIPITY</p><h2>Not sure what to explore?</h2><p>Discover six unexpected topics. Choose one and AI will build a collection with five starter ideas for you.</p><p class="ai-note">' + (registered ? (state.aiAvailable ? 'AI suggestions are generated on request and are never saved until you choose to build.' : esc(state.aiStatusMessage || "AI is currently unavailable in this environment.")) : 'Topic discovery is available to registered accounts. Your manual workspace remains available as a guest.') + '</p></div><div class="discovery-action"><span class="sparkle">✧</span><button class="button button-primary" data-action="discover-topics" ' + (!registered || !state.aiAvailable || state.aiBusy ? 'disabled' : '') + '>Discover topics <span>→</span></button></div></section>' +
    '<section id="topic-results" class="topic-results ai-output" hidden aria-live="polite"></section>';
}
function renderCollection(id) {
  const collection = collectionById(id);
  if (!collection) { page.innerHTML = '<section class="not-found"><h1>Collection not found</h1><p>It may have been deleted or moved.</p><a class="button button-primary" href="#/">Back home</a></section>'; return; }
  const ideas = ideasFor(id);
  const registered = Boolean(state.user && state.user.isAnonymous === false);
  page.innerHTML = breadcrumbs([{label:"Home",href:"#/"},{type:"COLLECTION",label:collection.name}]) +
    '<section class="resource-hero"><div class="resource-icon collection-symbol">▤</div><div class="resource-title"><p class="eyebrow">COLLECTION</p><h1>' + esc(collection.name) + '</h1><p>' + ideas.length + (ideas.length === 1 ? ' idea' : ' ideas') + ' · A space to develop related thoughts.</p></div><div class="resource-actions"><button class="button button-secondary" data-action="rename-collection" data-id="' + esc(id) + '">Rename</button><button class="button button-quiet danger-text" data-action="delete-collection" data-id="' + esc(id) + '">Delete</button></div></section>' +
    '<section class="section-block">' + ideaComposer({}) +
    '<div class="section-heading ideas-section-heading"><div><p class="eyebrow">IN THIS COLLECTION</p><h2>Ideas in this collection</h2><p>Open an idea to continue developing it.</p></div><span class="count-pill">' + ideas.length + ' TOTAL</span></div>' +
    (ideas.length ? '<div class="idea-grid">' + ideas.map(ideaCard).join("") + '</div>' : '<div class="empty-panel compact-empty"><h3>A fresh page</h3><p>Your first idea will appear here. You can also generate a starting set with AI.</p></div>') + '</section>' +
    '<section class="collection-ai-panel"><div><p class="eyebrow">THINK WITH AI</p><h2>Find the next thread.</h2><p>Generate new ideas to expand this collection, or step back and see what connects.</p><p class="ai-note">' + (registered ? 'AI works with this collection’s content and saves generated ideas only to this collection.' : 'AI actions are available to registered accounts.') + '</p></div><div class="ai-action-stack"><button class="button button-primary" data-action="generate-ideas" data-id="' + esc(id) + '" ' + (!registered || !state.aiAvailable || state.aiBusy ? 'disabled' : '') + '>✧ Generate ideas</button><button class="button button-secondary" data-action="summarize" data-id="' + esc(id) + '" ' + (!registered || !state.aiAvailable || state.aiBusy || !ideas.length ? 'disabled' : '') + '>Summarise collection</button></div></section><section id="collection-ai-result" class="ai-output" hidden aria-live="polite"></section>';
}
function renderIdea(id) {
  const idea = ideaById(id);
  if (!idea) { page.innerHTML = '<section class="not-found"><h1>Idea not found</h1><p>It may have been deleted or moved.</p><a class="button button-primary" href="#/">Back home</a></section>'; return; }
  const collection = collectionById(idea.collection_id);
  const registered = Boolean(state.user && state.user.isAnonymous === false);
  page.innerHTML = breadcrumbs([{label:"Home",href:"#/"},{type:"COLLECTION",label:collection?.name || "Collection",href:collection ? "#/collections/" + encodeURIComponent(collection.id) : "#/"},{type:"IDEA",label:idea.title}]) +
    '<section class="resource-hero"><div class="resource-icon idea-detail-icon">✳</div><div class="resource-title"><p class="eyebrow">IDEA</p><h1>' + esc(idea.title) + '</h1><p>' + (collection ? 'In ' + esc(collection.name) + ' · ' : '') + 'Planted ' + new Date(idea.created_at).toLocaleDateString() + '</p></div><div class="resource-actions"><button class="button button-quiet danger-text" data-action="delete-idea" data-id="' + esc(id) + '">Delete idea</button></div></section>' +
    '<section class="idea-detail">' + ideaComposer({ editing: true, idea }) + '</section>' +
    '<section class="idea-ai-panel"><div class="idea-ai-heading"><p class="eyebrow">DEVELOP THE THOUGHT</p><h2>Where could this go?</h2><p>Use AI as a creative collaborator. Your original idea stays untouched until you apply an improvement.</p></div><div class="ai-action-row"><button class="button button-primary" data-action="improve" data-id="' + esc(id) + '" ' + (!registered || !state.aiAvailable || state.aiBusy ? 'disabled' : '') + '>✧ Improve idea</button><button class="button button-secondary" data-action="explore" data-id="' + esc(id) + '" ' + (!registered || !state.aiAvailable || state.aiBusy ? 'disabled' : '') + '>Explore directions</button></div><p class="ai-note">' + (registered ? 'AI suggestions are generated on demand and are not stored as conversation history.' : 'AI actions are available to registered accounts.') + '</p></section><section id="idea-ai-result" class="ai-output" hidden aria-live="polite"></section>';
}
function aiLoadingMarkup(label = "AI WORKING") {
  return '<div class="ai-output-head"><span class="eyebrow">' + esc(label) + '</span><span class="loading-dots">Thinking…</span></div><div class="ai-loading-bar" aria-hidden="true"><span></span></div>';
}
function render() {
  renderNavigation();
  const current = route();
  if (current.name === "collection") renderCollection(current.id);
  else if (current.name === "idea") renderIdea(current.id);
  else renderHome();
  bindIdeaForms();
}
function bindIdeaForms() {
  const createForm = $("#idea-create-form", page);
  const editForm = $("#idea-edit-form", page);
  if (createForm && createForm.dataset.submitBound !== "true") {
    createForm.addEventListener("submit", createIdea);
    createForm.dataset.submitBound = "true";
  }
  if (editForm && editForm.dataset.submitBound !== "true") {
    editForm.addEventListener("submit", saveIdea);
    editForm.dataset.submitBound = "true";
  }
}
async function loadGarden({ throwOnError = false } = {}) {
  if (!state.user) { state.garden = { collections: [], ideas: [], tags: [], links: [] }; render(); return; }
  try { state.garden = await api("/api/garden"); render(); }
  catch (error) { showStatus(error.message, true); if (throwOnError) throw error; }
}
async function refreshAIStatus() {
  state.aiAvailable = false;
  state.aiStatusMessage = "Checking AI availability…";
  if (!state.user || state.user.isAnonymous !== false) return;
  try {
    state.aiAvailable = (await api("/api/ai/status")).available === true;
    state.aiStatusMessage = state.aiAvailable
      ? ""
      : "AI is currently unavailable in this environment.";
  } catch (error) {
    state.aiAvailable = false;
    state.aiStatusMessage = error.gateRedirect || error.authRedirect
      ? ""
      : "AI availability could not be checked. Refresh the page to try again.";
  }
}
function clearIdentityReconnectMarker() {
  const currentUrl = new URL(location.href);
  if (!currentUrl.searchParams.has(identityReconnectParam)) return;
  currentUrl.searchParams.delete(identityReconnectParam);
  history.replaceState(history.state, "", currentUrl.pathname + currentUrl.search + currentUrl.hash);
}
function reconnectExpiredIdentity() {
  const returnUrl = new URL(location.href);
  if (returnUrl.searchParams.get(identityReconnectParam) === "1") {
    clearIdentityReconnectMarker();
    showStatus("Your shared identity could not be restored. Please sign in again.", true);
    return false;
  }
  returnUrl.searchParams.set(identityReconnectParam, "1");
  state.identityRedirecting = true;
  location.assign(state.identity.getAuthUrl({ mode: "login", returnTo: returnUrl.href }));
  return true;
}
async function refreshIdentity() {
  if (!state.identity || state.identityRefreshing) return;
  state.identityRefreshing = true;
  try {
    const result = await state.identity.getSession();
    if (result.expired) {
      state.user = null;
      updateIdentityUI();
      if (reconnectExpiredIdentity()) return;
      render();
      return;
    }
    clearIdentityReconnectMarker();
    state.user = result.user || null;
    updateIdentityUI();
    await loadGarden();
    await refreshAIStatus();
    render();
  } catch (error) {
    if (error.gateRedirect || error.authRedirect) return;
    $("#identity-state").textContent = "Identity service unavailable";
    $("#identity-message").textContent = "Your identity could not be checked. Retry login or refresh the page.";
    showStatus(error.message, true);
  } finally {
    state.identityRefreshing = false;
    if (!state.gateRedirecting && !state.identityRedirecting && state.user) await resumePendingMutation();
    else if (!state.gateRedirecting && !state.identityRedirecting) {
      try { if (sessionStorage.getItem(pendingMutationKey)) showStatus("Sign in to finish the change that was interrupted by the security check.", true); } catch {}
    }
  }
}
function openIdentity(mode) { if (state.identity) location.assign(state.identity.getAuthUrl({ mode, returnTo: location.href })); }
function confirmAction({ title, message, confirmLabel = "Delete" }) {
  $("#confirm-title").textContent = title;
  $("#confirm-message").textContent = message;
  $("#confirm-accept").textContent = confirmLabel;
  confirmDialog.dataset.confirmLabel = confirmLabel;
  setConfirmationBusy(false);
  confirmDialog.showModal();
  return new Promise(resolve => { state.confirmResolve = resolve; });
}
function finishConfirmation(accepted) {
  const resolve = state.confirmResolve;
  state.confirmResolve = null;
  if (!accepted && confirmDialog.open) confirmDialog.close();
  if (resolve) resolve(accepted);
}
function setConfirmationBusy(busy, label = "Deleting…") {
  const accept = $("#confirm-accept");
  const cancel = $('[data-action="cancel-confirm"]', confirmDialog);
  accept.disabled = busy;
  cancel.disabled = busy;
  accept.innerHTML = busy ? '<span class="button-spinner" aria-hidden="true"></span> ' + label : confirmDialog.dataset.confirmLabel || "Delete";
}
function closeConfirmation() {
  confirmDialog.close();
  setConfirmationBusy(false);
}
function openDialog({ title, label = "Name", value = "", action, id = null }) {
  $("#dialog-title").textContent = title;
  $("#dialog-eyebrow").textContent = action.includes("idea") ? "IDEA" : "COLLECTION";
  $("#dialog-name-label").textContent = label;
  dialogName.maxLength = action.includes("idea") ? 120 : 80;
  dialogName.value = value;
  dialogError.textContent = "";
  state.dialogAction = { action, id };
  dialog.showModal();
  dialogName.focus();
}
async function submitDialog(event) {
  event.preventDefault();
  const name = dialogName.value.trim();
  if (!name || !state.dialogAction) return;
  const { action, id } = state.dialogAction;
  const submit = $('button[type="submit"]', dialogForm);
  const cancel = $('[data-action="close-dialog"]', dialogForm);
  const originalLabel = submit.textContent;
  submit.disabled = true;
  cancel.disabled = true;
  submit.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Saving…';
  try {
    let created;
    if (action === "create-collection") created = await api("/api/garden/collections", { method: "POST", body: JSON.stringify({ name }) });
    if (action === "rename-collection") await api("/api/garden/collections/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ name }) });
    await loadGarden({ throwOnError: true });
    dialog.close();
    if (action === "create-collection" && created?.collection?.id) location.hash = "#/collections/" + encodeURIComponent(created.collection.id);
    showStatus(action === "create-collection" ? "Collection created." : "Collection renamed.");
  } catch (error) {
    if (!error.gateRedirect) {
      dialog.close();
      showStatus(error.message, true);
    }
  } finally {
    submit.disabled = false;
    cancel.disabled = false;
    submit.textContent = originalLabel;
  }
}
async function deleteCollection(id) {
  const collection = collectionById(id);
  if (!collection) return;
  const count = ideasFor(id).length;
  const accepted = await confirmAction({
    title: "Delete this collection?",
    message: '"' + collection.name + '" and its ' + count + (count === 1 ? ' idea' : ' ideas') + ' will be permanently deleted. This action cannot be undone.',
    confirmLabel: "Delete collection"
  });
  if (!accepted) return;
  setConfirmationBusy(true, "Deleting…");
  try {
    await api("/api/garden/collections/" + encodeURIComponent(id), { method: "DELETE" });
    location.hash = "#/";
    await loadGarden({ throwOnError: true });
    closeConfirmation();
    showStatus("Collection deleted.");
  } catch (error) {
    closeConfirmation();
    if (!error.gateRedirect) showStatus(error.message, true);
  }
}
function submittedForm(event, selector) {
  const candidates = [
    event.submitter?.form,
    event.currentTarget,
    event.target?.form,
    event.target?.closest?.(selector),
    document.querySelector(selector)
  ];
  return candidates.find(candidate => candidate instanceof HTMLFormElement && candidate.matches(selector)) || null;
}
async function createIdea(event) {
  event.preventDefault();
  const form = submittedForm(event, "#idea-create-form");
  if (!form) {
    showStatus("The idea form could not be found. Refresh the page and try again.", true);
    return;
  }
  const collectionId = route().id;
  const values = new FormData(form);
  const title = String(values.get("title") || "").trim();
  if (!title || !collectionById(collectionId)) return;
  const submit = $('button[type="submit"]', form);
  const originalLabel = submit.textContent;
  submit.disabled = true; submit.setAttribute("aria-busy", "true");
  submit.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Planting…';
  try {
    await api("/api/garden/ideas", { method: "POST", body: JSON.stringify({ title, note: String(values.get("note") || "").trim(), collectionId, tags: String(values.get("tags") || "").split(",").map(tag => tag.trim()).filter(Boolean) }) });
    await loadGarden({ throwOnError: true }); showStatus("Idea planted successfully.");
  } catch (error) { if (!error.gateRedirect) { const message = $("#tag-status", form); if (message) message.textContent = error.message; showStatus(error.message, true); } }
  finally { if (submit.isConnected) { submit.disabled = false; submit.removeAttribute("aria-busy"); submit.textContent = originalLabel; } }
}
async function suggestTags(button) {
  const form = button.closest("#idea-create-form, #idea-edit-form");
  const editing = form.id === "idea-edit-form";
  const title = $(editing ? "#edit-title" : "#new-idea-title", form).value.trim();
  const note = $(editing ? "#edit-note" : "#new-idea-note", form).value.trim();
  const message = $("#tag-status", form);
  const suggestions = $("#tag-suggestions", form);
  if (!title && !note) { message.textContent = "Add a title or note first."; return; }
  button.disabled = true;
  message.textContent = "Finding useful tags…";
  suggestions.replaceChildren();
  try {
    const result = await api("/api/ideas/tags", { method: "POST", body: JSON.stringify({ title, note }) });
    for (const tag of result.tags) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "tag-pill tag-suggestion";
      chip.textContent = "#" + tag;
      chip.addEventListener("click", () => {
        const input = $("#"+(form.id === "idea-edit-form" ? "edit-idea-tags" : "new-idea-tags"), form);
        const values = new Set(input.value.split(",").map(value => value.trim()).filter(Boolean));
        values.add(tag);
        input.value = [...values].join(", ");
      });
      suggestions.append(chip);
    }
    message.textContent = result.tags.length ? "Choose a suggestion to add it to this idea." : "No suggestions found.";
  } catch (error) { message.textContent = error.message; }
  finally { button.disabled = false; }
}
async function saveIdea(event) {
  event.preventDefault();
  const id = route().id;
  const form = submittedForm(event, "#idea-edit-form");
  if (!form) {
    showStatus("The idea editor could not be found. Refresh the page and try again.", true);
    return;
  }
  const values = new FormData(form);
  const saveStatus = $("#idea-save-status");
  const submit = $('button[type="submit"]', form);
  const originalLabel = submit.textContent;
  submit.disabled = true; submit.setAttribute("aria-busy", "true");
  submit.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Saving…';
  saveStatus.textContent = "Saving your changes…";
  try {
    await api("/api/garden/ideas/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ title: String(values.get("title") || "").trim(), note: String(values.get("note") || "").trim(), tags: String(values.get("tags") || "").split(",").map(tag => tag.trim()).filter(Boolean) }) });
    await loadGarden({ throwOnError: true }); showStatus("Idea changes saved.");
    if (route().name === "idea" && route().id === id) render();
  } catch (error) { if (!error.gateRedirect) { saveStatus.textContent = error.message; showStatus(error.message, true); } }
  finally { if (submit.isConnected) { submit.disabled = false; submit.removeAttribute("aria-busy"); submit.textContent = originalLabel; } }
}
async function deleteIdea(id) {
  const idea = ideaById(id);
  if (!idea) return;
  const accepted = await confirmAction({
    title: "Delete this idea?",
    message: '"' + idea.title + '" will be permanently deleted. This action cannot be undone.',
    confirmLabel: "Delete idea"
  });
  if (!accepted) return;
  setConfirmationBusy(true, "Deleting…");
  try {
    await api("/api/garden/ideas/" + encodeURIComponent(id), { method: "DELETE" });
    location.hash = "#/collections/" + encodeURIComponent(idea.collection_id);
    await loadGarden({ throwOnError: true });
    closeConfirmation();
    showStatus("Idea deleted.");
  } catch (error) {
    closeConfirmation();
    if (!error.gateRedirect) showStatus(error.message, true);
  }
}
async function runAI(action, id) {
  if (!state.aiAvailable || state.aiBusy) return;
  state.aiBusy = true;
  render();
  const current = route();
  const output = current.name === "idea" ? $("#idea-ai-result") : $("#collection-ai-result");
  if (!output) { state.aiBusy = false; return; }
  output.hidden = false;
  output.innerHTML = aiLoadingMarkup();
  let actionCompleted = false;
  try {
    let result;
    if (action === "summarize") result = await api("/api/ai/collections/" + encodeURIComponent(id) + "/summary", { method: "POST" });
    else if (action === "generate-ideas") result = await api("/api/ai/collections/" + encodeURIComponent(id) + "/ideas", { method: "POST" });
    else result = await api("/api/ai/ideas/" + encodeURIComponent(id) + "/" + action, { method: "POST" });
    actionCompleted = true;
    if (action === "generate-ideas") {
      await loadGarden({ throwOnError: true });
      const refreshedOutput = $("#collection-ai-result");
      if (refreshedOutput) {
        refreshedOutput.hidden = false;
        refreshedOutput.innerHTML = '<div class="ai-output-head"><span class="eyebrow">NEW IDEAS PLANTED</span><span class="result-count">' + result.ideas.length + ' ideas</span></div><p>Added ' + result.ideas.length + ' new ideas to this collection. Open any one to continue developing it.</p><div class="generated-ideas">' + result.ideas.map(idea => '<a href="#/ideas/' + encodeURIComponent(idea.id) + '">' + esc(idea.title) + '<span>→</span></a>').join("") + '</div>';
      }
    } else {
      const heading = action === "summarize" ? "A view of the whole collection" : action === "improve" ? "A clearer version to consider" : "Directions worth exploring";
      state.pendingAI = action === "improve" ? { id, text: result.text } : null;
      output.innerHTML = '<div class="ai-output-head"><span class="eyebrow">' + esc(heading.toUpperCase()) + '</span><button class="text-action" data-action="dismiss-ai">Dismiss</button></div><div class="ai-output-text">' + esc(result.text).replace(/\n/g,"<br>") + '</div>' + (action === "improve" ? '<button class="button button-primary apply-ai" data-action="apply-ai">Apply improved note</button>' : '') + (result.includedIdeas ? '<p class="ai-note">Based on ' + result.includedIdeas + ' recent ideas.</p>' : '');
    }
  } catch (error) {
    if (action === "generate-ideas" && actionCompleted) {
      output.innerHTML = '<div class="ai-output-head"><span class="eyebrow">IDEAS CREATED</span></div><p>The ideas were saved, but the collection could not be refreshed. Reload the page before generating more ideas.</p>';
    } else {
      output.innerHTML = '<div class="ai-output-head"><span class="eyebrow">AI COULDN’T COMPLETE THIS</span></div><p>' + esc(error.message) + '</p><button class="button button-secondary" data-action="retry-ai" data-id="' + esc(id) + '" data-kind="' + esc(action) + '">Try again</button>';
    }
  } finally {
    state.aiBusy = false;
    page.querySelectorAll('[data-action="improve"],[data-action="explore"],[data-action="summarize"],[data-action="generate-ideas"]').forEach(button => { button.disabled = !state.aiAvailable; });
  }
}
async function applyAI(button) {
  if (!state.pendingAI || button.disabled) return;
  const originalLabel = button.textContent;
  button.disabled = true;
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Applying…';
  let applied = false;
  try {
    await api("/api/garden/ideas/" + encodeURIComponent(state.pendingAI.id), { method: "PATCH", body: JSON.stringify({ note: state.pendingAI.text }) });
    applied = true;
    state.pendingAI = null;
    await loadGarden({ throwOnError: true });
    showStatus("The improved note has been applied.");
  } catch (error) {
    showStatus(applied ? "The improved note was saved, but the workspace could not refresh. Reload the page to see the update." : error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}
async function discoverTopics() {
  if (!state.aiAvailable || state.aiBusy) return;
  state.aiBusy = true;
  const discoverButton = page.querySelector('[data-action="discover-topics"]');
  if (discoverButton) {
    discoverButton.disabled = true;
    discoverButton.setAttribute("aria-busy", "true");
    discoverButton.textContent = "Finding topics…";
  }
  let results = $("#topic-results");
  if (results) {
    results.hidden = false;
    results.innerHTML = aiLoadingMarkup("FINDING FRESH DIRECTIONS");
  }
  try {
    const result = await api("/api/ai/topics", { method: "POST" });
    results = $("#topic-results");
    if (!results) return;
    results.hidden = false;
    results.innerHTML = '<div class="section-heading"><div><p class="eyebrow">SIX NEW PATHS</p><h2>What catches your curiosity?</h2><p>Choose a direction to create a collection and five starter ideas.</p></div></div><div class="topic-grid">' + result.topics.map((topic,index) => '<article class="topic-card"><span class="topic-index">0' + (index+1) + '</span><h3>' + esc(topic.title) + '</h3><p>' + esc(topic.description) + '</p><button class="button button-secondary" data-action="build-topic" data-title="' + esc(topic.title) + '" data-description="' + esc(topic.description) + '">Build this garden →</button></article>').join("") + '</div>';
  } catch (error) {
    results = $("#topic-results");
    if (results) {
      results.hidden = false;
      results.innerHTML = '<div class="ai-output-head"><span class="eyebrow">AI COULDN’T COMPLETE THIS</span></div><p>' + esc(error.message) + '</p><button class="button button-secondary" data-action="discover-topics">Try again</button>';
    }
  } finally {
    state.aiBusy = false;
    const currentButton = page.querySelector('[data-action="discover-topics"]');
    if (currentButton) {
      currentButton.disabled = !state.aiAvailable;
      currentButton.removeAttribute("aria-busy");
      currentButton.innerHTML = 'Discover topics <span>→</span>';
    }
  }
}
async function buildTopic(button) {
  const topic = { title: button.dataset.title, description: button.dataset.description };
  button.disabled = true;
  button.textContent = "Building…";
  let created = false;
  try {
    const result = await api("/api/ai/topics/build", { method: "POST", body: JSON.stringify({ topic }) });
    created = true;
    await loadGarden({ throwOnError: true });
    location.hash = "#/collections/" + encodeURIComponent(result.collection.id);
    showStatus("Created " + result.collection.name + " with " + result.ideas.length + " starter ideas.");
  } catch (error) {
    if (created) {
      button.textContent = "Garden created";
      showStatus("The starter garden was created, but the workspace could not refresh. Reload the page before trying again.", true);
    } else {
      button.disabled = false;
      button.textContent = "Build this garden →";
      showStatus(error.message, true);
    }
  }
}
async function handleAction(button) {
  const { action, id } = button.dataset;
  if (action === "new-collection") openDialog({ title: "Create a collection", action: "create-collection" });
  if (action === "rename-collection") { const item = collectionById(id); if (item) openDialog({ title: "Rename collection", value: item.name, action, id }); }
  if (action === "delete-collection") await deleteCollection(id);
  if (action === "delete-idea") await deleteIdea(id);
  if (action === "suggest-tags") await suggestTags(button);
  if (action === "discover-topics") await discoverTopics();
  if (action === "build-topic") await buildTopic(button);
  if (["improve","explore","summarize","generate-ideas"].includes(action)) await runAI(action,id);
  if (action === "apply-ai") await applyAI(button);
  if (action === "dismiss-ai") { const output = button.closest(".ai-output"); output.hidden = true; state.pendingAI = null; }
  if (action === "retry-ai") await runAI(button.dataset.kind,id);
  if (action === "close-dialog" && !dialogForm.querySelector('button[type="submit"]').disabled) dialog.close();
  if (action === "cancel-confirm" && !$("#confirm-accept").disabled) finishConfirmation(false);
  if (action === "accept-confirm" && !$("#confirm-accept").disabled) finishConfirmation(true);
}
page.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (button) handleAction(button);
});
dialogForm.addEventListener("submit", submitDialog);
dialog.addEventListener("click", event => { if (event.target === dialog && !dialogForm.querySelector('button[type="submit"]').disabled) dialog.close(); });
confirmDialog.addEventListener("click", event => { if (event.target === confirmDialog && !$("#confirm-accept").disabled) finishConfirmation(false); });
confirmDialog.addEventListener("cancel", event => { event.preventDefault(); if (!$("#confirm-accept").disabled) finishConfirmation(false); });
window.addEventListener("hashchange", () => { status.hidden = true; window.scrollTo({ top: 0, left: 0, behavior: "instant" }); render(); });
document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (button && !page.contains(button)) handleAction(button);
});
$("#continue-guest").addEventListener("click", () => openIdentity("anonymous"));
$("#create-account").addEventListener("click", () => openIdentity("signup"));
$("#login-account").addEventListener("click", () => openIdentity("login"));
$("#upgrade-identity").addEventListener("click", () => openIdentity("upgrade"));
$("#manage-identity").addEventListener("click", () => openIdentity("account"));
$("#sign-out-identity").addEventListener("click", () => state.identity && location.assign(state.identity.getLogoutUrl(location.href)));
if (publicConfig.identityHubUrl) {
  state.identity = createIdentityClient({
    identityHubUrl: publicConfig.identityHubUrl,
    fetcher: async (path, options) => {
      const response = await fetch(path, { ...options, credentials: "same-origin" });
      if (response.status === 403) {
        const result = await response.clone().json().catch(() => null);
        if (result?.error === "Turnstile verification required.") throw redirectForGate(path, options);
      }
      return response;
    }
  });
  refreshIdentity();
  window.addEventListener("focus", refreshIdentity);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshIdentity(); });

} else {
  $("#identity-state").textContent = "Identity service not configured";
  $("#identity-message").textContent = "The shared identity service is not configured for this deployment.";
  render();
}
