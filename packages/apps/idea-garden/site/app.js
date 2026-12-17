const storageKey = "creator-idea-garden-package-ideas";
const form = document.querySelector("#idea-form");
const titleInput = document.querySelector("#idea-title");
const noteInput = document.querySelector("#idea-note");
const list = document.querySelector("#idea-list");
const count = document.querySelector("#idea-count");
const empty = document.querySelector("#empty-state");

function readIdeas() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(value) ? value.filter(item => typeof item.title === "string") : [];
  } catch {
    return [];
  }
}

let ideas = readIdeas();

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

form.addEventListener("submit", event => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;
  ideas = [{ title, note: noteInput.value.trim(), createdAt: new Date().toISOString() }, ...ideas];
  localStorage.setItem(storageKey, JSON.stringify(ideas));
  form.reset();
  render();
  titleInput.focus();
});

render();
