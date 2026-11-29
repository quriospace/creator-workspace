import { test, expect } from "@playwright/test";

// Idea Garden is intentionally a branch-preview project until it receives a release tag.
test.skip(Boolean(process.env.E2E_BASE_URL), "Idea Garden is not published to the production portfolio yet.");

test("Idea Garden preview connects to the development backend but keeps demo login gated", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page).toHaveTitle("Idea Garden");
  await expect(page.getByRole("heading", { name: /Every great thing/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Open your own garden" })).toBeVisible();
  await expect(page.getByText(/paused until the workspace owner configures CAPTCHA protection/i)).toBeVisible();
});

test("Idea Garden does not expose a shared username/password form", async ({ page }) => {
  await page.goto("/projects/idea-garden/");
  await expect(page.getByLabel(/email/i)).toHaveCount(0);
  await expect(page.getByLabel(/password/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start my demo" })).toBeDisabled();
});
