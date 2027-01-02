import { test, expect } from "vitest";
import { handleStudioText } from "./studio-text-route.js";
const req = (body:unknown, method="POST")=>new Request("https://angus.test/api/v1/apps/studio/text",{method, ...(method==="POST"?{body:JSON.stringify(body)}:{})});
const input={system:"Retourne JSON",user:"Une histoire"};
test("studio text requires authenticated read permission, rejects actions, no unauthorized completion",async()=>{
 let calls=0;
 const complete=async()=>{calls++;return {text:"ok",provider:"openrouter",model:"openrouter/free",billingPolicy:"free-only"}};
 expect((await handleStudioText(req(input),{authorize:async()=>null,complete})).status).toBe(401);
 expect((await handleStudioText(req(input),{authorize:async()=>({userId:"u",canRead:false}),complete})).status).toBe(403);
 expect((await handleStudioText(req({...input,tools:["execute"]}),{authorize:async()=>({userId:"u",canRead:true}),complete})).status).toBe(400);
 expect(calls).toBe(0);
});
test("studio text calls the verified user's free completion once; rejects unconfirmed billing and quotas",async()=>{
 let calls=0;
 const authorize=async()=>({userId:"u",canRead:true});
 const ok=await handleStudioText(req(input),{authorize,complete:async(uid,message)=>{calls++;expect(uid).toBe("u");expect(message).toContain("Une histoire");expect(message).toContain("Aucun outil");return {text:"ok",provider:"openrouter",model:"openrouter/free",billingPolicy:"free-only"};}});
 expect(ok.status).toBe(200);expect((await ok.json()).metadata.billingPolicy).toBe("free-only");expect(calls).toBe(1);
 const rejected=await handleStudioText(req(input),{authorize,complete:async()=>({text:"ok",provider:"other",model:"paid",billingPolicy:"unknown"})});
 expect(rejected.status).toBe(502);
 const quota=await handleStudioText(req(input),{authorize,complete:async()=>{throw Object.assign(Error("limit"),{status:429});}});
 expect(quota.status).toBe(429);
});
