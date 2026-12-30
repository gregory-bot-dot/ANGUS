import { afterEach, describe, expect, it, vi } from "vitest";
import { createAIHubResearch } from "./ai-hub-research.js";
import type { TavilySearchResult } from "./tavily-search.js";
const env={AI_HUB_API_URL:"https://hub.example",AI_HUB_SERVICE_TOKEN:"test-only"};
const source:TavilySearchResult={url:"https://nasa.gov/moon",title:"Lune",content:"Extrait initial",score:1,publishedDate:null};
afterEach(()=>vi.unstubAllGlobals());
describe("AI HUB managed documentary research",()=>{
  it("uses the registered grant, shares discovery and enriches only matched pages",async()=>{
    const legacy=vi.fn(async()=>[source]);
    const calls:Record<string,unknown>[]=[];
    const fetcher=vi.fn(async (url:string,options:RequestInit)=>{
      expect((options.headers as Record<string,string>).Authorization).toBe("Bearer test-only");
      // Cloudflare Workers without fetch_redirect_error reject redirect:"error".
      if(options.redirect!=="manual")throw new TypeError("Invalid redirect value");
      if(url.endsWith("/services"))return Response.json({managed_tavily:{state:"enabled",service_id:"tavily-owner"}});
      const body=JSON.parse(String(options.body));calls.push(body);
      return Response.json({results:body.action==="research-search"?[{...source,published_date:null}]:[{url:source.url,content:"Texte officiel"},{url:"https://other.example/",content:"Ignore"}]});
    });vi.stubGlobal("fetch",fetcher);
    const research=createAIHubResearch(env,legacy);
    const [first]=await Promise.all([research.search("Lune",{includeDomains:["nasa.gov"]}),research.search("Marées")]);
    const enriched=await research.enrich(first);
    expect(fetcher).toHaveBeenCalledTimes(4);expect(legacy).not.toHaveBeenCalled();
    expect(calls[0]).toMatchObject({service_id:"tavily-owner",action:"research-search",include_domains:["nasa.gov"]});
    expect(calls[2]).toMatchObject({action:"research-extract",urls:[source.url]});
    expect(enriched[0]?.content).toContain("Texte officiel");expect(enriched[0]?.content).toContain(source.content);
  });
  it("does not bypass revocation or quota using another key",async()=>{
    const legacy=vi.fn(async()=>[source]);let state="disabled";
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/services")?Response.json({managed_tavily:{state,service_id:"id"}}):new Response("",{status:429})));
    await expect(createAIHubResearch(env,legacy).search("Lune")).rejects.toMatchObject({code:"NOT_ACTIVE"});
    state="enabled";await expect(createAIHubResearch(env,legacy).search("Lune")).rejects.toMatchObject({code:"RATE_LIMITED"});
    expect(legacy).not.toHaveBeenCalled();
  });
  it("keeps the existing search until opt-in, without extraction",async()=>{
    const legacy=vi.fn(async()=>[source]);const fetcher=vi.fn(async()=>Response.json({managed_tavily:{state:"not_configured"}}));vi.stubGlobal("fetch",fetcher);
    const research=createAIHubResearch(env,legacy);expect(await research.enrich(await research.search("Lune"))).toEqual([source]);expect(legacy).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("keeps snippets on failed optional extraction",async()=>{
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>url.endsWith("/services")?Response.json({managed_tavily:{state:"enabled",service_id:"id"}}):new Response("",{status:429})));
    expect(await createAIHubResearch(env,async()=>[]).enrich([source])).toEqual([source]);
  });
  it("rejects redirect responses at discovery and execution without following or invoking legacy",async()=>{
    const legacy=vi.fn(async()=>[source]);
    for(const status of [301,302,303,307,308]){
      const redirect=()=>new Response(null,{status,headers:{Location:"https://other.example/"}});
      const fetcher=vi.fn(async(_url:string,options:RequestInit)=>{expect(options.redirect).toBe("manual");return redirect()});
      vi.stubGlobal("fetch",fetcher);
      await expect(createAIHubResearch(env,legacy).search("Lune")).rejects.toMatchObject({code:"UPSTREAM_ERROR",message:expect.stringContaining("Redirection AI HUB refusée")});
      expect(fetcher).toHaveBeenCalledTimes(1);
      const execute=vi.fn(async(url:string,options:RequestInit)=>{expect(options.redirect).toBe("manual");return url.endsWith("/services")?Response.json({managed_tavily:{state:"enabled",service_id:"id"}}):redirect()});
      vi.stubGlobal("fetch",execute);
      await expect(createAIHubResearch(env,legacy).search("Lune")).rejects.toMatchObject({code:"UPSTREAM_ERROR",message:expect.stringContaining("Redirection AI HUB refusée")});
      expect(execute).toHaveBeenCalledTimes(2);
    }
    expect(legacy).not.toHaveBeenCalled();
  });
  it("distinguishes registry timeouts from network failures without using another key",async()=>{
    const legacy=vi.fn(async()=>[source]);
    vi.stubGlobal("fetch",vi.fn(async()=>{throw new DOMException("timeout","TimeoutError")}));
    await expect(createAIHubResearch(env,legacy).search("Lune")).rejects.toMatchObject({code:"TIMEOUT"});
    vi.stubGlobal("fetch",vi.fn(async()=>{throw new TypeError("network detail with secret")}));
    await expect(createAIHubResearch(env,legacy).search("Lune")).rejects.toMatchObject({code:"UPSTREAM_ERROR",message:expect.not.stringContaining("secret")});
    expect(legacy).not.toHaveBeenCalled();
  });
});
