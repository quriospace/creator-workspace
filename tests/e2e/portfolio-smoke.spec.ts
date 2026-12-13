import {test,expect} from "@playwright/test";

test("protected home route shows Turnstile while public health endpoints remain available",async({page})=>{
 await page.goto("/");
 const challengeUrl=new URL(page.url());
 expect(challengeUrl.pathname).toBe("/_platform/turnstile/challenge");
 expect(challengeUrl.searchParams.get("project")).toBe("home");
 expect(challengeUrl.searchParams.get("return")).toBe("/");
 await expect(page.getByRole("heading",{name:"Verify access"})).toBeVisible();

 const home=await page.request.get("/api/projects/home/");
 expect(home.status()).toBe(403);
 expect(await home.json()).toMatchObject({error:"Turnstile verification required."});

 const platform=await page.request.get("/api/platform/health");
 expect(await platform.json()).toMatchObject({ok:true,runtime:"creator-workspace",buildType:"preview"});

 const garden=await page.request.get("/projects/idea-garden/");
 if(garden.ok()){
  const health=await page.request.get("/api/projects/idea-garden/health");
  expect(await health.json()).toMatchObject({ok:true,project:"idea-garden",buildType:"preview"});
  const status=await page.request.get("/api/projects/idea-garden/status");
  expect(status.status()).toBe(403);
  expect(await status.json()).toMatchObject({error:"Turnstile verification required."});
 }
});
