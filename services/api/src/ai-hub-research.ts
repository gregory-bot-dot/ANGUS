import { TavilySearchError, type TavilySearchOptions, type TavilySearchResult } from "./tavily-search.js";
type ResearchEnvironment = { AI_HUB_API_URL?: string; AI_HUB_SERVICE_TOKEN?: string };
type LegacySearch = (query:string, options?:TavilySearchOptions)=>Promise<TavilySearchResult[]>;
export type DocumentaryCatalog = "crossref" | "arxiv" | "europe-pmc" | "wikipedia" | "wikidata";
export type DocumentaryReference = {
  catalog: DocumentaryCatalog; title: string; url: string; publishedDate: string | null;
  publicationType: string | null; attribution: string | null; license: string | null;
  status: "reference-only";
};
export type DocumentaryRequest = { catalog: DocumentaryCatalog; query: string };

// A bibliography is not proof of the claims in a publication. One catalogue
// per research pass, only for a clear documentary subject.
export function selectDocumentaryCatalog(subject: string, context: string): DocumentaryRequest | undefined {
  const text = subject + " " + context;
  if (/sans (?:utiliser|consulter|recherche|sources?)|n'utilise pas|uniquement (?:les )?sources? officielles/i.test(text)) return undefined;
  const query = subject.replace(/https?:\/\/[^\s]+/g, "").replace(/\s+/g," ").trim().slice(0,200);
  if (query.length < 3) return undefined;
  const catalog = /wikidata/i.test(text) ? "wikidata"
    : /arxiv|pr[eé]publications?/i.test(text) ? "arxiv"
    : /europe\s+pmc|biom[eé]dical|publications? m[eé]dicales?/i.test(text) ? "europe-pmc"
    : /crossref|scientifiques?|bibliograph|articles? de recherche|[eé]tudes? acad[eé]miques?/i.test(text) ? "crossref"
    : /wikip[eé]dia|encyclop[eé]dique/i.test(text) ? "wikipedia" : undefined;
  return catalog ? {catalog,query} : undefined;
}
type Registry = {services?: {id?: string}[]; managed_tavily?: {state?: string;service_id?: string}};
function normalizedURL(value:unknown):string|null {
  if(typeof value!=="string"||value.length>2048)return null;
  try { const url=new URL(value);if(url.protocol!=="https:"||url.username||url.password)return null;url.hash="";return url.href; }catch{return null;}
}
function error(status:number){
  if(status>=300&&status<400)return new TavilySearchError("Redirection AI HUB refusée (HTTP "+status+"). Aucun autre compte appelé.","UPSTREAM_ERROR");
  return new TavilySearchError(status===429?"Quota Tavily AI HUB atteint. Aucun recours à une autre clé.":status===403?"Recherche Tavily centralisée non autorisée dans AI HUB.":"Recherche centralisée AI HUB indisponible (HTTP "+status+").",status===429?"RATE_LIMITED":status===403?"NOT_ACTIVE":"UPSTREAM_ERROR");
}
// One discovery per advance request. The old independent connection remains
// available only before the owner explicitly opts in (or with an old Hub).
export function createAIHubResearch(env:ResearchEnvironment,legacy:LegacySearch){
  const base=env.AI_HUB_API_URL?.trim().replace(/\/+$/,""),token=env.AI_HUB_SERVICE_TOKEN?.trim();
  let registry: Promise<Registry | null> | undefined;
  let selected: Promise<string | null> | undefined;
  let rateLimited=false;
  let bibliographyStarted=false;
  const discover=()=>{
    if(!registry)registry=(async()=>{
      if(!base||!token)return null;
      let response:Response;
      try{response=await fetch(base+"/api/v1/apps/angus/services",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(8000),redirect:"manual"});}catch(e){const timeout=e instanceof Error&&(e.name==="TimeoutError"||e.name==="AbortError");throw new TavilySearchError(timeout?"Délai du registre AI HUB dépassé ; aucune autre clé n’est utilisée.":"Connexion au registre AI HUB impossible (réseau) ; aucune autre clé n’est utilisée.",timeout?"TIMEOUT":"UPSTREAM_ERROR");}
      if(!response.ok)throw error(response.status);
      return await response.json() as Registry;
    })();
    return registry;
  };
  const resolve=()=>{
    if(!selected)selected=(async()=>{
      const data=await discover();
      if(!data?.managed_tavily||data.managed_tavily.state==="not_configured")return null;
      if(data.managed_tavily.state==="enabled"&&typeof data.managed_tavily.service_id==="string"&&data.managed_tavily.service_id.length>0&&data.managed_tavily.service_id.length<=200)return data.managed_tavily.service_id;
      throw new TavilySearchError("Recherche Tavily centralisée désactivée ou non autorisée dans AI HUB.","NOT_ACTIVE");
    })();
    return selected;
  };
  const call=async(id:string,payload:Record<string,unknown>,timeout:number)=>{
    let response:Response;
    try{response=await fetch(base+"/api/v1/apps/angus/services/execute",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({service_id:id,...payload}),signal:AbortSignal.timeout(timeout),redirect:"manual"});}catch(e){throw new TavilySearchError("Délai ou réseau AI HUB indisponible ; aucun autre compte appelé.",e instanceof Error&&(e.name==="TimeoutError"||e.name==="AbortError")?"TIMEOUT":"UPSTREAM_ERROR");}
    if(!response.ok){if(response.status===429)rateLimited=true;throw error(response.status);}
    const data=await response.json() as {results?:Array<Record<string,unknown>>};
    if(!Array.isArray(data.results))throw new TavilySearchError("Résultats AI HUB invalides.","UPSTREAM_ERROR");
    return data.results;
  };
  return {
    async references(request: DocumentaryRequest): Promise<DocumentaryReference[]> {
      if(bibliographyStarted || !base || !token) return [];
      bibliographyStarted=true;
      try {
        const data=await discover();
        const matches=(data?.services??[]).filter(s=>typeof s.id==="string" && s.id.endsWith(":builtin:public-api-"+request.catalog));
        if(matches.length!==1)return [];
        const response=await fetch(base+"/api/v1/apps/angus/services/execute",{
          method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
          body:JSON.stringify({service_id:matches[0].id,query:request.query.slice(0,200),limit:3,...(["wikipedia","wikidata"].includes(request.catalog)?{language:"fr"}:{})}),
          signal:AbortSignal.timeout(14000),redirect:"manual"
        });
        if(!response.ok)return []; // independent quota: no retries, no effect on Tavily
        const result=await response.json() as {success?:boolean;service?:string;results?:Array<Record<string,unknown>>};
        if(result.success!==true||result.service!==request.catalog||!Array.isArray(result.results))return [];
        const str=(value:unknown,max:number)=>typeof value==="string"&&value.trim()?value.trim().slice(0,max):null;
        const seen=new Set<string>();
        return result.results.flatMap((row):DocumentaryReference[]=>{
          if(!row||typeof row!=="object")return [];
          const url=normalizedURL(row.url),title=str(row.title,300);
          if(!url||!title||seen.has(url))return [];
          seen.add(url);
          return [{catalog:request.catalog,title,url,publishedDate:str(row.published_date??row.updated_at,100),
            publicationType:str(row.publication_type,100),attribution:str(row.attribution,200),license:str(row.license,200),status:"reference-only"}];
        }).slice(0,3);
      } catch { return []; } // optional catalogue cannot block a mission
    },
    async search(query:string,options?:TavilySearchOptions):Promise<TavilySearchResult[]>{
      const id=await resolve();
      if(id===null)return legacy(query,options);
      if(rateLimited)throw error(429);
      const rows=await call(id,{action:"research-search",query,include_domains:options?.includeDomains??[]},18000);
      return rows.flatMap(row=>{
        const url=normalizedURL(row.url);
        if(!url||typeof row.title!=="string"||typeof row.content!=="string"||!row.content.trim())return [];
        return [{url,title:row.title.slice(0,500),content:row.content.slice(0,6000),score:typeof row.score==="number"?row.score:null,publishedDate:typeof row.published_date==="string"?row.published_date.slice(0,100):null}];
      }).slice(0,5);
    },
    async enrich(sources:TavilySearchResult[]):Promise<TavilySearchResult[]>{
      // One batch (up to three already discovered, deduplicated URLs). Search
      // evidence is preserved if extraction is optional and fails.
      const id=await resolve();
      if(id===null||!sources.length||rateLimited)return sources;
      const candidates=sources.filter(s=>normalizedURL(s.url)).slice(0,3);
      if(!candidates.length)return sources;
      const urls=candidates.map(s=>normalizedURL(s.url)!);
      try{
        const rows=await call(id,{action:"research-extract",urls},25000);
        const extracted=new Map<string,string>();
        for(const row of rows){const url=normalizedURL(row.url);if(url&&urls.includes(url)&&typeof row.content==="string"&&row.content.trim())extracted.set(url,row.content.trim().slice(0,2200));}
        return sources.map(source=>{
          const content=extracted.get(normalizedURL(source.url)??"");
          return content?{...source,content:source.content.slice(0,300)+"\nExtrait direct de la page : "+content}:source;
        });
      }catch(e){
        // A revocation is not a transient extraction problem.
        if(e instanceof TavilySearchError&&e.code==="NOT_ACTIVE")throw e;
        return sources;
      }
    }
  };
}

