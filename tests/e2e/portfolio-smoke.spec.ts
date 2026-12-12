import {test,expect} from "@playwright/test";
test("home route, home API, build context and project APIs are available",async({page})=>{
 await page.goto("/");await expect(page).toHaveURL(/\\/$/);
 const home=await page.request.get("/api/projects/home/");expect(home.ok()).toBeTruthy();const data=await home.json();expect(data.schema_version).toBe(1);expect(["preview","production"]).toContain(data.buildType);expect(data.display_name).toBe("Curious Creator");expect(Array.isArray(data.projects)).toBeTruthy();
 const platform=await page.request.get("/api/platform/health");expect(await platform.json()).toMatchObject({ok:true,runtime:"creator-workspace",buildType:data.buildType});
 const garden=await page.request.get("/projects/idea-garden/");if(garden.ok()){const health=await page.request.get("/api/projects/idea-garden/health");expect(await health.json()).toMatchObject({ok:true,project:"idea-garden",buildType:data.buildType});const status=await page.request.get("/api/projects/idea-garden/status");expect((await status.json()).status).toBe("ready");const aiStatus=await page.request.get("/api/capabilities/ai/status");expect(aiStatus.ok()).toBeTruthy();const expectedAiAvailable=Boolean(process.env.E2E_BASE_URL);expect(await aiStatus.json()).toMatchObject({available:expectedAiAvailable,tasks:["explain","summarize","practice","tutor"]});}
});
