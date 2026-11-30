import { test, expect } from "@playwright/test";

test("workspace portfolio renders its main navigation and introduction", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("My Creative Space");
  await expect(page.getByRole("link", { name: /My Creative Space/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Made with curiosity/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Things to explore" })).toBeVisible();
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
  } else {
    await expect(page.locator("#project-grid article")).toHaveCount(manifest.projects.length);
  }
});

test("portfolio script does not raise uncaught page errors", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Things to explore" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
