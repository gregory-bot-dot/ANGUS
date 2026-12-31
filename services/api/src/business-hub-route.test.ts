import {describe,it,expect} from "vitest";
import {parseDrafts,validServiceToken,localDay,handleBusinessHubDaily} from "./business-hub-route.js";
describe("Business Hub read-only",()=>{
 it("refuses an unset or incorrect service secret",async()=>{const secret="a".repeat(32);expect(await validServiceToken("Bearer "+secret,secret)).toBe(true);expect(await validServiceToken("Bearer "+secret,undefined)).toBe(false);expect(await validServiceToken("Bearer "+"b".repeat(32),secret)).toBe(false)});
 it("keeps the integration closed by default",async()=>{const r=await handleBusinessHubDaily(new Request("https://example.test/api/v1/apps/business-hub/daily",{method:"POST"}),{DB:null as never});expect(r.status).toBe(503)});
 it("restricts drafts and never invents prices",()=>{const c={kind:"product",title:"A",source_url:"https://example.test/a",notes:"draft",no_upfront_possible:true,evidence_quality:"sufficient",profitability:80,demand:80,lowCompetition:80};const sources=[{url:c.source_url,title:"A",content:"evidence"}];const drafts=parseDrafts(JSON.stringify([c,{...c,title:"B",source_url:"https://other.test"},{...c,title:"C"},{...c,title:"D"},{...c,title:"E",kind:"idea",source_url:""},{...c,title:"F",kind:"idea",source_url:""}]),sources);expect(drafts).toHaveLength(3);expect(drafts.every(x=>x.price_cents===null)).toBe(true)});
 it("returns no filler",()=>{expect(parseDrafts("[]",[])).toEqual([]);expect(localDay(new Date("2027-01-01T23:30:00Z"))).toBe("2027-01-02")});
});
