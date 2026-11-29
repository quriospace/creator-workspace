import { test, expect } from "@playwright/test";

test("Idea Garden renders its app shell and an appropriate setup/session state", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page).toHaveTitle("Idea Garden");
  await expect(page.getByRole("heading", { name: /Every great thing starts as an idea/i })).toBeVisible();

  const setup = page.getByRole("heading", { name: "The garden is being prepared" });
  const login = page.getByRole("heading", { name: "Open your own garden" });
  const collection = page.getByRole("heading", { name: "Growing ideas" });
  const visible = await Promise.all([setup.isVisible().catch(() => false), login.isVisible().catch(() => false), collection.isVisible().catch(() => false)]);
  expect(visible.some(Boolean)).toBeTruthy();
});

test("Idea Garden does not expose a shared username/password form", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page.getByLabel(/email/i)).toHaveCount(0);
  await expect(page.getByLabel(/password/i)).toHaveCount(0);
});
