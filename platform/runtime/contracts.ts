export type RuntimeExecutionContext = { waitUntil(promise: Promise<unknown>): void };
export type CapabilityServices = Readonly<Record<string, unknown>>;
export type ApiContext<Env=unknown> = { request: Request; env: Env; executionContext: RuntimeExecutionContext; capabilities: CapabilityServices };
export type ApiHandler<Env=unknown> = (context: ApiContext<Env>) => Response | Promise<Response>;
export type ApiRoute<Env=unknown> = { method: string; path: string; handler: ApiHandler<Env> };
export type CapabilityModule<Env=unknown> = { kind:"capability"; id:string; dependencies?:string[]; createServices?:(context:ApiContext<Env>)=>unknown|Promise<unknown>; routes?:ApiRoute<Env>[] };
export type ProjectModule<Env=unknown> = { kind:"project"; id:string; capabilities?:string[]; routes?:ApiRoute<Env>[] };
export type RuntimeModuleRegistry<Env=unknown> = { capabilityModules:CapabilityModule<Env>[]; projectModules:ProjectModule<Env>[] };
export type RuntimeEnvironment = { ASSETS:{fetch(request:Request):Promise<Response>}; [key:string]:unknown };
