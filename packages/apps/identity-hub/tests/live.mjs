async function waitForHealth(baseUrl,sourceCommit) {
  let last="no response";
  for(let attempt=0;attempt<30;attempt++){
    try {
      const response=await fetch(new URL("/health",baseUrl),{redirect:"manual",signal:AbortSignal.timeout(5000)});
      last="HTTP "+response.status;
      if(response.ok){
        const health=await response.json();
        last+="; revision "+String(health.sourceCommit??"missing");
        if(health.application==="identity-hub"&&health.status==="ok"&&(!sourceCommit||health.sourceCommit===sourceCommit))return {response,health};
      }
    } catch(error) { last=error.message; }
    if(attempt<29)await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw new Error("Identity Hub did not become ready for source revision "+String(sourceCommit||"(unspecified)")+". Last response: "+last+".");
}

export async function runLiveTests({baseUrl,sourceCommit}) {
  const {response:healthResponse,health}=await waitForHealth(baseUrl,sourceCommit);
  const page=await fetch(new URL("/",baseUrl),{redirect:"manual",signal:AbortSignal.timeout(10000)});
  if(page.status!==200)throw new Error("Identity Hub page returned HTTP "+page.status+".");
  return {verified:true,url:baseUrl,sourceCommit:health.sourceCommit||null,healthStatus:healthResponse.status,pageStatus:page.status};
}
