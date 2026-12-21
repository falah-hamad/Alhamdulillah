import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {arabicFonts,printFonts,usedFonts} from "../src/studio/invoiceFonts";
import {block,design,parseDesign,sample,cellStyle} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import type {SystemSettings} from "../src/types";
test("table, column, header, row and individual font overrides survive saving",()=>{
 const d=design(),t=block("table");t.font="Amiri";t.only="التسلسل";d.blocks=[t];
 for(const [key,font] of Object.entries({"row:-1":"Reem Kufi","col:4":"Aref Ruqaa","col:2":"Lalezar","row:1":"Mirza","cell:1:2":"Marhey"})){
  t.styles[key]={...cellStyle(),font}
 }
 const saved=parseDesign(JSON.stringify(d)),ctx={font:"",measureText:(v:string)=>({width:v.length} as TextMetrics)};
 const page=layout(saved,sample(),{} as SystemSettings,ctx).pages[0];
 const at=(row:number,index:number)=>page.boxes.find(q=>q.row===row&&q.index===index)!;
 assert.equal(at(0,0).b.font,"Amiri");assert.equal(at(-1,2).b.font,"Reem Kufi");
 assert.equal(at(0,4).b.font,"Aref Ruqaa");assert.equal(at(0,2).b.font,"Lalezar");
 assert.equal(at(1,1).b.font,"Mirza");assert.equal(at(1,2).b.font,"Marhey");
 assert.equal(at(0,4).lines[0],"1");assert.ok(usedFonts(saved).includes("Marhey"))
});
test("print embeds the bundled Arabic and Western digit subsets for each family",async()=>{
 const before=globalThis.fetch;
 try{
  globalThis.fetch=async path=>new Response(readFileSync("public"+path));
  for(const name of Object.keys(arabicFonts)){
   const css=await printFonts({...design(),font:name});
   assert.ok(css.includes(name));assert.ok(!css.includes("https://"));
   assert.ok((css.match(/data:font\/woff2;base64,d09GMg/g)||[]).length>=2);
  }
 }finally{globalThis.fetch=before}
});
