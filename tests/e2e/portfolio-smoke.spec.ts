import { test, expect } from "@playwright/test";

test("portfolio, platform, project and enabled capability APIs are available", async ({ page }) => {
  await page.goto("/");
  const profile = await (await page.request.get(new URL("./creator/profile.json", page.url()).toString())).json();
  expect(profile.schema_version).toBe(1);
  await expect(page.locator("[data-creator-name]").first()).toHaveText(profile.display_name);

  const portfolio = await (await page.request.get(new URL("./portfolio/portfolio.json", page.url()).toString())).json();
  expect(portfolio.schema_version).toBe(1);

  const platform = await page.request.get(new URL("./api/platform/health", page.url()).toString());
  expect(await platform.json()).toEqual({ ok: true, runtime: "creator-workspace" });

  const ideaGarden = await page.request.get(new URL("./projects/idea-garden/", page.url()).toString());
  if (ideaGarden.ok()) {
    const capability = await page.request.get(new URL("./api/capabilities/greeting/health", page.url()).toString());
    expect(capability.ok(), "greeting API returned " + capability.status() + ": " + await capability.text()).toBeTruthy();
    const projectHealth = await page.request.get(new URL("./api/projects/idea-garden/health", page.url()).toString());
    expect(projectHealth.ok(), await projectHealth.text()).toBeTruthy();
    const project = await page.request.get(new URL("./api/projects/idea-garden/status", page.url()).toString());
    expect((await project.json()).status).toBe("ready");
  }
});
