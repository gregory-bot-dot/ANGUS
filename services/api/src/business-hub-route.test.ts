import {describe,it,expect} from "vitest";
import {parseDrafts,validServiceToken,localDay,dailyQueries,handleBusinessHubDaily,handleBusinessHubAssist,BUSINESS_HUB_ASSIST_DAILY_LIMIT} from "./business-hub-route.js";
describe("Business Hub read-only",()=>{
 it("refuses an unset or incorrect service secret",async()=>{const secret="a".repeat(32);expect(await validServiceToken("Bearer "+secret,secret)).toBe(true);expect(await validServiceToken("Bearer "+secret,undefined)).toBe(false);expect(await validServiceToken("Bearer "+"b".repeat(32),secret)).toBe(false)});
 it("keeps the integration closed by default",async()=>{const r=await handleBusinessHubDaily(new Request("https://example.test/api/v1/apps/business-hub/daily",{method:"POST"}),{DB:null as never});expect(r.status).toBe(503)});
 const excerpt="A source excerpt with enough characters for evidence.";
 const sources=["https://shop.test/one","https://shop.test/two","https://shop.test/three","https://terms.test/affiliate","https://competitor.test/new","https://market.test/idea"].map(url=>({url,title:"Synthetic fixture",content:excerpt}));
 const proof=(role:string,url:string)=>({role,url,excerpt});
 const base={kind:"product",title:"A",source_url:sources[0].url,business_model:"affiliate",risk_status:"review",no_upfront_possible:true,evidence_quality:"sufficient",profitability:80,demand:80,lowCompetition:80,description:"Description test produit",budget:"Commission à déterminer",competition:"Comparaison à vérifier",risks:"Conformité à vérifier",article:"Guide article exemple",video:"Tutoriel vidéo exemple"};
 const product=(i:number,score=80)=>({...base,title:"Produit "+i,source_url:sources[i].url,profitability:score,demand:score,lowCompetition:score,proof:[proof("product",sources[i].url),proof("terms",sources[3].url),proof("comparison",sources[4].url)]});
 const idea={...base,kind:"idea",title:"Carnet original",business_model:"digital",source_url:sources[5].url,proof:[proof("market",sources[5].url)]};
 it("ranks only sourced drafts, limits each kind and never confirms prices",()=>{
  const drafts=parseDrafts(JSON.stringify([product(0,72),product(1,90),product(2,95),idea,{...idea,title:"Other idea"},product(2,93)]),sources);
  expect(drafts).toHaveLength(3);expect(drafts.slice(0,2).map(d=>d.title)).toEqual(["Produit 2","Produit 1"]);
  expect(drafts.every(x=>x.price_cents===null&&x.notes.includes("non vérifié"))).toBe(true);
  expect(drafts[0].notes).toContain("19/20");expect(drafts[0].notes).toContain("Périodes favorables à vérifier : Non documenté");
 });
 it("rejects invented evidence, absent terms or competition, and upfront resale",()=>{
  const good=product(0);const fake={...good,proof:[{...good.proof[0],excerpt:"This text was invented and is not in the source"},...good.proof.slice(1)]};
  const missing={...good,proof:good.proof.slice(0,2)};
  const wrongDomain={...good,proof:[...good.proof.slice(0,2),proof("comparison",sources[1].url)]};
  const resale={...good,business_model:"dropshipping"};
  const noBudget={...good,no_upfront_possible:false};
  const unsafe={...good,risk_status:"blocked"};
  expect(parseDrafts(JSON.stringify([fake,missing,wrongDomain,resale,noBudget,unsafe]),sources)).toEqual([]);
 });
 it("rotates animal groups on Paris calendar dates and bounds search count",()=>{
  const days=["2027-01-01","2027-01-02","2027-01-03","2027-01-04"];
  expect(new Set(days.map(d=>dailyQueries(d)[0])).size).toBe(4);
  expect(days.every(d=>dailyQueries(d).length===2)).toBe(true);
 });
 it("includes bounded seasonal and pack hypotheses without reconfirming them",()=>{const r=parseDrafts(JSON.stringify([{...product(0),seasonality:"Hypothèse : hiver",bundles:"Hypothèse : lot de jeux",keywords:"jeu chien",availability:"Non documenté"}]),sources);expect(r[0].notes).toContain("Périodes favorables à vérifier : Hypothèse : hiver");expect(r[0].notes).toContain("Packs complémentaires à étudier : Hypothèse : lot de jeux");});
 it("interactive route is opt-in and limited",async()=>{expect(BUSINESS_HUB_ASSIST_DAILY_LIMIT).toBe(3);const r=await handleBusinessHubAssist(new Request("https://example.test/api/v1/apps/business-hub/assist",{method:"POST"}),{DB:null as never});expect(r.status).toBe(503)});
 it("returns no filler",()=>{expect(parseDrafts("[]",[])).toEqual([]);expect(localDay(new Date("2027-01-01T23:30:00Z"))).toBe("2027-01-02")});
});
