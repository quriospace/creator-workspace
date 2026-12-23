import path from "node:path";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {readApplicationManifest,resolveProfile,resolveWithin,createOperationRequest,createOperationResult} from "@creator-workspace/platform-contracts";
export async function runLocalTests({applicationDirectory=process.cwd(),environment=process.env,runner=spawnSync,operationId}={}) {
  const request=createOperationRequest({operation:"test",applicationDirectory:path.resolve(applicationDirectory),environment});
  const startedAt=new Date().toISOString(),app=await readApplicationManifest(request.applicationDirectory),outcomes=[];
  for(const item of app.contract.tests.local){const result=runner(item.command,item.args||[],{cwd:app.root,env:{PATH:environment.PATH||"",HOME:environment.HOME||"",NODE_ENV:"test"},encoding:"utf8",stdio:"inherit"});if(result.error)throw result.error;if(result.status!==0)throw new Error("Local test group "+item.name+" failed with exit code "+result.status+".");outcomes.push({name:item.name,status:"success"});}
  return createOperationResult({operationId,operation:"test",application:app.application,status:"success",startedAt,data:{tests:outcomes}});
}
export async function runLiveTests({applicationDirectory=process.cwd(),profile,environment=process.env,operationId}={}) {
  const request=createOperationRequest({operation:"test:live",applicationDirectory:path.resolve(applicationDirectory),profile,environment});
  const startedAt=new Date().toISOString(),app=await readApplicationManifest(request.applicationDirectory),selected=resolveProfile(app.contract,profile),entry=app.contract.tests.live[selected.name];
  if(!entry)throw new Error("Application does not declare live tests for "+profile+".");
  const appBaseUrlName=app.application.id.toUpperCase().replace(/-/g,"_")+"_APP_BASE_URL";
  const baseUrl=environment[appBaseUrlName]||environment.APP_BASE_URL;
  if(typeof baseUrl!=="string"||!/^https:\/\//.test(baseUrl))throw new Error(appBaseUrlName+" (or APP_BASE_URL) must be an HTTPS deployment URL.");
  const modulePath=resolveWithin(app.root,entry,"Live test entry");
  const safeNames=["PATH","HOME","SystemRoot","TEMP","TMP","TMPDIR","NODE_ENV","CI","GITHUB_ACTIONS","APP_BASE_URL","SOURCE_COMMIT","CW_EXECUTION_PROFILE"];
  const safeEnvironment=Object.fromEntries(safeNames.filter(name=>typeof environment[name]==="string").map(name=>[name,environment[name]]));
  safeEnvironment.APP_BASE_URL=baseUrl;
  const previousEnvironment={...process.env};
  for(const name of Object.keys(process.env))delete process.env[name];
  Object.assign(process.env,safeEnvironment);
  let result;
  try {
    const module=await import(pathToFileURL(modulePath).href),run=module.runLiveTests||module.default;
    if(typeof run!=="function")throw new Error("Live test module must export runLiveTests().");
    result=await run(Object.freeze({application:app.application,profile,baseUrl,sourceCommit:environment.SOURCE_COMMIT||null}));
  } finally {
    for(const name of Object.keys(process.env))delete process.env[name];
    Object.assign(process.env,previousEnvironment);
  }
  if(result?.verified!==true)throw new Error("Live test module did not report verified: true.");
  return createOperationResult({operationId,operation:"test:live",application:app.application,profile,sourceCommit:environment.SOURCE_COMMIT||null,status:"success",startedAt,data:{live:result}});
}