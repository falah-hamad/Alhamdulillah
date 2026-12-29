import test from "node:test";
import assert from "node:assert/strict";
import {movementPresets,movementPresetKey,movementPresetDesign,movementSample,readyMovementTemplate} from "../src/studio/movementPresets";
import {captureMovementPrint,movementPrintChoices,captureReturnPrint,captureKind,savePrintDesign} from "../src/studio/invoiceDesign";
import {readyReturnTemplate} from "../src/studio/returnPresets";
import {defaultPrintTemplate} from "../src/lib/documentTemplates";
import {layout} from "../src/studio/layout";
import {dimensions,parseDesign,preset} from "../src/studio/model";
import {movementSummaryLabels as labels,movementSummaryFields,movementSummary,normalizeMovementSummarySelection,orderedMovementSummaryFields,moveMovementSummaryField} from "../src/lib/movementPrintSummary";
import {source} from "../src/studio/layout";
import {movementPrintDocument} from "../src/lib/templatePrintData";
import type {InvoiceHistoryEntry} from "../src/lib/invoiceViews";
import type {SystemSettings} from "../src/types";
const settings={companyName:"ماستر المحاسبي",currency:"د.ع"} as SystemSettings;
const ref={id:"i1",invoiceNumber:"00009",customerName:"أحمد"};
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.4} as TextMetrics)};
test("all ten movement layouts use movement metadata for individual and grouped print",()=>{
 for(const p of movementPresets){
   const d=movementPresetDesign(p.id);
   assert.deepEqual(parseDesign(JSON.stringify(d)),d);
   assert.equal(d.blocks.some(b=>b.text.includes("رقم المرتجع")||b.text.includes("سبب المرتجع")),false,p.name);
   for(const count of [1,4]){
     const {pages}=layout(d,movementSample(count),settings,ctx);
     assert.equal(pages[0].width,dimensions(d)[0],p.name);
     const boxes=pages.flatMap(p=>p.boxes),text=boxes.flatMap(b=>b.lines).join(" ");
     assert.match(text,/صبانة/,p.name);assert.match(text,/00009/,p.name);
     assert.ok(text.includes(count===1?"ترجيع بضاعة":"كشف حركات الفاتورة"),p.name);
     assert.ok(text.includes("-15,000"),p.name);
     assert.ok(pages.every(p=>p.boxes.every(b=>b.x>=-.01&&b.y>=-.01&&b.x+b.w<=p.width+.01&&b.y+b.h<=p.height+.01)),p.name);
   }
 }
});
test("default movement and temporary choices are independent from sales and returns",()=>{
 const sale={...defaultPrintTemplate,id:"sale",documentKind:"sales" as const,isDefault:true,design:preset("sales")};
 const ret={...readyReturnTemplate("modern"),id:"ret",isDefault:true};
 const mov={...readyMovementTemplate("wide"),id:"mov",isDefault:true};
 mov.design!.blocks.find(b=>b.text.includes("{{العنوان}}"))!.text="مستند خاص {{العنوان}}";
 const print=savePrintDesign([sale,ret],mov),s={...settings,documentTemplates:{print}};
 assert.equal(captureMovementPrint(s).templateId,"mov");
 assert.equal(captureMovementPrint(s,movementPresetKey("thermal58")).design.width,58);
 assert.equal(captureMovementPrint(s).templateId,"mov");
 assert.equal(captureReturnPrint(s).templateId,"ret");
 assert.equal(captureKind(s,"sales")?.templateId,"sale");
 assert.equal(movementPrintChoices(s).length,11);
 const next=savePrintDesign(print,{...readyMovementTemplate("classic"),id:"mov2",isDefault:true});
 assert.ok(next.find(t=>t.id==="ret")?.isDefault);
 assert.ok(next.find(t=>t.id==="sale")?.isDefault);
 assert.equal(next.find(t=>t.id==="mov")?.isDefault,false);
});
test("mixed movement report uses same columns and accurate signed totals for legacy, price and quantity",()=>{
 const base={at:"2026-12-29",name:"صبانة حجم 20",reason:"اختبار"};
 const step={id:"new",kind:"increase",lineId:"l",name:base.name,quantityBefore:5,quantityAfter:8,unitPriceBefore:3000,unitPriceAfter:3000,discount:0,delta:9000,before:100000,after:109000,paid:0,stockIn:0,stockOut:3};
 const price={...step,id:"price",kind:"price",quantityBefore:8,quantityAfter:8,unitPriceAfter:2800,discount:200,delta:-1600};
 const batch={id:"b",origin:"customer",at:base.at,reason:"اختبار",steps:[step,price]};
 const items:InvoiceHistoryEntry[]=[
  {...base,id:"old",kind:"return",delta:-15000,lines:[{name:base.name,quantity:5,unitPrice:3000,delta:-15000}]},
  {...base,id:"new",kind:"increase",delta:9000,detail:{batch,step} as any},
  {...base,id:"price",kind:"price",delta:-1600,detail:{batch,step:price} as any},
 ];
 const doc=movementPrintDocument(ref,items,false,{sales:92400,paid:0,remaining:92400});
 assert.deepEqual(doc.rows.map(r=>r[7]),[-15000,9000,-1600]);
 assert.deepEqual(doc.rows.map(r=>r[8]),[-5,3,0]);
 assert.equal(doc.rows[0][3],"غير متوفر");
 assert.equal(Object.fromEntries(doc.totals||[])[labels.net],-7600);
 assert.ok(doc.tableGroups!.every(g=>JSON.stringify(g.headers)===JSON.stringify(doc.headers)));
 assert.deepEqual(doc.tableGroups!.map(g=>g.summaryValue),[-15000,9000,-1600]);
 assert.equal(movementPrintDocument(ref,[items[2]],true).title,"تعديل السعر والخصم");
 assert.equal(doc.fields["دخول المخزون"],"غير متوفر");
});

