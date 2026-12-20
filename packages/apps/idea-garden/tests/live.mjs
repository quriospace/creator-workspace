export async function runLiveTests({baseUrl,sourceCommit}) {
  const request=async(pathname,options={})=>{const response=await fetch(new URL(pathname,baseUrl),{...options,redirect:"manual"});const body=["/health","/_platform/turnstile/challenge"].includes(pathname)?await response.text():null;return{pathname,status:response.status,location:response.headers.get("location"),body};};
  let [page,health,tags,challenge,script,styles]=await Promise.all([
    request("/"),request("/health"),request("/api/ideas/tags",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title:"Community garden",note:"Shared planting tools"})}),
    request("/_platform/turnstile/challenge"),request("/app.js"),request("/styles.css")
  ]);
  if(page.status!==302||!page.location?.includes("/_platform/turnstile/challenge"))throw new Error("Unauthenticated page did not redirect to the Turnstile challenge.");
  if(tags.status!==403)throw new Error("Unauthenticated API request was not rejected.");
  for(const result of [script,styles])if(result.status!==302||!result.location?.includes("/_platform/turnstile/challenge"))throw new Error(result.pathname+" was not protected by the access gate.");
  if(health.status!==200)throw new Error("Idea Garden health check returned HTTP "+health.status+".");
  let status;try{status=JSON.parse(health.body);}catch{throw new Error("Idea Garden health response was not valid JSON.");}
  if(status.application!=="idea-garden"||status.status!=="ok"||!["idea-tags","turnstile","data","ai"].every(id=>status.capabilities?.includes(id)))throw new Error("Idea Garden health response did not report the expected capabilities.");
  if(sourceCommit&&status.sourceCommit!==sourceCommit)throw new Error("Idea Garden reports a different deployed source revision.");
  if(challenge.status!==200||!challenge.body?.includes("cf-turnstile")||!challenge.body.includes("project_access")||!challenge.body.includes("data-sitekey"))throw new Error("Turnstile challenge page did not render the expected widget.");
  return {verified:true,url:baseUrl,sourceCommit:status.sourceCommit||null,healthStatus:health.status,pageStatus:page.status,apiStatus:tags.status,challengeStatus:challenge.status};
}