import { test, expect } from "@playwright/test";

test("Idea Garden explains setup requirements when backend variables are absent", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page).toHaveTitle("Idea Garden");
  await expect(page.getByRole("heading", { name: /Every great thing starts as an idea/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "The garden is being prepared" })).toBeVisible();
  await expect(page.getByText(/No shared login is used/i)).toBeVisible();
});

test("Idea Garden does not expose a shared username/password form", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page.getByLabel(/email/i)).toHaveCount(0);
  await expect(page.getByLabel(/password/i)).toHaveCount(0);
});