test("grouped movement print keeps custom labels, hidden columns, widths and order",()=>{
 const d=movementPresetDesign("modern"),table=d.blocks.find(b=>b.type==="table")!;
 table.columns[2]={...table.columns[2],label:"اسم البضاعة",order:0,width:4};
 table.columns[3]={...table.columns[3],hidden:true};
 table.columns[8]={...table.columns[8],label:"الكمية المتغيرة",order:1};
 const boxes=layout(d,movementSample(4),settings,ctx).pages.flatMap(p=>p.boxes);
 const heads=boxes.filter(b=>b.b.type==="table"&&b.head);
 assert.ok(heads.some(b=>b.lines.join(" ").includes("اسم البضاعة")));
 assert.ok(heads.some(b=>b.lines.join(" ").includes("الكمية المتغيرة")));
 assert.ok(!heads.some(b=>b.index===3||b.index===0||b.index===1));
 assert.ok(heads.filter(b=>b.index===2).length===4);
});

test("summary explains chronological before/after and separates corrections and filtered gaps",()=>{
 const base={at:"2026-12-29",name:"صبانة حجم 20",reason:"اختبار"};
 function entry(id:string,kind:"return"|"increase"|"price"|"add",before:number,delta:number,origin:"customer"|"correction"="customer",paid=100000):InvoiceHistoryEntry{
  const step={id,kind,lineId:"l",name:base.name,quantityBefore:10,quantityAfter:5,unitPriceBefore:3000,unitPriceAfter:3000,discount:0,delta,before,after:before+delta,paid,stockIn:0,stockOut:0};
  return {...base,id,kind,delta,origin,detail:{batch:{...base,id,requestKey:id,origin,steps:[step],before,after:before+delta,paid,remaining:Math.max(0,before+delta-paid),credit:Math.max(0,paid-before-delta),refund:0},step}};
 }
 const a=entry("a","return",330000,-15000),b=entry("b","increase",315000,20000),c=entry("c","price",335000,-5000),d=entry("d","price",330000,-2000,"correction");
 const history=[a,b,c,d],balance={sales:328000,paid:100000,remaining:228000};
 const full=Object.fromEntries(movementSummary(history.slice().reverse(),false,balance,history).totals);
 assert.equal(full[labels.before],330000);assert.equal(full[labels.after],328000);
 assert.equal(full[labels.additions],20000);assert.equal(full[labels.returns],-15000);
 assert.equal(full[labels.price],-5000);assert.equal(full[labels.corrections],-2000);
 assert.equal(full[labels.net],-2000);assert.equal(full[labels.remaining],228000);
 const filtered=Object.fromEntries(movementSummary([c,a],false,balance,history).totals);
 assert.equal(filtered[labels.before],330000);assert.equal(filtered[labels.after],330000);
 assert.equal(filtered[labels.other],20000);assert.equal(filtered[labels.current],328000);
 assert.equal(filtered[labels.net],-20000);
 const single=Object.fromEntries(movementSummary([a],true,balance,history).totals);
 assert.equal(single[labels.before],330000);assert.equal(single[labels.after],315000);
 assert.equal(single[labels.remaining],215000);assert.equal(single[labels.current],undefined);
 const credit=entry("e","return",100000,-30000,"customer",90000);
 const over=Object.fromEntries(movementSummary([credit],true).totals);
 assert.equal(over[labels.remaining],0);assert.equal(over[labels.customerCredit],20000);
 const legacy={...a,detail:undefined};
 const unknown=Object.fromEntries(movementSummary([legacy],true,balance).totals);
 assert.equal(unknown[labels.before],"غير متوفر");assert.equal(unknown[labels.paid],"غير متوفر");
});
test("summary visibility applies to single and grouped, and survives saving",()=>{
 const d=movementPresetDesign("modern"),b=d.blocks.find(b=>b.type==="totals")!;
 b.only=[labels.before,labels.paid,labels.remaining].join("|");
 const saved=parseDesign(JSON.stringify(d));
 for(const n of [1,4]){
  const doc=movementSample(n),block=saved.blocks.find(b=>b.type==="totals")!;
  assert.deepEqual(source(block,doc).rows.map(r=>r[0]),[labels.before,labels.paid,labels.remaining]);
  const printed=layout(saved,doc,settings,ctx).pages.flatMap(p=>p.boxes).filter(x=>x.b.type==="totals").flatMap(x=>x.lines).join(" ");
  assert.match(printed,/قيمة الفاتورة قبل الحركات/);
  assert.ok(!printed.includes(labels.returns));
  assert.equal(source({...block,only:"—"},doc).rows.length,0);
 }
 assert.ok(movementSummaryFields.includes(labels.customerCredit));
 assert.equal(normalizeMovementSummarySelection("صافي الحركات|المسدد عند الحركة"),labels.net+"|"+labels.paid);
});
test("multi-page movement totals appear once after the goods",()=>{
 const d=movementPresetDesign("modern");
 const pages=layout(d,movementSample(60),settings,ctx).pages;
 assert.ok(pages.length>1);
 const boxes=pages.flatMap(p=>p.boxes).filter(b=>b.b.type==="totals");
 assert.equal(boxes.filter(b=>b.lines.join(" ").includes(labels.before)).length,1);
 assert.equal(boxes.filter(b=>b.lines.join(" ").includes(labels.remaining)).length,1);
 assert.ok(pages[0].boxes.every(b=>b.b.type!=="totals"));
});

