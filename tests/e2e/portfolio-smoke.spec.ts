import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const creatorProfileDefaults = JSON.parse(
  readFileSync(new URL("../../creator/profile.defaults.json", import.meta.url), "utf8")
);

test("deployed portfolio serves its profile and selected project manifest", async ({ page }) => {
  await page.goto("/");

  const profileResponse = await page.request.get(new URL("./creator/profile.json", page.url()).toString());
  expect(profileResponse.ok()).toBeTruthy();
  const profile = await profileResponse.json();
  expect(profile.schema_version).toBe(1);
  expect(typeof profile.display_name).toBe("string");
  expect(profile.display_name.length).toBeGreaterThan(0);
  expect(typeof profile.tagline).toBe("string");
  expect(typeof profile.bio).toBe("string");
  expect(typeof profile.location).toBe("string");

  if (process.env.E2E_EXPECT_SYNTHETIC_PROFILE === "true") {
    expect(profile).toEqual(creatorProfileDefaults);
  }

  await expect(page.locator("[data-creator-name]").first()).toHaveText(profile.display_name);
  await expect(page.locator("[data-creator-tagline]")).toHaveText(profile.tagline);
  await expect(page.locator("[data-creator-bio]")).toHaveText(profile.bio);

  const portfolioResponse = await page.request.get(new URL("./portfolio/portfolio.json", page.url()).toString());
  expect(portfolioResponse.ok()).toBeTruthy();
  const portfolio = await portfolioResponse.json();
  expect(portfolio.schema_version).toBe(1);
  expect(Array.isArray(portfolio.projects)).toBeTruthy();

  await expect(page.getByRole("heading", { name: "Selected work." })).toBeVisible();
  await expect(page.locator("#project-count")).toHaveText(String(portfolio.projects.length).padStart(2, "0"));

  if (portfolio.projects.length > 0) {
    const first = portfolio.projects[0];
    await expect(page.getByRole("heading", { name: first.title })).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore " + first.title }))
      .toHaveAttribute("href", "./projects/" + first.project_id + "/");
    const projectResponse = await page.request.get(
      new URL("./projects/" + first.project_id + "/", page.url()).toString()
    );
    expect(projectResponse.ok()).toBeTruthy();
  } else {
    await expect(page.getByRole("heading", { name: "Good things take a little making." })).toBeVisible();
  }
});
