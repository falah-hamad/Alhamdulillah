import test from "node:test";
import assert from "node:assert/strict";
import {sections,searchTools} from "../src/studio/navigation";
import {tabNames,tabs} from "../src/studio/tabs";

test("toolbox covers every editor section once and indexes its children",()=>{
 assert.deepEqual(sections.flatMap(g=>g.items).sort(),[...tabNames].sort());
 const all=searchTools("");
 assert.equal(all.length,tabNames.reduce((n,k)=>n+tabs[k].length,0));
 for(const {tab,sub} of all)assert.ok(searchTools(tab+" "+sub).some(t=>t.tab===tab&&t.sub===sub));
});
test("search accepts Iraqi wording, paper widths and common export names",()=>{
 for(const [word,sub] of [["لوجو","الشعار"],["حرارية 58","حجم الورقة"],["Pdf","تنزيل ومشاركة"],["الواصل","التسديد"],["الاعمده","الأعمدة"],["باركود","الرموز"]]){
  assert.ok(searchTools(word).some(x=>x.sub===sub),word);
 }
 assert.equal(searchTools("zzxz").length,0)
});
