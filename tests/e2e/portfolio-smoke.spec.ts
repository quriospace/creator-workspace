import {test,expect} from "@playwright/test";
test("selected project Preview health and root response are available",async({page,request})=>{
 const id=process.env.PROJECT_ID;
 test.skip(!process.env.E2E_BASE_URL||!id,"Requires selected deployed project Preview.");
 const health=await request.get("/api/projects/"+id+"/health");
 expect(await health.json()).toMatchObject({ok:true,project:id,buildType:"preview"});
 const response=await page.goto("/");
 expect(response?.status()).toBe(200);
 expect(response?.headers()["content-type"]??"").toContain("text/html");
});
