export async function runLiveTests({baseUrl,sourceCommit}) {
  const healthResponse=await fetch(new URL("/health",baseUrl),{redirect:"manual"});
  if(!healthResponse.ok)throw new Error("Identity Hub health check returned HTTP "+healthResponse.status+".");
  const health=await healthResponse.json();
  if(health.application!=="identity-hub"||health.status!=="ok")throw new Error("Identity Hub health response is invalid.");
  if(sourceCommit&&health.sourceCommit!==sourceCommit)throw new Error("Identity Hub reports a different deployed source revision.");
  const page=await fetch(new URL("/",baseUrl),{redirect:"manual"});
  if(page.status!==200)throw new Error("Identity Hub page returned HTTP "+page.status+".");
  return {verified:true,url:baseUrl,sourceCommit:health.sourceCommit||null,healthStatus:healthResponse.status,pageStatus:page.status};
}