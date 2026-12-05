import {createApiHandler} from "../platform/runtime/router.js";
import {buildType,capabilityModules,projectCatalog,projectModules} from "./generated/runtime-registry.js";
import type {RuntimeEnvironment} from "../platform/runtime/contracts.js";
const api=createApiHandler({capabilityModules,projectModules},buildType,projectCatalog);
export default{async fetch(request:Request,env:RuntimeEnvironment,ctx:ExecutionContext):Promise<Response>{const url=new URL(request.url);if(url.pathname==="/")return Response.redirect(new URL("/home",url),302);if(url.pathname==="/home")return Response.redirect(new URL("/home/",url),308);if(url.pathname.startsWith("/api/"))return api(request,env,ctx);return env.ASSETS.fetch(request);}};
