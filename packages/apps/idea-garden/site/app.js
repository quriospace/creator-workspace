import { createIdentityClient } from "@creator-workspace/capability-identity";
import publicConfig from "./config.js";

const form = document.querySelector("#idea-form");
const titleInput = document.querySelector("#idea-title");
const noteInput = document.querySelector("#idea-note");
const tagInput = document.querySelector("#idea-tags");
const list = document.querySelector("#idea-list");
const count = document.querySelector("#idea-count");
const empty = document.querySelector("#empty-state");
const suggestButton = document.querySelector("#suggest-tags");
const tagSuggestions = document.querySelector("#tag-suggestions");
const tagStatus = document.querySelector("#tag-status");
const identityStatus = document.querySelector("#identity-state");
const identityActions = document.querySelector("#identity-actions");
const identityAccountActions = document.querySelector("#identity-account-actions");
const identityMessage = document.querySelector("#identity-message");
const identityUser = document.querySelector("#identity-user");
const collectionSelect = document.querySelector("#idea-collection");
const collectionForm = document.querySelector("#collection-form");
const collectionInput = document.querySelector("#collection-name");
const collectionList = document.querySelector("#collection-list");
const searchInput = document.querySelector("#idea-search");
const gardenFilter = document.querySelector("#garden-filter");
const gardenSort = document.querySelector("#garden-sort");
const gardenTotal = document.querySelector("#garden-total");
const editor = document.querySelector("#idea-editor");
const editorForm = document.querySelector("#idea-editor-form");
const editTitleInput = document.querySelector("#edit-idea-title");
const editNoteInput = document.querySelector("#edit-idea-note");
const editorStatus = document.querySelector("#editor-status");
let editingIdeaId = null;
const dataStatus = document.querySelector("#data-status");
const aiPanel = document.querySelector("#ai-panel");
const aiGuestHint = document.querySelector("#ai-guest-hint");
const aiAvailability = document.querySelector("#ai-availability");
const aiCollectionSelect = document.querySelector("#ai-collection");
const aiSummarizeButton = document.querySelector("#ai-summarize");
const aiDiscoverButton = document.querySelector("#ai-discover");
const aiTopicStatus = document.querySelector("#ai-topic-status");
const aiTopics = document.querySelector("#ai-topics");
const aiResult = document.querySelector("#ai-result");
const aiResultHeading = document.querySelector("#ai-result-heading");
const aiResultText = document.querySelector("#ai-result-text");
const aiApplyButton = document.querySelector("#ai-apply");
const aiDismissButton = document.querySelector("#ai-dismiss");

let identity;
let user = null;
let garden = { collections: [], ideas: [], tags: [], links: [] };
let busy = false;
let canUseAI = false;
let aiAvailable = false;
let aiBusy = false;
let pendingAIApplication = null;

