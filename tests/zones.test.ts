import test from "node:test";
import assert from "node:assert/strict";
import {design,block,preset,parseDesign,sample} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import {matches,zones,enableZones,numberText} from "../src/studio/zones";
import type {SystemSettings} from "../src/types";
const ctx={font:"",measureText:(s:string)=>({width:s.length*1.4} as TextMetrics)};
const settings={companyName:"شركة",currency:"د.ع"} as SystemSettings;
test("specific ranges and Arabic digits",()=>{
 assert.ok(matches("محددة","٢، ٥-٩",9,10));
 assert.ok(!matches("باستثناء","1,4-7",7,10));
 assert.ok(matches("الزوجية","",2,7));assert.ok(matches("الفردية","",3,7));
});
for(const kind of ["sales","purchases","salesReturns","purchaseReturns"] as const)test(kind+" flowing table keeps all 1000 rows and final accounting group",()=>{
 const d=enableZones(preset(kind));d.numberStyle="صفحة من";
 const {pages}=layout(parseDesign(JSON.stringify(d)),sample(1000),settings,ctx);
 const rows:number[]=[];
 pages.forEach((p,i)=>{
  const cells=p.boxes.filter(q=>q.b.type==="table");
  if(cells.length)assert.ok(cells[0].head);
  rows.push(...cells.filter(q=>!q.head&&q.index===0).map(q=>q.row!));
  assert.equal(p.boxes.some(q=>q.b.zone===zones[0]),i===0);
  assert.equal(p.boxes.some(q=>q.b.zone===zones[2]),i===pages.length-1);
  assert.equal(p.boxes.some(q=>q.b.type==="totals"),i===pages.length-1);
  for(const q of p.boxes)assert.ok(q.y>=0&&q.y+q.h<=p.height+.01)
 });
 assert.deepEqual(rows,Array.from({length:1000},(_,i)=>i));
 assert.equal(numberText(d,2,7),"صفحة 2 من 7")
});
test("body reclaims hidden bands, repeated summary and custom footer table",()=>{
 const d=design();d.sections=true;d.headMode="الزوجية";d.footMode="محددة";d.footPages="1,3-5";d.summaryMode="الكل";d.summaryBottom=true;
 d.blocks=[{...block("text","header"),zone:zones[0]},block("table"),block("totals"),{...block("custom","x|y\n1|2"),zone:zones[2]}];
 const {pages}=layout(d,sample(210),settings,ctx);
 pages.forEach((p,i)=>{
  assert.equal(p.headEnd!>d.top,i%2===1);
  assert.equal(p.boxes.some(q=>q.b.type==="custom"),[1,3,4,5].includes(i+1));
  assert.equal(p.boxes.filter(q=>q.b.type==="totals"&&q.index===0).length,3);
  assert.ok(p.boxes.filter(q=>q.b.type==="table").every(q=>q.y+q.h<=p.footStart!-24+.01))
 })
});
test("totals move as a single group to a new sheet",()=>{
 const d=design();d.sections=true;d.blocks=[{...block("rect"),h:253},block("totals")];
 const {pages}=layout(d,sample(),settings,ctx);assert.equal(pages.length,2);
 assert.equal(pages[1].boxes.filter(q=>q.b.type==="totals").length,6)
});
test("footer logo stays on ninth page after dragging, saving and reopening",async()=>{
 const {translate}=await import("../src/studio/geometry");
 const d=design();d.sections=true;d.footMode="محددة";d.footPages="9";
 const stamp={...block("stamp"),zone:zones[2],src:"data:image/png;base64,AA==",w:20,h:14};
 d.blocks=[block("table"),stamp];
 const render=()=>layout(parseDesign(JSON.stringify(d)),sample(300),settings,ctx).pages;
 const pages=render(),before=pages[8].boxes.find(q=>q.b.id===stamp.id)!;
 assert.equal(pages.filter(p=>p.boxes.some(q=>q.b.id===stamp.id)).length,1);
 d.blocks=translate(d,pages[8],[stamp.id],3,-8).blocks;
 const after=render()[8].boxes.find(q=>q.b.id===stamp.id)!;
 assert.equal(after.y,before.y-8);assert.equal(after.x,before.x+3);
});
test("thermal footer follows the auto-height sheet",()=>{
 const d=enableZones(preset("sales","حراري 80"));
 const p=layout(d,sample(1),settings,ctx).pages.at(-1)!;
 assert.ok(p.height<300);assert.ok(p.boxes.every(q=>q.y+q.h<=p.height+.01));
 assert.ok(p.boxes.some(q=>q.b.zone===zones[2]&&q.y>=p.footStart!))
});
