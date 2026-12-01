import { test, expect } from "@playwright/test";

test("portfolio presents its introduction and main sections", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Your name — Projects, experiments & ideas");
  await expect(page.getByRole("link", { name: "Your name home" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Curiosity, made visible/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Selected work/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Start with a question/i })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Projects" }))
    .toHaveAttribute("href", "#projects");
});

test("portfolio data is valid and the empty state is clear", async ({ page, request }) => {
  const response = await request.get("/portfolio/portfolio.json");
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  expect(manifest.schema_version).toBe(1);
  expect(Array.isArray(manifest.projects)).toBeTruthy();

  await page.goto("/");
  if (manifest.projects.length === 0) {
    await expect(page.locator("#empty-state")).toBeVisible();
    await expect(page.locator("#project-count")).toHaveText("00");
  } else {
    await expect(page.locator("#project-grid article")).toHaveCount(manifest.projects.length);
    await expect(page.locator("#project-count")).toHaveText(String(manifest.projects.length).padStart(2, "0"));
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