test("movement summary order is independent from visibility and persists for both layouts",()=>{
 const d=movementPresetDesign("modern"),b=d.blocks.find(b=>b.type==="totals")!;
 assert.equal(moveMovementSummaryField("",labels.before,-1),"");
 assert.equal(moveMovementSummaryField("",labels.customerCredit,1),"");
 b.summaryOrder=moveMovementSummaryField("",labels.additions,-1);
 assert.deepEqual(orderedMovementSummaryFields(b.summaryOrder).slice(0,2),[labels.additions,labels.before]);
 b.summaryOrder=moveMovementSummaryField(b.summaryOrder,labels.additions,1);
 assert.equal(orderedMovementSummaryFields(b.summaryOrder)[0],labels.before);
 b.summaryOrder=[labels.remaining,labels.paid,labels.before,labels.returns].join("|");
 b.only=[labels.before,labels.paid,labels.remaining,labels.returns].join("|");
 const saved=parseDesign(JSON.stringify(d)),block=saved.blocks.find(b=>b.type==="totals")!;
 assert.equal(block.summaryOrder,b.summaryOrder);
 for(const n of [1,4]){
  const doc=movementSample(n);
  const expected=[labels.remaining,labels.paid,labels.before,labels.returns];
  assert.deepEqual(source(block,doc).rows.map(r=>r[0]),expected);
  const h=source({...block,layout:"أفقي"},doc);
  assert.deepEqual(h.headers,expected);
  assert.deepEqual(h.rows[0],expected.map(k=>Object.fromEntries(doc.totals!)[k]));
  // Shared preview and print renderer must consume the same reordered rows.
  for(const mode of ["عمودي","أفقي"]){
   const design={...saved,blocks:saved.blocks.map(item=>item.id===block.id?{...block,layout:mode}:item)};
   const boxes=layout(design,doc,settings,ctx).pages.flatMap(p=>p.boxes).filter(x=>x.b.type==="totals");
   const printed=boxes.flatMap(x=>x.lines).join(" ");
   assert.ok(printed.indexOf(labels.remaining)>=0);
   assert.ok(printed.indexOf(labels.remaining)<printed.indexOf(labels.paid));
   assert.ok(printed.indexOf(labels.paid)<printed.indexOf(labels.before));
  }
  assert.deepEqual(source({...block,only:[labels.before,labels.remaining].join("|")},doc).rows.map(r=>r[0]),[labels.remaining,labels.before]);
  assert.deepEqual(source({...block,only:"—"},doc).rows,[]);
  assert.deepEqual(source({...block,summaryOrder:""},doc).rows.map(r=>r[0]),[labels.before,labels.returns,labels.paid,labels.remaining]);
 }
 // Old designs use canonical order, new fields append, unknown keys are ignored in the editor.
 assert.equal(orderedMovementSummaryFields("unknown|"+labels.paid+"|"+labels.paid).length,movementSummaryFields.length);
 assert.equal(orderedMovementSummaryFields("unknown|"+labels.paid)[0],labels.paid);
});
