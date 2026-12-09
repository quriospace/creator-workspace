export type ProjectApiContext={
 request:Request;
 env:unknown;
 executionContext:{waitUntil(promise:Promise<unknown>):void};
 capabilities:Readonly<Record<string,unknown>>;
 buildType:"preview"|"production";
 projects:readonly {id:string;title:string;summary:string;category:string;version:string;path:string}[];
};
type BootstrapSchemaProperty={type:"string"|"integer"|"number"|"boolean"|"object"|"array";description?:string;enum?:string[];minimum?:number;maximum?:number;minLength?:number;maxLength?:number;properties?:Record<string,BootstrapSchemaProperty>;required?:string[];additionalProperties?:boolean};
export type BrowserBootstrapContext={projectId:string;browser:{navigate(url:string):Promise<unknown>;click(selector:string):Promise<unknown>;fill(selector:string,value:string):Promise<unknown>;press(key:string):Promise<unknown>;waitFor(options:{selector?:string;text?:string;timeoutMs?:number}):Promise<unknown>;snapshot():Promise<unknown>}};
export type BrowserBootstrap={id:string;name:string;description:string;inputSchema:{type:"object";properties?:Record<string,BootstrapSchemaProperty>;required?:string[];additionalProperties?:boolean};run(input:Record<string,unknown>,context:BrowserBootstrapContext):Promise<unknown>|unknown};
export type ProjectModule={kind:"project";id:string;routes:Array<{method:string;path:string;handler:(context:ProjectApiContext)=>Response|Promise<Response>}>;browserBootstraps?:BrowserBootstrap[]};
