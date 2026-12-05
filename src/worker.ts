import {createApiHandler} from "../platform/runtime/router.js";
import {capabilityModules,projectModules} from "./generated/runtime-registry.js";
import type {RuntimeEnvironment} from "../platform/runtime/contracts.js";
const api=createApiHandler({capabilityModules,projectModules});
export default {async fetch(request:Request,env:RuntimeEnvironment,ctx:ExecutionContext):Promise<Response>{if(new URL(request.url).pathname.startsWith("/api/"))return api(request,env,ctx);return env.ASSETS.fetch(request);}};