function showStatus(message, error = false) {
  dataStatus.textContent = message;
  dataStatus.dataset.kind = error ? "error" : "status";
}
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    headers: { ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) }
  });
  if (response.status === 204) return null;
  let result;
  try {
    result = await response.json();
  } catch {
    if (!response.ok) throw new Error("The server returned HTTP " + response.status + " for this request. Please try again.");
    throw new Error("The server returned an unreadable response. Please try again.");
  }
  if (!response.ok) throw new Error(result.error || ("The garden request failed (HTTP " + response.status + ")."));
  return result;
}
function renderCollections() {
  const selectedCollectionId = collectionSelect.value;
  const selectedAICollectionId = aiCollectionSelect.value;
  collectionSelect.replaceChildren();
  aiCollectionSelect.replaceChildren();
  collectionList.replaceChildren();
  const filterValue = gardenFilter.value || "all";
  gardenFilter.replaceChildren();
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "All collections";
  gardenFilter.append(allOption);
  for (const collection of garden.collections) {
    const filterOption = document.createElement("option");
    filterOption.value = collection.id;
    filterOption.textContent = collection.name;
    gardenFilter.append(filterOption);
    const option = document.createElement("option");
    option.value = collection.id;
    option.textContent = collection.name;
    collectionSelect.append(option);
    aiCollectionSelect.append(option.cloneNode(true));

    const row = document.createElement("div");
    row.className = "collection-row";
    const details = document.createElement("div");
    details.className = "collection-details";
    const name = document.createElement("strong");
    name.textContent = collection.name;
    const ideaCount = garden.ideas.filter(idea => idea.collection_id === collection.id).length;
    const countLabel = document.createElement("small");
    countLabel.textContent = ideaCount + (ideaCount === 1 ? " idea" : " ideas");
    details.append(name, countLabel);
    const actions = document.createElement("div");
    actions.className = "collection-actions";
    const rename = document.createElement("button");
    rename.type = "button";
    rename.className = "text-button";
    rename.textContent = "Rename";
    rename.disabled = busy;
    rename.addEventListener("click", () => editCollection(collection));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-button";
    remove.textContent = "Delete";
    remove.disabled = busy;
    remove.addEventListener("click", () => removeCollection(collection));
    actions.append(rename, remove);
    row.append(details, actions);
    collectionList.append(row);
  }
  if (garden.collections.some(item => item.id === selectedCollectionId)) collectionSelect.value = selectedCollectionId;
  if (garden.collections.some(item => item.id === selectedAICollectionId)) aiCollectionSelect.value = selectedAICollectionId;
  if (garden.collections.some(item => item.id === filterValue)) gardenFilter.value = filterValue;
  form.querySelector("button[type=submit]").disabled = !garden.collections.length || busy;
  aiSummarizeButton.disabled = !canUseAI || !aiAvailable || !garden.collections.length || aiBusy;
  aiDiscoverButton.disabled = !canUseAI || !aiAvailable || aiBusy;
}
function renderGarden() {
  renderCollections();
  list.replaceChildren();
  const collections = new Map(garden.collections.map(item => [item.id, item.name]));
  const search = searchInput.value.trim().toLowerCase();
  const selectedCollection = gardenFilter.value;
  const visibleIdeas = garden.ideas.filter(idea => {
    const matchesCollection = selectedCollection === "all" || idea.collection_id === selectedCollection;
    const ideaTags = garden.links.filter(link => link.idea_id === idea.id).map(link => garden.tags.find(tag => tag.id === link.tag_id)?.name || "");
    const matchesSearch = !search || [idea.title, idea.note, ...ideaTags].join(" ").toLowerCase().includes(search);
    return matchesCollection && matchesSearch;
  });
  const sortMode = gardenSort.value;
  visibleIdeas.sort((a, b) => sortMode === "oldest" ? new Date(a.created_at) - new Date(b.created_at) : sortMode === "title" ? a.title.localeCompare(b.title) : new Date(b.created_at) - new Date(a.created_at));
  count.textContent = garden.ideas.length + (garden.ideas.length === 1 ? " idea" : " ideas");
  gardenTotal.textContent = visibleIdeas.length === garden.ideas.length ? count.textContent : visibleIdeas.length + " of " + count.textContent;
  empty.hidden = visibleIdeas.length > 0;
  empty.querySelector("h3").textContent = garden.ideas.length ? "No ideas match this view." : "Your garden is ready for its first seed.";
  empty.querySelector("p").textContent = garden.ideas.length ? "Try another search or choose a different collection." : "Add an idea above, or create a collection to give your thoughts a home.";
  const tags = new Map(garden.tags.map(item => [item.id, item.name]));
  const links = new Map();
  for (const link of garden.links) {
    const values = links.get(link.idea_id) || [];
    values.push(tags.get(link.tag_id));
    links.set(link.idea_id, values);
  }
  for (const idea of visibleIdeas) {
    const article = document.createElement("article");
    article.className = "idea-card";
    const heading = document.createElement("h3");
    heading.textContent = idea.title;
    const collection = document.createElement("p");
    collection.className = "idea-collection";
    collection.textContent = collections.get(idea.collection_id) || "Unsorted";
    article.append(heading, collection);
    if (idea.note) {
      const note = document.createElement("p");
      note.textContent = idea.note;
      article.append(note);
    }
    const chips = document.createElement("div");
    chips.className = "tag-suggestions";
    for (const name of (links.get(idea.id) || []).filter(Boolean)) {
      const chip = document.createElement("span");
      chip.className = "tag-chip";
      chip.textContent = name;
      chips.append(chip);
    }
    if (chips.childElementCount) article.append(chips);
    const footer = document.createElement("div");
    footer.className = "idea-footer";
    const date = document.createElement("small");
    date.textContent = "Planted " + new Date(idea.created_at).toLocaleDateString();
    const actions = document.createElement("div");
    actions.className = "idea-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "text-button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => editIdea(idea));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-button";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => removeIdea(idea.id));
    actions.append(edit, remove);
    if (canUseAI) {
      const improve = document.createElement("button");
      improve.type = "button";
      improve.className = "text-button ai-action";
      improve.textContent = "Improve";
      improve.disabled = !aiAvailable || aiBusy;
      improve.addEventListener("click", () => runAIForIdea("improve", idea.id));
      const explore = document.createElement("button");
      explore.type = "button";
      explore.className = "text-button ai-action";
      explore.textContent = "Explore";
      explore.disabled = !aiAvailable || aiBusy;
      explore.addEventListener("click", () => runAIForIdea("explore", idea.id));
      actions.append(improve, explore);
    }
    footer.append(date, actions);
    article.append(footer);
    list.append(article);
  }
}
async function loadGarden() {
  if (!user) {
    garden = { collections: [], ideas: [], tags: [], links: [] };
    renderGarden();
    showStatus("Continue as guest or sign in to save and sync garden data.");
    return;
  }
  try {
    garden = await api("/api/garden");
    renderGarden();
    showStatus("Your collections, ideas and tags are saved to your account.");
  } catch (error) {
    showStatus(error.message, true);
  }
}

