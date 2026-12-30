import {describe,it,expect} from "vitest";
import {creativeDiscoveryEvidence} from "./ai-hub-services.js";
describe("creative discovery evidence",()=>{
 it("exposes only real encyclopedia results for the opt-in request",()=>{
   const data={success:true,service:"wikipedia",results:[{title:"Lune",url:"https://fr.wikipedia.org/wiki/Lune",content:"Extrait",attribution:"Wikipedia — Lune",license:"CC BY-SA"},{title:"fake",url:"https://example.com/wiki/Lune",content:"non"}]};
   const context="SOURCE AI HUB — Wikipedia ; paramètres : {}. DONNÉES : "+JSON.stringify(data);
   expect(creativeDiscoveryEvidence("WHAT_IF_LAB_DISCOVERY_V1\nTest",context)).toEqual([data.results[0]]);
   expect(creativeDiscoveryEvidence("ordinary conversation",context)).toBeUndefined();
   expect(creativeDiscoveryEvidence("WHAT_IF_LAB_DISCOVERY_V1\nTest","DIAGNOSTIC")).toEqual([]);
 });
});
