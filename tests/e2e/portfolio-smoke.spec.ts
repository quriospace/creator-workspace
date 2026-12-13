import {test,expect} from "@playwright/test";

test("home route, security boundary and platform health are available",async({page})=>{
 const isDeployedPreview=Boolean(process.env.E2E_BASE_URL);
 const navigation=await page.goto("/");
 if(isDeployedPreview){
  const responseBody=await page.locator("body").innerText().catch(()=> "");
  if(!navigation||navigation.status()!==200){
   throw new Error("Preview challenge did not render successfully (HTTP "+(navigation?.status()??"no response")+"). "+responseBody.slice(0,300));
  }
  expect(navigation.headers()["content-type"]??"").toContain("text/html");
  const challengeUrl=new URL(page.url());
  expect(challengeUrl.pathname).toBe("/_platform/turnstile/challenge");
  expect(challengeUrl.searchParams.get("project")).toBe("home");
  await expect(page.getByRole("heading",{name:"Verify access"})).toBeVisible();
  const widget=page.locator(".cf-turnstile");
  await expect(widget).toBeVisible();
  expect(await widget.getAttribute("data-sitekey")).toBeTruthy();
  const home=await page.request.get("/api/projects/home/");
  expect(home.status()).toBe(403);
  expect(await home.json()).toMatchObject({error:"Turnstile verification required."});
 }else{
  await expect(page).toHaveURL(/\/$/);
  const home=await page.request.get("/api/projects/home/");
  expect(home.ok()).toBeTruthy();
  const data=await home.json();
  expect(data.schema_version).toBe(1);
  expect(["preview","production"]).toContain(data.buildType);
  expect(data.display_name).toBe("Curious Creator");
  expect(Array.isArray(data.projects)).toBeTruthy();
 }
 const platform=await page.request.get("/api/platform/health");
 expect(await platform.json()).toMatchObject({ok:true,runtime:"creator-workspace"});
 const gardenHealth=await page.request.get("/api/projects/idea-garden/health");
 if(gardenHealth.ok()){
  expect(await gardenHealth.json()).toMatchObject({ok:true,project:"idea-garden"});
 }
 if(isDeployedPreview){
  const gardenStatus=await page.request.get("/api/projects/idea-garden/status");
  expect(gardenStatus.status()).toBe(403);
  expect(await gardenStatus.json()).toMatchObject({error:"Turnstile verification required."});
 }else{
  const garden=await page.request.get("/projects/idea-garden/");
  if(garden.ok()){
   const status=await page.request.get("/api/projects/idea-garden/status");
   expect((await status.json()).status).toBe("ready");
  }
 }
});