function updateAIIdentityState() {
  canUseAI = Boolean(user && user.isAnonymous === false);
  aiPanel.hidden = !canUseAI;
  aiGuestHint.hidden = canUseAI;
  if (!canUseAI) {
    aiAvailable = false;
    aiBusy = false;
    pendingAIApplication = null;
    aiResult.hidden = true;
    aiTopics.replaceChildren();
    aiTopicStatus.textContent = "AI topic discovery is available to registered accounts.";
    return;
  }
  aiAvailability.textContent = "Checking availability…";
  renderCollections();
  renderGarden();
}
async function refreshAIStatus() {
  if (!canUseAI) return;
  try {
    const status = await api("/api/ai/status");
    aiAvailable = status.available === true;
    aiAvailability.textContent = aiAvailable ? "Ready" : "AI is disabled in this environment";
  } catch (error) {
    aiAvailable = false;
    aiAvailability.textContent = error.message || "AI is unavailable";
  }
  renderCollections();
  renderGarden();
}
async function requestAI(path, heading, applyIdeaId = null) {
  if (!canUseAI || !aiAvailable || aiBusy) return;
  aiBusy = true;
  pendingAIApplication = null;
  aiResult.hidden = false;
  aiResultHeading.textContent = heading;
  aiResultText.textContent = "Thinking through your ideas…";
  aiApplyButton.hidden = true;
  renderCollections();
  renderGarden();
  try {
    const result = await api(path, { method: "POST" });
    aiResultText.textContent = result.text;
    if (applyIdeaId) {
      pendingAIApplication = { ideaId: applyIdeaId, text: result.text };
      aiApplyButton.hidden = false;
    }
  } catch (error) {
    aiResultText.textContent = error.message || "AI is temporarily unavailable. Please try again.";
  } finally {
    aiBusy = false;
    renderCollections();
    renderGarden();
  }
}
async function discoverTopics() {
  if (!canUseAI || !aiAvailable || aiBusy) return;
  aiBusy = true;
  aiTopics.replaceChildren();
  aiTopicStatus.textContent = "Finding a fresh set of topics…";
  renderCollections();
  try {
    const result = await api("/api/ai/topics", { method: "POST" });
    for (const topic of result.topics) {
      const card = document.createElement("article");
      card.className = "ai-topic-card";
      const heading = document.createElement("h4");
      heading.textContent = topic.title;
      const description = document.createElement("p");
      description.textContent = topic.description;
      const choose = document.createElement("button");
      choose.type = "button";
      choose.textContent = "Build this garden";
      choose.addEventListener("click", () => buildTopicGarden(topic));
      card.append(heading, description, choose);
      aiTopics.append(card);
    }
    aiTopicStatus.textContent = "Choose a topic to generate and save its collection and five starter ideas.";
  } catch (error) {
    aiTopicStatus.textContent = error.message || "Topics could not be generated. Please try again.";
  } finally {
    aiBusy = false;
    renderCollections();
    renderGarden();
  }
}
async function buildTopicGarden(topic) {
  if (!canUseAI || !aiAvailable || aiBusy) return;
  aiBusy = true;
  aiTopicStatus.textContent = "Building a collection and five starter ideas about " + topic.title + "…";
  for (const button of aiTopics.querySelectorAll("button")) button.disabled = true;
  renderCollections();
  try {
    const result = await api("/api/ai/topics/build", { method: "POST", body: JSON.stringify({ topic }) });
    garden = await api("/api/garden");
    renderGarden();
    aiCollectionSelect.value = result.collection.id;
    aiTopicStatus.textContent = "Created “" + result.collection.name + "” with " + result.ideas.length + " starter ideas. Try Explore, Improve or Summarize below.";
    showStatus("AI created a new collection and " + result.ideas.length + " ideas in your garden.");
  } catch (error) {
    aiTopicStatus.textContent = error.message || "The starter garden could not be created. Please try again.";
  } finally {
    aiBusy = false;
    for (const button of aiTopics.querySelectorAll("button")) button.disabled = false;
    renderCollections();
    renderGarden();
  }
}
function runAIForIdea(action, ideaId) {
  const heading = action === "improve" ? "Improved idea description" : "New directions to explore";
  return requestAI("/api/ai/ideas/" + encodeURIComponent(ideaId) + "/" + action, heading, action === "improve" ? ideaId : null);
}
async function applyAISuggestion() {
  if (!pendingAIApplication || aiBusy) return;
  aiBusy = true;
  aiApplyButton.disabled = true;
  try {
    await api("/api/garden/ideas/" + encodeURIComponent(pendingAIApplication.ideaId), {
      method: "PATCH",
      body: JSON.stringify({ note: pendingAIApplication.text })
    });
    garden = await api("/api/garden");
    renderGarden();
    aiResultText.textContent = "Suggestion applied to your idea.";
    pendingAIApplication = null;
    aiApplyButton.hidden = true;
  } catch (error) {
    aiResultText.textContent = error.message || "The suggestion could not be applied.";
  } finally {
    aiBusy = false;
    aiApplyButton.disabled = false;
    renderGarden();
  }
}
async function refreshIdentity() {
  if (!identity) return;
  try {
    const result = await identity.getSession();
    if (result.expired) {
      identityStatus.textContent = "Identity session expired";
      identityMessage.textContent = "Sign in again to access your saved garden.";
      user = null;
    } else {
      user = result.user || null;
      identityUser.textContent = user ? (user.displayName || user.email || (user.isAnonymous ? "Guest identity" : "Workspace account")) : "";
      identityStatus.textContent = user ? (user.isAnonymous ? "Guest identity active" : "Shared identity active") : "No identity connected";
      identityActions.hidden = Boolean(user);
      identityAccountActions.hidden = !user;
      identityMessage.textContent = user
        ? "Your identity is shared across Creator Workspace apps. Garden data is private to your identity."
        : "Sign in or create an account to save a garden across sessions.";
      document.querySelector("#upgrade-identity").hidden = !user?.isAnonymous;
    }
    updateAIIdentityState();
    await loadGarden();
    await refreshAIStatus();
  } catch (error) {
    identityStatus.textContent = "Identity service unavailable";
    identityMessage.textContent = error.message;
    showStatus("Unable to verify your identity.", true);
  }
}
async function addCollection(event) {
  event.preventDefault();
  const name = collectionInput.value.trim();
  if (!name || busy) return;
  busy = true;
  try {
    await api("/api/garden/collections", { method: "POST", body: JSON.stringify({ name }) });
    collectionForm.reset();
    garden = await api("/api/garden");
    renderGarden();
    showStatus("Collection created.");
  } catch (error) { showStatus(error.message, true); }
  finally { busy = false; renderCollections(); }
}
async function editCollection(collection) {
  const name = window.prompt("Rename collection", collection.name);
  if (name === null || !name.trim() || name.trim() === collection.name) return;
  try {
    await api("/api/garden/collections/" + encodeURIComponent(collection.id), {
      method: "PATCH",
      body: JSON.stringify({ name: name.trim() })
    });
    garden = await api("/api/garden");
    renderGarden();
    showStatus("Collection renamed.");
  } catch (error) { showStatus(error.message, true); }
}
async function removeCollection(collection) {
  const ideaCount = garden.ideas.filter(idea => idea.collection_id === collection.id).length;
  const detail = ideaCount
    ? " This will also permanently delete " + ideaCount + (ideaCount === 1 ? " idea" : " ideas") + " and their tag links."
    : "";
  if (!window.confirm("Delete the collection “" + collection.name + "”?"+detail+" This cannot be undone.")) return;
  try {
    await api("/api/garden/collections/" + encodeURIComponent(collection.id), { method: "DELETE" });
    garden = await api("/api/garden");
    renderGarden();
    showStatus("Collection deleted" + (ideaCount ? " with its " + ideaCount + (ideaCount === 1 ? " idea." : " ideas.") : "."));
  } catch (error) { showStatus(error.message, true); }
}
async function addIdea(event) {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title || busy || !collectionSelect.value) return;
  busy = true;
  const submit = form.querySelector("button[type=submit]");
  submit.disabled = true;
  try {
    await api("/api/garden/ideas", {
      method: "POST",
      body: JSON.stringify({
        title,
        note: noteInput.value.trim(),
        collectionId: collectionSelect.value,
        tags: tagInput.value.split(",").map(value => value.trim()).filter(Boolean)
      })
    });
    form.reset();
    garden = await api("/api/garden");
    renderGarden();
    showStatus("Idea saved with its collection and tags.");
  } catch (error) { showStatus(error.message, true); }
  finally { busy = false; renderCollections(); titleInput.focus(); }
}
function editIdea(idea) {
  editingIdeaId = idea.id;
  editTitleInput.value = idea.title;
  editNoteInput.value = idea.note || "";
  editorStatus.textContent = "";
  editor.showModal();
  editTitleInput.focus();
}
async function saveEditedIdea(event) {
  event.preventDefault();
  if (!editingIdeaId) return;
  const submit = editorForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  editorStatus.textContent = "Saving changes…";
  try {
    await api("/api/garden/ideas/" + encodeURIComponent(editingIdeaId), {
      method: "PATCH",
      body: JSON.stringify({ title: editTitleInput.value.trim(), note: editNoteInput.value.trim() })
    });
    garden = await api("/api/garden");
    renderGarden();
    editor.close();
    editingIdeaId = null;
    showStatus("Idea updated.");
  } catch (error) {
    editorStatus.textContent = error.message || "The idea could not be saved.";
  } finally {
    submit.disabled = false;
  }
}
async function removeIdea(id) {
  try {
    await api("/api/garden/ideas/" + encodeURIComponent(id), { method: "DELETE" });
    garden = await api("/api/garden");
    renderGarden();
    showStatus("Idea removed. Its tag links were removed too.");
  } catch (error) { showStatus(error.message, true); }
}
async function suggestTags() {
  suggestButton.disabled = true;
  tagStatus.textContent = "Finding tags…";
  tagSuggestions.replaceChildren();
  try {
    const result = await api("/api/ideas/tags", {
      method: "POST",
      body: JSON.stringify({ title: titleInput.value.trim(), note: noteInput.value.trim() })
    });
    for (const tag of result.tags) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "tag-chip tag-suggestion";
      chip.textContent = tag;
      chip.addEventListener("click", () => {
        const values = new Set(tagInput.value.split(",").map(value => value.trim()).filter(Boolean));
        values.add(tag);
        tagInput.value = [...values].join(", ");
      });
      tagSuggestions.append(chip);
    }
    tagStatus.textContent = result.tags.length ? "Choose a suggestion to add it to your idea." : "No suggestions found.";
  } catch (error) { tagStatus.textContent = error.message; }
  finally { suggestButton.disabled = !titleInput.value.trim() && !noteInput.value.trim(); }
}
function openIdentity(mode) {
  if (identity) location.assign(identity.getAuthUrl({ mode, returnTo: location.href }));
}
aiDiscoverButton.addEventListener("click", discoverTopics);
aiSummarizeButton.addEventListener("click", () => {
  if (!aiCollectionSelect.value) return;
  requestAI("/api/ai/collections/" + encodeURIComponent(aiCollectionSelect.value) + "/summary", "Collection summary");
});
aiApplyButton.addEventListener("click", applyAISuggestion);
aiDismissButton.addEventListener("click", () => {
  aiResult.hidden = true;
  pendingAIApplication = null;
});
searchInput.addEventListener("input", renderGarden);
gardenFilter.addEventListener("change", renderGarden);
gardenSort.addEventListener("change", renderGarden);
editorForm.addEventListener("submit", saveEditedIdea);
document.querySelector("#editor-cancel").addEventListener("click", () => editor.close());
document.querySelector("#editor-close").addEventListener("click", () => editor.close());
editor.addEventListener("close", () => { editingIdeaId = null; });
form.addEventListener("submit", addIdea);
collectionForm.addEventListener("submit", addCollection);
suggestButton.addEventListener("click", suggestTags);
titleInput.addEventListener("input", () => { suggestButton.disabled = !titleInput.value.trim() && !noteInput.value.trim(); });
noteInput.addEventListener("input", () => { suggestButton.disabled = !titleInput.value.trim() && !noteInput.value.trim(); });
document.querySelector("#continue-guest").addEventListener("click", () => openIdentity("anonymous"));
document.querySelector("#create-account").addEventListener("click", () => openIdentity("signup"));
document.querySelector("#login-account").addEventListener("click", () => openIdentity("login"));
document.querySelector("#upgrade-identity").addEventListener("click", () => openIdentity("upgrade"));
document.querySelector("#manage-identity").addEventListener("click", () => openIdentity("account"));
document.querySelector("#sign-out-identity").addEventListener("click", () => identity && location.assign(identity.getLogoutUrl(location.href)));

if (publicConfig.identityHubUrl) {
  identity = createIdentityClient({ identityHubUrl: publicConfig.identityHubUrl });
  refreshIdentity();
  window.addEventListener("focus", refreshIdentity);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshIdentity(); });
} else {
  identityStatus.textContent = "Identity service not configured";
  identityActions.hidden = false;
  identityMessage.textContent = "The shared identity service is not configured for this deployment.";
}
