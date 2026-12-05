import {test,expect} from "@playwright/test";
test("Home is a normal project and renders data returned by its own API",async({page,request})=>{
 const response=await request.get("/api/projects/home/");expect(response.ok()).toBeTruthy();const data=await response.json();expect(data).toMatchObject({schema_version:1,display_name:"Curious Creator",tagline:expect.any(String),bio:expect.any(String)});expect(["preview","production"]).toContain(data.buildType);
 await page.goto("/");await expect(page).toHaveURL(/\/home\/?$/);await expect(page).toHaveTitle("Curious Creator — Projects, experiments & ideas");await expect(page.getByRole("heading",{name:/Curiosity, made visible/i})).toBeVisible();await expect(page.getByRole("heading",{name:/Selected work/i})).toBeVisible();await expect(page.locator("#project-grid article")).toHaveCount(data.projects.filter((p:any)=>p.id!=="home").length);
});
test("selected projects are rendered at their project routes",async({page,request})=>{
 const data=await(await request.get("/api/projects/home/")).json();await page.goto("/home/");for(const p of data.projects.filter((p:any)=>p.id!=="home")){const link=page.getByRole("link",{name:"Explore "+p.title});await expect(link).toHaveAttribute("href",p.path);}
});
test("Home remains usable on a narrow viewport",async({page})=>{await page.setViewportSize({width:375,height:812});await page.goto("/");await expect(page.getByRole("heading",{name:/Curiosity, made visible/i})).toBeVisible();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false);});
test("Home script does not raise uncaught page errors",async({page})=>{const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await page.goto("/");await expect(page.getByRole("heading",{name:/Selected work/i})).toBeVisible();expect(errors).toEqual([]);});
