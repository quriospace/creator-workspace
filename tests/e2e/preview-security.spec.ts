import {test,expect} from "@playwright/test";

test("Preview protects the Idea Garden status API with Turnstile",async({request})=>{
 test.skip(!process.env.E2E_BASE_URL,"This security contract is exercised against a deployed Preview.");
 const status=await request.get("/api/projects/idea-garden/status");
 expect(status.status()).toBe(403);
 expect(await status.json()).toMatchObject({error:"Turnstile verification required."});
});
