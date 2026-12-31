import { afterEach, describe, expect, it, vi } from "vitest";
import { createAIHubResearch, selectDocumentaryCatalog } from "./ai-hub-research.js";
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


describe("Complementary documentary catalogues",()=>{
  it("chooses one appropriate catalogue and respects exclusions",()=>{
    expect(selectDocumentaryCatalog("Les volcans","publications scientifiques")?.catalog).toBe("crossref");
    expect(selectDocumentaryCatalog("Les marées","prépublications arXiv")?.catalog).toBe("arxiv");
    expect(selectDocumentaryCatalog("Sommeil","études biomédicales")?.catalog).toBe("europe-pmc");
    expect(selectDocumentaryCatalog("Louis XIV","fiche encyclopédique")?.catalog).toBe("wikipedia");
    expect(selectDocumentaryCatalog("Louis XIV","Wikidata")?.catalog).toBe("wikidata");
    expect(selectDocumentaryCatalog("Lune","uniquement sources officielles")).toBeUndefined();
  });
  const id="owner:builtin:public-api-crossref";
  const request={catalog:"crossref" as const,query:"Volcanic gases"};
  it("uses the same registry, saves metadata only, and avoids repeated calls",async()=>{
    const calls:Record<string,unknown>[]=[];
    const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
      expect(init.redirect).toBe("manual");
      if(url.endsWith("/services"))return Response.json({services:[{id}],managed_tavily:{state:"enabled",service_id:"tavily"}});
      const body=JSON.parse(String(init.body));calls.push(body);
      if(body.service_id===id)return Response.json({success:true,service:"crossref",results:[
        {title:"Volcanic gases",url:"https://doi.org/10.1000/test",publication_type:"journal-article",published_date:"2020",content:"Untrusted abstract"},
        {title:"Duplicate",url:"https://doi.org/10.1000/test"},
        {title:"Invalid",url:"http://example.org"},
      ]});
      return Response.json({results:[source]});
    });vi.stubGlobal("fetch",fetcher);
    const research=createAIHubResearch(env,vi.fn(async()=>[]));
    const [references,web]=await Promise.all([research.references(request),research.search("Volcanic gases")]);
    expect(references).toEqual([{catalog:"crossref",title:"Volcanic gases",url:"https://doi.org/10.1000/test",publicationType:"journal-article",publishedDate:"2020",attribution:null,license:null,status:"reference-only"}]);
    expect(web).toHaveLength(1);
    expect(await research.references(request)).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(calls).toContainEqual({service_id:id,query:"Volcanic gases",limit:3});
  });
  it("does not bypass missing or ambiguous authorization",async()=>{
    for(const services of [[],[{id:"manual"}],[{id},{id:"two:builtin:public-api-crossref"}]]){
      const fetcher=vi.fn(async()=>Response.json({services}));vi.stubGlobal("fetch",fetcher);
      expect(await createAIHubResearch(env,async()=>[]).references(request)).toEqual([]);
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });
  it("keeps Tavily working when the public catalogue quota is exhausted",async()=>{
    vi.stubGlobal("fetch",vi.fn(async(url:string,init:RequestInit)=>{
      if(url.endsWith("/services"))return Response.json({services:[{id}],managed_tavily:{state:"enabled",service_id:"tavily"}});
      return JSON.parse(String(init.body)).service_id===id?new Response("",{status:429}):Response.json({results:[source]});
    }));
    const research=createAIHubResearch(env,async()=>[]);
    expect(await research.references(request)).toEqual([]);
    expect(await research.search("Lune")).toHaveLength(1);
  });
});
