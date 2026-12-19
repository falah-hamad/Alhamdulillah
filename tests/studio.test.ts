import test from "node:test";
import assert from "node:assert/strict";
import {preset,sample,sale,block,parseDesign,column} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import {tabNames,tabs} from "../src/studio/tabs";
import type {Invoice,SystemSettings} from "../src/types";
const s={currency:"د.ع",companyName:"ماستر"} as SystemSettings;
const ctx={font:"",measureText:(v:string)=>({width:v.length*2} as TextMetrics)};
test("all studio sections and safe preset round trip",()=>{
 assert.equal(tabNames.length,16);
 for(const k of tabNames)assert.ok(tabs[k].length);
 const d=preset("sales");
 assert.deepEqual(parseDesign(JSON.stringify(d)),d);
 assert.throws(()=>parseDesign(JSON.stringify({...d,blocks:[d.blocks[0],d.blocks[0]]})));
 assert.throws(()=>parseDesign(JSON.stringify({...d,width:0})));
});
test("dynamic rows print once, repeat headers and reserve footer",()=>{
 const d=preset("sales");
 d.footer=16;d.blocks.push({...block("text","توقيع","footer"),h:10,repeat:"الكل"});
 for(const n of [1,10,100]){
  const doc=sample(n);
  doc.rows.forEach((r,i)=>r[0]=String(i));
  const {pages}=layout(d,doc,s,ctx);
  if(n===100)assert.ok(pages.length>1);
  const flat=pages.flatMap(p=>p.boxes);
  assert.deepEqual(flat.filter(b=>b.b.type==="table"&&!b.head&&b.index===0).map(b=>b.lines.join("")),doc.rows.map(r=>r[0]));
  assert.equal(flat.filter(b=>b.lines.includes("المتبقي")&&b.b.type==="totals").length,1);
  for(const p of pages){
   assert.ok(p.boxes.some(b=>b.lines.includes("توقيع")));
   assert.ok(p.boxes.every(b=>b.y+b.h<=p.height+.001));
   const table=p.boxes.filter(b=>b.b.type==="table");
   if(table.length)assert.ok(table[0].head);
  }
 }
});
test("thermal auto length and selected columns",()=>{
 const d=preset("sales","حراري 58"),b=d.blocks.find(b=>b.type==="table")!;
 b.only="الباركود";b.columns[0]={...column(),hidden:true};b.columns[4]={...column(),order:0};
 const p=layout(d,sample(1),s,ctx).pages[0];
 assert.equal(p.width,58);assert.ok(p.height<d.height);
 assert.equal(p.boxes.find(x=>x.b.type==="table")?.index,4);
 assert.ok(!p.boxes.some(x=>x.b.type==="table"&&x.index===0));
});
test("print totals follow the same ledger, zero discount, partial and full payments",()=>{
 for(const paid of [92000,592000]){
  const doc=sale({items:[{details:"سلعة",quantity:1,unitPrice:592000,total:592000},{isPaymentRow:true,total:paid}]} as Invoice);
  assert.equal(doc.fields?.["الصافي"],592000);
  assert.equal(doc.fields?.["الخصم"],0);
  assert.deepEqual(doc.totals?.map(r=>r[1]),[592000,paid,592000-paid]);
 }
});
