import type {CapabilityModule} from "../../../platform/runtime/contracts.js";
export const capability:CapabilityModule={kind:"capability",id:"clock",createServices:()=>({now:()=>new Date().toISOString()}),routes:[{method:"GET",path:"/",handler:({capabilities})=>Response.json({capability:"clock",now:(capabilities.clock as {now:()=>string}).now()})}]};
