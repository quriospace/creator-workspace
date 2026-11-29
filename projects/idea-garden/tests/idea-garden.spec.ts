import { expect, test } from "@playwright/test";

test("Idea Garden preview is buildable and does not expose a shared login", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page).toHaveTitle(/Idea Garden/i);
  await expect(page.getByRole("heading", { name: /Every great thing/i })).toBeVisible();
  await expect(page.getByText(/No shared login is used/i)).toBeVisible();
  await expect(page.getByText(/garden is being prepared/i)).toBeVisible();
});

test("Idea Garden shows the safe setup state without backend configuration", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page.getByRole("heading", { name: /The garden is being prepared/i })).toBeVisible();
  await expect(page.getByText(/Connect this preview to the workspace Supabase development project/i)).toBeVisible();
});
