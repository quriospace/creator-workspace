export type ProjectApiContext={
 request:Request;
 env:unknown;
 executionContext:{waitUntil(promise:Promise<unknown>):void};
 capabilities:Readonly<Record<string,unknown>>;
 buildType:"preview"|"production";
 projects:readonly {id:string;title:string;summary:string;category:string;version:string;path:string}[];
};
export type ProjectModule={kind:"project";id:string;routes:Array<{method:string;path:string;handler:(context:ProjectApiContext)=>Response|Promise<Response>}>};
