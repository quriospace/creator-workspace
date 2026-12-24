async function waitForHealth(request,sourceCommit) {
  let last="no response";
  for(let attempt=0;attempt<30;attempt++){
    try {
      const response=await request("/health");
      last="HTTP "+response.status;
      if(response.status===200){
        const health=JSON.parse(response.body);
        last+="; revision "+String(health.sourceCommit??"missing");
        if(health.application==="idea-garden"&&health.status==="ok"&&(!sourceCommit||health.sourceCommit===sourceCommit))return {response,health};
      }
    } catch(error) { last=error.message; }
    if(attempt<29)await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw new Error("Idea Garden did not become ready for source revision "+String(sourceCommit||"(unspecified)")+". Last response: "+last+".");
}

async function waitForProtectedAsset(request,pathname) {
  let last="no response";
  for(let attempt=0;attempt<30;attempt++){
    try {
      const response=await request(pathname);
      last="HTTP "+response.status+(response.location?"; location "+response.location:"");
      if(response.status===302&&response.location?.includes("/_platform/turnstile/challenge"))return response;
    } catch(error) { last=error.message; }
    if(attempt<29)await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw new Error(pathname+" was not protected by the access gate after waiting for edge readiness. Last response: "+last+".");
}

async function waitForProtectedApi(request,pathname) {
  let last="no response";
  for(let attempt=0;attempt<30;attempt++){
    try {
      const response=await request(pathname,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title:"Community garden",note:"Shared planting tools"})});
      last="HTTP "+response.status+(response.body?"; "+response.body.slice(0,160):"");
      if(response.status===403)return response;
    } catch(error) { last=error.message; }
    if(attempt<29)await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw new Error(pathname+" was not protected by the access gate after waiting for edge readiness. Last response: "+last+".");
}

export async function runLiveTests({baseUrl,sourceCommit}) {
  const request=async(pathname,options={})=>{const response=await fetch(new URL(pathname,baseUrl),{...options,redirect:"manual",signal:AbortSignal.timeout(10000)});const body=["/health","/_platform/turnstile/challenge","/api/ideas/tags"].includes(pathname)?await response.text():null;return{pathname,status:response.status,location:response.headers.get("location"),body};};
  const {response:health,health:status}=await waitForHealth(request,sourceCommit);
  const [page,tags,challenge,script,styles]=await Promise.all([
    waitForProtectedAsset(request,"/"),
    waitForProtectedApi(request,"/api/ideas/tags"),
    request("/_platform/turnstile/challenge"),
    waitForProtectedAsset(request,"/app.js"),
    waitForProtectedAsset(request,"/styles.css")
  ]);
  if(page.status!==302||!page.location?.includes("/_platform/turnstile/challenge"))throw new Error("Unauthenticated page did not redirect to the Turnstile challenge.");
  if(tags.status!==403)throw new Error("Expected the Turnstile gate to reject an unauthenticated API request with HTTP 403; received HTTP "+tags.status+" ("+String(tags.body||"no response body").slice(0,240)+").");

  if(!["idea-tags","turnstile","data","ai"].every(id=>status.capabilities?.includes(id)))throw new Error("Idea Garden health response did not report the expected capabilities.");
  if(challenge.status!==200||!challenge.body?.includes("cf-turnstile")||!challenge.body.includes("project_access")||!challenge.body.includes("data-sitekey"))throw new Error("Turnstile challenge page did not render the expected widget.");
  return {verified:true,url:baseUrl,sourceCommit:status.sourceCommit||null,healthStatus:health.status,pageStatus:page.status,apiStatus:tags.status,challengeStatus:challenge.status};
}
