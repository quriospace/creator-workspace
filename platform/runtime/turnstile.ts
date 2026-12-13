import type {ProjectCatalogueEntry} from "./contracts.js";
import {normalizeApiPath} from "./paths.js";

const CHALLENGE_PATH="/_platform/turnstile/challenge";
const VERIFY_PATH="/_platform/turnstile/verify";
function cookieName(projectId:string){return "__Host-cw-ui-"+projectId;}
const ACTION="project_access";
const SESSION_SECONDS=12*60*60;
const encoder=new TextEncoder();

type TurnstileEnvironment={TURNSTILE_SITE_KEY?:unknown;TURNSTILE_SECRET_KEY?:unknown;TURNSTILE_SESSION_SECRET?:unknown};
type VerifyResult={success?:boolean;action?:string;hostname?:string};
type GateOptions={fetcher?:typeof fetch;now?:()=>number};
type GateTarget={project:ProjectCatalogueEntry;allowedProjectIds:string[]};

function json(body:unknown,status:number){return Response.json(body,{status,headers:{"cache-control":"no-store"}});}
function base64UrlEncode(bytes:Uint8Array){let binary="";for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");}
function base64UrlDecode(value:string){const normalized=value.replace(/-/g,"+").replace(/_/g,"/");const binary=atob(normalized+"=".repeat((4-normalized.length%4)%4));return Uint8Array.from(binary,char=>char.charCodeAt(0));}
function asString(value:unknown){return typeof value==="string"&&value.trim()?value.trim():undefined;}
function sessionSecret(value:unknown){const secret=asString(value);return secret&&secret.length>=32?secret:undefined;}
function isProtected(project:ProjectCatalogueEntry){return project.features?.turnstile!==false;}
function projectBase(project:ProjectCatalogueEntry){return project.path==="/"?"/":project.path.replace(/\/+$/,"");}
function belongsToProject(pathname:string,project:ProjectCatalogueEntry){
  const base=projectBase(project);
  if(base==="/")return !pathname.startsWith("/api/")&&!pathname.startsWith("/_platform/");
  return pathname===base||pathname.startsWith(base+"/");
}
function resolveProject(pathname:string,method:string,projects:readonly ProjectCatalogueEntry[]):GateTarget|null{
  const projectApi=pathname.match(/^\/api\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/|$)/);
  if(projectApi){
    if(method==="GET"&&new RegExp("^/api/projects/"+projectApi[1]+"/health/?$").test(pathname))return null;
    const project=projects.find(item=>item.id===projectApi[1]);
    return project?{project,allowedProjectIds:[project.id]}:null;
  }
  const capabilityApi=pathname.match(/^\/api\/capabilities\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/|$)/);
  if(capabilityApi){
    const consumers=projects.filter(project=>project.capabilities?.includes(capabilityApi[1]));
    const protectedConsumers=consumers.filter(isProtected);
    if(!protectedConsumers.length)return null;
    return{project:protectedConsumers[0],allowedProjectIds:protectedConsumers.map(project=>project.id)};
  }
  if(pathname.startsWith("/api/")||pathname.startsWith("/_platform/"))return null;
  const project=[...projects].filter(item=>belongsToProject(pathname,item))
    .sort((a,b)=>projectBase(b).length-projectBase(a).length)[0];
  return project?{project,allowedProjectIds:[project.id]}:null;
}
function parseCookies(header:string|null){
  const cookies=new Map<string,string>();
  for(const part of (header??"").split(";")){
    const index=part.indexOf("=");
    if(index>0)cookies.set(part.slice(0,index).trim(),part.slice(index+1).trim());
  }
  return cookies;
}
async function hmacKey(secret:string){
  return crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
async function createSession(projectId:string,hostname:string,secret:string,now:number){
  const payload=base64UrlEncode(encoder.encode(JSON.stringify({projectId,hostname,exp:Math.floor(now/1000)+SESSION_SECONDS})));
  const signature=await crypto.subtle.sign("HMAC",await hmacKey(secret),encoder.encode(payload));
  return payload+"."+base64UrlEncode(new Uint8Array(signature));
}
async function hasSession(request:Request,allowedProjectIds:string[],hostname:string,secret:string,now:number){
  const cookies=parseCookies(request.headers.get("cookie"));
  for(const projectId of allowedProjectIds){
    const value=cookies.get(cookieName(projectId));
    if(!value)continue;
    const [payload,signature,...extra]=value.split(".");
    if(!payload||!signature||extra.length)continue;
    try{
      const valid=await crypto.subtle.verify("HMAC",await hmacKey(secret),base64UrlDecode(signature),encoder.encode(payload));
      if(!valid)continue;
      const data=JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))) as {projectId?:string;hostname?:string;exp?:number};
      if(data.projectId===projectId&&data.hostname===hostname&&typeof data.exp==="number"&&data.exp>Math.floor(now/1000))return true;
    }catch{}
  }
  return false;
}
function safeReturnTo(value:unknown,origin:string,project:ProjectCatalogueEntry){
  const fallback=projectBase(project)==="/"?"/":projectBase(project)+"/";
  if(typeof value!=="string"||!value.startsWith("/")||value.startsWith("//")||value.includes("\\"))return fallback;
  try{
    const target=new URL(value,origin);
    if(target.origin!==origin||!belongsToProject(target.pathname,project))return fallback;
    return target.pathname+target.search;
  }catch{return fallback;}
}
function escapeHtml(value:string){return value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]??char));}
function challengePage(siteKey:string,projectId:string,returnTo:string){
  const projectJson=JSON.stringify(projectId).replace(/</g,"\\u003c");
  const returnJson=JSON.stringify(returnTo).replace(/</g,"\\u003c");
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verify access</title><style>body{font:16px system-ui,sans-serif;min-height:100vh;display:grid;place-items:center;margin:0;background:#f7f7f8;color:#202124}.panel{max-width:28rem;padding:2rem;background:white;border:1px solid #ddd;border-radius:1rem;text-align:center}#status{min-height:1.5rem;color:#555}</style></head><body><main class="panel"><h1>Verify access</h1><p>Complete the security check to continue.</p><div class="cf-turnstile" data-sitekey="'+escapeHtml(siteKey)+'" data-action="'+ACTION+'" data-callback="onTurnstileSuccess"></div><p id="status" role="status" aria-live="polite"></p></main><script>const projectId='+projectJson+';const returnTo='+returnJson+';window.onTurnstileSuccess=async function(token){const status=document.getElementById("status");status.textContent="Verifying…";try{const response=await fetch("'+VERIFY_PATH+'",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({projectId,token,returnTo})});if(response.ok){location.replace(returnTo);return;}status.textContent="Verification failed. Please try again.";if(window.turnstile)window.turnstile.reset();}catch{status.textContent="Verification is temporarily unavailable. Please try again.";if(window.turnstile)window.turnstile.reset();}};</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></body></html>';
  return new Response(html,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","content-security-policy":"default-src 'none'; script-src 'self' https://challenges.cloudflare.com 'unsafe-inline'; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; connect-src 'self' https://challenges.cloudflare.com"}});
}

export function createTurnstileGate(projects:readonly ProjectCatalogueEntry[],options:GateOptions={}){
  const fetcher=options.fetcher??fetch;
  const now=options.now??Date.now;
  const byId=(id:string)=>projects.find(project=>project.id===id);
  return async(request:Request,rawEnv:unknown):Promise<Response|null>=>{
    const env=(rawEnv??{}) as TurnstileEnvironment;
    const url=new URL(request.url);
    let pathname:string;
    try{pathname=normalizeApiPath(url.pathname);}catch{return json({error:"Invalid request path."},400);}
    if(pathname===CHALLENGE_PATH){
      if(request.method!=="GET")return new Response("Method Not Allowed",{status:405,headers:{allow:"GET"}});
      const project=byId(url.searchParams.get("project")??"");
      if(!project||!isProtected(project))return new Response("Not Found",{status:404});
      const siteKey=asString(env.TURNSTILE_SITE_KEY);
      if(!siteKey||!asString(env.TURNSTILE_SECRET_KEY)||!sessionSecret(env.TURNSTILE_SESSION_SECRET))return json({error:"Turnstile is not configured."},503);
      return challengePage(siteKey,project.id,safeReturnTo(url.searchParams.get("return"),url.origin,project));
    }
    if(pathname===VERIFY_PATH){
      if(request.method!=="POST")return new Response("Method Not Allowed",{status:405,headers:{allow:"POST"}});
      if(request.headers.get("origin")!==url.origin||request.headers.get("sec-fetch-site")==="cross-site")return json({error:"Forbidden"},403);
      const siteSecret=asString(env.TURNSTILE_SECRET_KEY),signingSecret=sessionSecret(env.TURNSTILE_SESSION_SECRET);
      if(!asString(env.TURNSTILE_SITE_KEY)||!siteSecret||!signingSecret)return json({error:"Turnstile is not configured."},503);
      let body:{projectId?:unknown;token?:unknown;returnTo?:unknown};
      try{body=await request.json() as typeof body;}catch{return json({error:"Invalid verification request."},400);}
      if(typeof body.projectId!=="string"||typeof body.token!=="string"||!body.token||body.token.length>2048)return json({error:"Invalid verification request."},400);
      const project=byId(body.projectId);
      if(!project||!isProtected(project))return json({error:"Forbidden"},403);
      try{
        const params=new URLSearchParams({secret:siteSecret,response:body.token});
        const remoteIp=request.headers.get("cf-connecting-ip");
        if(remoteIp)params.set("remoteip",remoteIp);
        const response=await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
          method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:params,signal:AbortSignal.timeout(10000)
        });
        if(!response.ok)return json({error:"Verification unavailable."},503);
        const result=await response.json() as VerifyResult;
        if(result.success!==true||result.action!==ACTION||result.hostname!==url.hostname)return json({error:"Verification failed."},403);
        const value=await createSession(project.id,url.hostname,signingSecret,now());
        return new Response(null,{status:204,headers:{
          "cache-control":"no-store",
          "set-cookie":cookieName(project.id)+"="+value+"; Max-Age="+SESSION_SECONDS+"; Path=/; Secure; HttpOnly; SameSite=Lax"
        }});
      }catch{return json({error:"Verification unavailable."},503);}
    }
    const target=resolveProject(pathname,request.method.toUpperCase(),projects);
    if(!target||!isProtected(target.project))return null;
    const siteKey=asString(env.TURNSTILE_SITE_KEY),siteSecret=asString(env.TURNSTILE_SECRET_KEY),signingSecret=sessionSecret(env.TURNSTILE_SESSION_SECRET);
    if(!siteKey||!siteSecret||!signingSecret){
      const missing=[
        !siteKey?"TURNSTILE_SITE_KEY":null,
        !siteSecret?"TURNSTILE_SECRET_KEY":null,
        !signingSecret?"TURNSTILE_SESSION_SECRET (minimum 32 characters)":null
      ].filter((value):value is string=>value!==null);
      console.error("[workspace-turnstile] Protected route blocked because required Worker configuration is missing or invalid.",{missing});
      return json({error:"Protected access is temporarily unavailable. Configure the required Worker Turnstile settings: "+missing.join(", ")+"."},503);
    }
    if(await hasSession(request,target.allowedProjectIds,url.hostname,signingSecret,now()))return null;
    if(pathname.startsWith("/api/"))return json({error:"Turnstile verification required."},403);
    const challenge=new URL(CHALLENGE_PATH,url.origin);
    challenge.searchParams.set("project",target.project.id);
    challenge.searchParams.set("return",url.pathname+url.search);
    return Response.redirect(challenge,302);
  };
}
