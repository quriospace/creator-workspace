import {test} from "node:test";
import assert from "node:assert/strict";
import {createTurnstileGate} from "../platform/runtime/turnstile.js";

const projects=[
  {id:"demo",title:"Demo",summary:"",category:"test",version:"1.0.0",path:"/projects/demo/",features:{turnstile:true,login:false,anonymous_login:false},capabilities:["ai"]},
  {id:"open",title:"Open",summary:"",category:"test",version:"1.0.0",path:"/projects/open/",features:{turnstile:false,login:false,anonymous_login:false},capabilities:[]}
];
const env={TURNSTILE_SITE_KEY:"site-key",TURNSTILE_SECRET_KEY:"site-secret",TURNSTILE_SESSION_SECRET:"session-secret-0123456789abcdef0123456789abcdef"};
const page=()=>new Request("https://preview.example/projects/demo/");

test("protected project pages redirect through the shared Turnstile challenge",async()=>{
  const gate=createTurnstileGate(projects);
  const response=await gate(page(),env);
  assert.equal(response?.status,302);
  assert.match(response?.headers.get("location")??"",/^https:\/\/preview\.example\/_platform\/turnstile\/challenge\?/);
  assert.match(response?.headers.get("location")??"",/return=%2Fprojects%2Fdemo%2F/);
});

test("challenge renders the configured widget and a safe project return path",async()=>{
  const gate=createTurnstileGate(projects);
  const response=await gate(new Request("https://preview.example/_platform/turnstile/challenge?project=demo&return=%2Fprojects%2Fdemo%2F"),env);
  assert.equal(response?.status,200);
  const html=await response!.text();
  assert.match(html,/data-sitekey="site-key"/);
  assert.match(html,/data-action="project_access"/);
  assert.match(html,/challenges\.cloudflare\.com\/turnstile/);
});

test("project and shared capability APIs require a verified UI session",async()=>{
  const gate=createTurnstileGate(projects);
  assert.equal((await gate(new Request("https://preview.example/api/projects/demo/records"),env))?.status,403);
  assert.equal((await gate(new Request("https://preview.example/api/projects/%64emo/records"),env))?.status,403);
  assert.equal((await gate(new Request("https://preview.example/api/capabilities/ai/generate"),env))?.status,403);
  assert.equal(await gate(new Request("https://preview.example/api/projects/demo/health"),env),null);
  assert.equal(await gate(new Request("https://preview.example/projects/open/"),env),null);
  assert.equal(await gate(new Request("https://preview.example/api/projects/open/records"),env),null);
});

test("a successful Siteverify response issues a project-bound signed cookie",async()=>{
  let posted:URLSearchParams|undefined;
  const gate=createTurnstileGate(projects,{
    now:()=>1_800_000_000_000,
    fetcher:async(_input,init)=>{
      posted=new URLSearchParams(init?.body as URLSearchParams);
      return Response.json({success:true,action:"project_access",hostname:"preview.example"});
    }
  });
  const response=await gate(new Request("https://preview.example/_platform/turnstile/verify",{
    method:"POST",
    headers:{origin:"https://preview.example","content-type":"application/json","cf-connecting-ip":"192.0.2.1"},
    body:JSON.stringify({projectId:"demo",token:"fresh-token",returnTo:"/projects/demo/"})
  }),env);
  assert.equal(response?.status,204);
  assert.equal(posted?.get("secret"),"site-secret");
  assert.equal(posted?.get("response"),"fresh-token");
  const cookie=response!.headers.get("set-cookie")!;
  assert.match(cookie,/__Host-cw-ui-demo=/);
  assert.match(cookie,/HttpOnly/);
  const cookiePair=cookie.split(";")[0];
  assert.equal(await gate(new Request("https://preview.example/projects/demo/",{headers:{cookie:cookiePair}}),env),null);
  assert.equal((await gate(new Request("https://other.example/projects/demo/",{headers:{cookie:cookiePair}}),env))?.status,302);
});

test("verification rejects cross-origin requests and invalid Siteverify claims",async()=>{
  const gate=createTurnstileGate(projects);
  const originResponse=await gate(new Request("https://preview.example/_platform/turnstile/verify",{
    method:"POST",headers:{origin:"https://attacker.example","content-type":"application/json"},
    body:JSON.stringify({projectId:"demo",token:"token",returnTo:"/projects/demo/"})
  }),env);
  assert.equal(originResponse?.status,403);
  const invalid=createTurnstileGate(projects,{fetcher:async()=>Response.json({success:true,action:"wrong",hostname:"preview.example"})});
  const invalidResponse=await invalid(new Request("https://preview.example/_platform/turnstile/verify",{
    method:"POST",headers:{origin:"https://preview.example","content-type":"application/json"},
    body:JSON.stringify({projectId:"demo",token:"token",returnTo:"/projects/demo/"})
  }),env);
  assert.equal(invalidResponse?.status,403);
});

test("protected routes fail closed when Turnstile configuration is missing",async()=>{
  const gate=createTurnstileGate(projects);
  const pageResponse=await gate(page(),{});
  assert.equal(pageResponse?.status,503);
  const pageError=await pageResponse!.text();
  assert.match(pageError,/TURNSTILE_SITE_KEY/);
  assert.match(pageError,/TURNSTILE_SESSION_SECRET/);
  assert.equal((await gate(new Request("https://preview.example/api/projects/demo/records"),{...env,TURNSTILE_SESSION_SECRET:"weak"}))?.status,503);
  const challenge=await gate(new Request("https://preview.example/_platform/turnstile/challenge?project=demo"),{});
  assert.equal(challenge?.status,503);
});

test("shared capability APIs are public only when every consuming project opts out",async()=>{
  const optedOut=[{id:"open",title:"Open",summary:"",category:"test",version:"1.0.0",path:"/projects/open/",features:{turnstile:false,login:false,anonymous_login:false},capabilities:["ai"]}];
  const gate=createTurnstileGate(optedOut);
  assert.equal(await gate(new Request("https://preview.example/api/capabilities/ai/generate"),env),null);
});


test("shared capability APIs stay protected when consumers have mixed opt-in and opt-out policies",async()=>{
  const mixed=[
    {id:"protected",title:"Protected",summary:"",category:"test",version:"1.0.0",path:"/projects/protected/",features:{turnstile:true,login:false,anonymous_login:false},capabilities:["shared"]},
    {id:"open",title:"Open",summary:"",category:"test",version:"1.0.0",path:"/projects/open/",features:{turnstile:false,login:false,anonymous_login:false},capabilities:["shared"]}
  ];
  const gate=createTurnstileGate(mixed);
  assert.equal((await gate(new Request("https://preview.example/api/capabilities/shared/action"),env))?.status,403);
  assert.equal(await gate(new Request("https://preview.example/api/capabilities/unshared/action"),env),null);
});
