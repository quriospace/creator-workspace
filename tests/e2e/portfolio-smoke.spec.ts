import { test, expect } from "@playwright/test";

test("portfolio smoke test renders a synthetic published project", async ({ page }) => {
  await page.route("**/portfolio/portfolio.json", async route => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schema_version: 1,
        projects: [{
          project_id: "sample-project",
          version: "0.1.0",
          title: "A sample project",
          summary: "Synthetic content for the smoke test.",
          category: "Example",
          featured: true
        }]
      })
    });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "A sample project" })).toBeVisible();
  await expect(page.locator("#project-count")).toHaveText("01");
  await expect(page.getByRole("link", { name: "Explore A sample project" }))
    .toHaveAttribute("href", "./projects/sample-project/");
});
