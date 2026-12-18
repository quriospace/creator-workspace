import { createClient } from "@supabase/supabase-js";
import { createIdentityCapability } from "@creator-workspace/capability-identity";
import publicConfig from "./config.js";

const storageKey = "creator-idea-garden-package-ideas";
const form = document.querySelector("#idea-form");
const titleInput = document.querySelector("#idea-title");
const noteInput = document.querySelector("#idea-note");
const list = document.querySelector("#idea-list");
const count = document.querySelector("#idea-count");
const empty = document.querySelector("#empty-state");
const suggestButton = document.querySelector("#suggest-tags");
const tagSuggestions = document.querySelector("#tag-suggestions");
const tagStatus = document.querySelector("#tag-status");
const identityStatus = document.querySelector("#identity-status");
const identityButton = document.querySelector("#anonymous-sign-in");
const identityStatusLabel = document.querySelector("#identity-state");
const captchaContainer = document.querySelector("#identity-captcha");

function readIdeas() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(value) ? value.filter(item => typeof item.title === "string") : [];
  } catch {
    return [];
  }
}

let ideas = readIdeas();
let identity;
let captchaWidget;
let captchaToken = "";

function render() {
  list.replaceChildren();
  empty.hidden = ideas.length > 0;
  count.textContent = ideas.length + (ideas.length === 1 ? " idea" : " ideas");
  for (const idea of ideas) {
    const article = document.createElement("article");
    article.className = "idea-card";
    const heading = document.createElement("h3");
    heading.textContent = idea.title;
    article.append(heading);
    if (idea.note) {
      const note = document.createElement("p");
      note.textContent = idea.note;
      article.append(note);
    }
    const planted = document.createElement("small");
    planted.textContent = "Planted " + new Date(idea.createdAt).toLocaleDateString();
    article.append(planted);
    list.append(article);
  }
}

function updateSuggestButton() {
  suggestButton.disabled = !titleInput.value.trim() && !noteInput.value.trim();
}

function renderTagSuggestions(tags) {
  tagSuggestions.replaceChildren();
  for (const tag of tags) {
    const chip = document.createElement("span");
    chip.className = "tag-chip";
    chip.textContent = tag;
    tagSuggestions.append(chip);
  }
  tagSuggestions.hidden = tags.length === 0;
}

async function suggestTags() {
  suggestButton.disabled = true;
  suggestButton.textContent = "Finding tags…";
  tagStatus.textContent = "Asking the idea-tags capability for suggestions.";
  renderTagSuggestions([]);

  try {
    const response = await fetch("/api/ideas/tags", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: titleInput.value.trim(), note: noteInput.value.trim() })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "The tag request failed.");
    if (!Array.isArray(result.tags) || !result.tags.every(tag => typeof tag === "string")) {
      throw new Error("The tag endpoint returned an unexpected response.");
    }
    renderTagSuggestions(result.tags);
    tagStatus.textContent = result.tags.length
      ? "Suggestions returned by /api/ideas/tags."
      : "The capability responded successfully but found no useful tags.";
  } catch (error) {
    tagStatus.textContent = error instanceof Error ? error.message : "Unable to suggest tags.";
  } finally {
    suggestButton.textContent = "Suggest tags";
    updateSuggestButton();
  }
}

function renderIdentity(session) {
  const user = session?.user;
  identityStatusLabel.textContent = user
    ? (user.is_anonymous ? "Anonymous identity active" : "Registered identity active")
    : "No identity yet";
  identityButton.hidden = Boolean(user);
  captchaContainer.hidden = Boolean(user) || !identity;
  if (!user && identity) identityButton.disabled = !captchaToken;
}

async function initializeIdentity() {
  if (!publicConfig.supabaseUrl || !publicConfig.supabasePublishableKey || !publicConfig.turnstileSiteKey) {
    identityStatus.textContent = "Anonymous identity is unavailable: Supabase and Auth CAPTCHA public configuration is missing.";
    identityButton.disabled = true;
    return;
  }

  try {
    const client = createClient(publicConfig.supabaseUrl, publicConfig.supabasePublishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    identity = createIdentityCapability({ client, anonymousLogin: true });
    const stopListening = identity.onAuthStateChange((_event, session) => renderIdentity(session));
    window.addEventListener("pagehide", stopListening, { once: true });
    renderIdentity(await identity.getSession());
    window.addEventListener("load", () => {
      if (!window.turnstile || identityStatusLabel.textContent !== "No identity yet") return;
      captchaWidget = window.turnstile.render(captchaContainer, {
        sitekey: publicConfig.turnstileSiteKey,
        action: "anonymous_sign_in",
        callback(token) {
          captchaToken = token;
          identityButton.disabled = false;
          identityStatus.textContent = "Security check complete. You can create a temporary identity.";
        },
        "expired-callback"() {
          captchaToken = "";
          identityButton.disabled = true;
          identityStatus.textContent = "Security check expired. Complete it again to continue.";
        },
        "error-callback"() {
          captchaToken = "";
          identityButton.disabled = true;
          identityStatus.textContent = "Security check failed. Please try again.";
        }
      });
    }, { once: true });
  } catch (error) {
    identityStatus.textContent = error instanceof Error ? error.message : "Unable to initialize Supabase identity.";
    identityButton.disabled = true;
  }
}

async function startAnonymousIdentity() {
  if (!identity || !captchaToken) return;
  identityButton.disabled = true;
  identityStatus.textContent = "Creating your anonymous identity…";
  try {
    const result = await identity.signInAnonymously(captchaToken);
    captchaToken = "";
    renderIdentity(result.session);
    identityStatus.textContent = "Your temporary identity is ready in this browser.";
  } catch (error) {
    identityStatus.textContent = error instanceof Error ? error.message : "Anonymous sign-in failed.";
    if (window.turnstile && captchaWidget !== undefined) window.turnstile.reset(captchaWidget);
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;
  ideas = [{ title, note: noteInput.value.trim(), createdAt: new Date().toISOString() }, ...ideas];
  localStorage.setItem(storageKey, JSON.stringify(ideas));
  form.reset();
  renderTagSuggestions([]);
  tagStatus.textContent = "";
  updateSuggestButton();
  render();
  titleInput.focus();
});

suggestButton.addEventListener("click", suggestTags);
titleInput.addEventListener("input", updateSuggestButton);
noteInput.addEventListener("input", updateSuggestButton);
identityButton.addEventListener("click", startAnonymousIdentity);

updateSuggestButton();
render();
initializeIdentity();
