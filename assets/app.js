const root = document.querySelector("#project-grid");
const empty = document.querySelector("#empty-state");
const count = document.querySelector("#project-count");

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createProjectCard(project) {
  const card = makeElement("article", "project-card");
  const top = makeElement("div", "project-card-top");
  top.append(
    makeElement("span", "project-category", project.category),
    makeElement("span", "project-version", "v" + project.version)
  );

  if (project.featured === true) {
    card.append(makeElement("span", "featured-label", "FEATURED"));
  }

  const title = makeElement("h3", "", project.title);
  const summary = makeElement("p", "", project.summary);
  const link = makeElement("a", "project-card-link");
  link.href = "./projects/" + encodeURIComponent(project.project_id) + "/";
  link.append(document.createTextNode("Explore project"), makeElement("span", "", "↗"));
  link.setAttribute("aria-label", "Explore " + project.title);

  card.append(top, title, summary, link);
  return card;
}

async function loadPortfolio() {
  try {
    const response = await fetch("./portfolio/portfolio.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Portfolio unavailable");

    const data = await response.json();
    if (data.schema_version !== 1 || !Array.isArray(data.projects)) {
      throw new Error("Invalid portfolio data");
    }

    const projects = data.projects.filter(project =>
      project &&
      typeof project.project_id === "string" &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.project_id) &&
      ["title", "summary", "category", "version"].every(key =>
        typeof project[key] === "string" && project[key].trim().length > 0
      )
    );

    root.replaceChildren(...projects.map(createProjectCard));
    count.textContent = String(projects.length).padStart(2, "0");
    empty.hidden = projects.length > 0;
  } catch (error) {
    count.textContent = "—";
    empty.hidden = false;
    empty.querySelector("h3").textContent = "The project list is taking a break.";
    empty.querySelector("p:not(.eyebrow)").textContent = "The published projects couldn't be loaded just now. Please try again in a little while.";
    console.error("Unable to load the public portfolio.", error);
  }
}

loadPortfolio();
