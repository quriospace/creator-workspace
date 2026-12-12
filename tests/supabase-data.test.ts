import {test} from "node:test";
import assert from "node:assert/strict";
import {createWorkspaceDataCapability} from "../capabilities/supabase-data/client/index.js";

function fixture(){
  const calls:{method:string;args?:unknown}[]=[];
  const client={auth:{
    signInWithPassword:async(args:unknown)=>{calls.push({method:"signInWithPassword",args});return{data:{session:{access_token:"signed-in"}},error:null};},
    signUp:async(args:unknown)=>{calls.push({method:"signUp",args});return{data:{user:{id:"user-1"}},error:null};},
    signInWithOAuth:async(args:unknown)=>{calls.push({method:"signInWithOAuth",args});return{data:{url:"https://auth.example.test"},error:null};},
    signInAnonymously:async(args:unknown)=>{calls.push({method:"signInAnonymously",args});return{data:{session:{access_token:"anonymous"}},error:null};},
    signOut:async()=>{calls.push({method:"signOut"});return{error:null};}
  }};
  return{calls,client};
}

test("login and anonymous login are disabled by default",async()=>{
  const {client}=fixture();
  const data=createWorkspaceDataCapability(()=>client,"demo");
  await assert.rejects(data.signInWithPassword("user@example.test","password"),/disabled/);
  await assert.rejects(data.signUpWithPassword("user@example.test","password"),/disabled/);
  await assert.rejects(data.signInWithOAuth("github"),/disabled/);
  await assert.rejects(data.startAnonymousDemo("captcha-token"),/disabled/);
  await assert.rejects(data.signOut(),/disabled/);
});

test("email/password login can be enabled independently",async()=>{
  const {client,calls}=fixture();
  const data=createWorkspaceDataCapability(()=>client,"demo",{login:true});
  assert.deepEqual(await data.signInWithPassword("user@example.test","password"),{access_token:"signed-in"});
  assert.deepEqual(await data.signUpWithPassword("user@example.test","password"),{user:{id:"user-1"}});
  assert.deepEqual(await data.signInWithOAuth("github"),{url:"https://auth.example.test"});
  await data.signOut();
  assert.deepEqual(calls.map(call=>call.method),["signInWithPassword","signUp","signInWithOAuth","signOut"]);
  await assert.rejects(data.startAnonymousDemo("captcha-token"),/disabled/);
});

test("anonymous login can be enabled independently and still requires CAPTCHA",async()=>{
  const {client,calls}=fixture();
  const data=createWorkspaceDataCapability(()=>client,"demo",{anonymousLogin:true});
  await assert.rejects(data.startAnonymousDemo(""),/CAPTCHA token/);
  assert.deepEqual(await data.startAnonymousDemo("fresh-captcha-token"),{access_token:"anonymous"});
  assert.deepEqual(calls,[{method:"signInAnonymously",args:{options:{captchaToken:"fresh-captcha-token"}}}]);
  await assert.rejects(data.signInWithPassword("user@example.test","password"),/disabled/);
});
