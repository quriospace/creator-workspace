import { test, expect } from "@playwright/test";

test("portfolio renders the generated creator profile and uses configured values", async ({ page, request }) => {
  const response = await request.get("/creator/profile.json");
  expect(response.ok()).toBeTruthy();
  const profile = await response.json();
  expect(profile).toMatchObject({
    schema_version: 1,
    display_name: "Automated Test Creator",
    tagline: "A test tagline for the creator profile.",
    bio: "A synthetic profile used only by automated tests.",
    location: "Test Location"
  });

  await page.goto("/");
  await expect(page).toHaveTitle(profile.display_name + " — Projects, experiments & ideas");
  await expect(page.getByRole("link", { name: profile.display_name + " home" })).toBeVisible();
  await expect(page.locator("[data-creator-name]").first()).toHaveText(profile.display_name);
  await expect(page.locator("[data-creator-tagline]")).toHaveText(profile.tagline);
  await expect(page.locator("[data-creator-bio]")).toHaveText(profile.bio);
  await expect(page.getByRole("heading", { name: /Curiosity, made visible/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Selected work/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Start with a question/i })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Projects" }))
    .toHaveAttribute("href", "#projects");
});

test("portfolio exposes only valid immutable release selections", async ({ page, request }) => {
  const response = await request.get("/portfolio/portfolio.json");
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  expect(manifest.schema_version).toBe(1);
  expect(Array.isArray(manifest.projects)).toBeTruthy();

  const seen = new Set<string>();
  for (const project of manifest.projects) {
    expect(project).toEqual(expect.objectContaining({
      project_id: expect.any(String),
      version: expect.any(String),
      tag: expect.any(String),
      title: expect.any(String),
      summary: expect.any(String),
      category: expect.any(String)
    }));
    expect(project.project_id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(project.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(project.tag).toBe("project/" + project.project_id + "/v" + project.version);
    expect(project.title.trim()).not.toBe("");
    expect(project.summary.trim()).not.toBe("");
    expect(project.category.trim()).not.toBe("");
    expect(seen.has(project.project_id)).toBe(false);
    seen.add(project.project_id);
  }

  await page.goto("/");
  await expect(page.locator("#project-grid article")).toHaveCount(manifest.projects.length);
  await expect(page.locator("#project-count")).toHaveText(String(manifest.projects.length).padStart(2, "0"));

  for (const [index, project] of manifest.projects.entries()) {
    const card = page.locator("#project-grid article").nth(index);
    await expect(card.getByRole("heading", { name: project.title })).toBeVisible();
    await expect(card.locator(".project-category")).toHaveText(project.category);
    await expect(card.locator(".project-version")).toHaveText("v" + project.version);
    await expect(card.getByRole("link", { name: "Explore " + project.title }))
      .toHaveAttribute("href", "./projects/" + project.project_id + "/");
  }
});

test("portfolio remains usable on a narrow mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Curiosity, made visible/i })).toBeVisible();
  await expect(page.getByRole("link", { name: "Approach" })).toBeVisible();
  const hasHorizontalOverflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(hasHorizontalOverflow).toBe(false);
});

test("portfolio script does not raise uncaught page errors", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Selected work/i })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("portfolio keeps generic introduction and biography fallbacks without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: "http://127.0.0.1:4173",
    javaScriptEnabled: false
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("[data-creator-tagline]"))
      .toHaveText("A space for projects, experiments and ideas, made one curious step at a time.");
    await expect(page.locator("[data-creator-bio]"))
      .toHaveText("A place to explore questions, learn by making and share what you discover.");
  } finally {
    await context.close();
  }
});
