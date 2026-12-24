import test from "node:test";
import assert from "node:assert/strict";
import {layout} from "../src/studio/layout";
import {design,preset,parseDesign,sample,sheetDoc,sale} from "../src/studio/model";
import {settlementTimeline,settlementFields,type SettlementTimeline} from "../src/studio/settlementPresentation";
import {defaultReceiptDesign} from "../src/studio/receiptDesign";
import {invoicePaper} from "../src/lib/invoicePaper";
import type {AccountingSheet,Customer,Invoice,SystemSettings} from "../src/types";
const settings={currency:"د.ع",companyName:"ماستر"} as SystemSettings;
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.4} as TextMetrics)};
const customer={id:"customer",name:"أحمد"} as Customer;
const sheet:AccountingSheet={id:"sheet",name:"فاتورة 1",createdAt:"2026-12-01",rows:[
 {id:"a",details:"بضاعة أ",quantity:4,unit:"قطعة",unitPrice:30000,total:120000,createdAt:"2026-12-01"},
 {id:"b",details:"بضاعة ب",quantity:2,unit:"قطعة",unitPrice:40000,total:80000,createdAt:"2026-12-04"},
 {id:"c",details:"صابون",quantity:1,unit:"قطعة",unitPrice:500,total:500,createdAt:"2026-12-08"},
 {id:"d",details:"مواد تنظيف",quantity:3,unit:"قطعة",unitPrice:10000,total:30000,createdAt:"2026-12-09"}],
 invoiceExtras:{settlementMode:"free",installmentPayments:[
 {id:"pay2",date:"2026-12-10",amount:20000},
 {id:"pay1",date:"2026-12-07",amount:50000},
 {id:"void",date:"2026-12-06",amount:10000,cancelledAt:"2026-12-08"}]}};
const doc=()=>sheetDoc(customer,sheet);
function payments(t:SettlementTimeline){return settlementTimeline(t).steps.filter(x=>x.kind==="payment").map(x=>x.display.values)}
test("real sheet movements before and after each receipt; excludes cancelled receipts and reconciles total",()=>{
 const d=doc(),t=d.settlementTimeline!;
 const p=payments(t);
 assert.deepEqual(p.map(x=>x["رقم التسديد"]),["تسديد 1","تسديد 2"]);
 assert.deepEqual(p.map(x=>x["مشتريات الفترة"]),[200000,30500]);
 assert.deepEqual(p.map(x=>x["المتبقي قبل التسديد"]),[200000,180500]);
 assert.deepEqual(p.map(x=>x["المتبقي بعد التسديد"]),[150000,160500]);
 assert.deepEqual(d.totals?.map(x=>x[1]),[230500,70000,160500]);
 assert.equal(settlementTimeline(t).warning,"");
 assert.deepEqual(settlementTimeline(t).steps.map(x=>x.kind==="item"?x.index:x.display.values["رقم التسديد"]),[0,1,"تسديد 1",2,3,"تسديد 2"]);
});
test("missing dates, same-day ambiguous times, mismatches and global discounts never manufacture historic balances",()=>{
 const base=doc().settlementTimeline!;
 for(const t of [
 {...base,lines:base.lines.map((l,i)=>i===1?{...l,at:undefined}:l)},
 {...base,receipts:base.receipts.map(p=>p.id==="pay1"?{...p,date:"2026-12-08"}:p)},
 {...base,paid:71000},
 {...base,discount:1000,net:229500,untimedAdjustment:true},
 ]){assert.ok(settlementTimeline(t).warning);assert.equal(payments(t)[0]["المتبقي قبل التسديد"],"غير متاح")}
 const legacy=invoicePaper({id:"old",customerId:"customer",date:"2026-12-01",items:[{id:"x",details:"قديم",quantity:1,unitPrice:100,total:100,createdAt:"2026-12-01"},{id:"p",isPaymentRow:true,total:50}]} as Invoice);
 assert.equal(payments(sheetDoc(customer,legacy).settlementTimeline!)[0]["تاريخ التسديد"],"غير مسجل");
});
test("same-day actual times preserve chronology, credit is signed and no source is mutated",()=>{
 const t:SettlementTimeline={lines:[{index:0,amount:100,at:"2026-12-01T09:00:00"},{index:1,amount:50,at:"2026-12-01T12:00:00"}],receipts:[{id:"p",date:"2026-12-01",time:"10:00",amount:200}],net:150,paid:200,discount:0};
 const before=JSON.stringify(t);
 const result=settlementTimeline(t);
 assert.deepEqual(result.steps.map(x=>x.kind==="item"?x.index:x.display.values["المتبقي بعد التسديد"]),[0,-100,1]);
 assert.equal(result.summary.values["المتبقي بعد التسديد"],-50);
 assert.equal(JSON.stringify(t),before)
});
test("opt-in configuration round trip, old templates retain defaults, invalid imported layout rejects",()=>{
 const d=preset("sales");d.settlementDisplay=true;d.settlementLayout="أفقي";d.settlementRepeat="بعد كل تسديد ونهاية الكشف";d.settlementFields="المسدّد|المتبقي بعد التسديد";d.settlementBg="#abc123";
 assert.deepEqual(parseDesign(JSON.stringify(d)),d);
 const legacy=JSON.parse(JSON.stringify(d));Object.keys(legacy).filter(k=>k.startsWith("settlement")).forEach(k=>delete legacy[k]);
 assert.equal(parseDesign(JSON.stringify(legacy)).settlementDisplay,false);
 assert.throws(()=>parseDesign(JSON.stringify({...d,settlementLayout:"invalid"})));
});
test("all three display styles, placement modes and field choices share the actual print layout",()=>{
 for(const settlementLayout of ["داخل الجدول","أفقي","عمودي"]){
  for(const settlementRepeat of ["بعد كل تسديد","نهاية الكشف","بعد كل تسديد ونهاية الكشف"]){
   const d={...preset("sales"),settlementDisplay:true,settlementLayout,settlementRepeat,settlementFields:"رقم التسديد|المسدّد|المتبقي بعد التسديد"};
   const result=layout(d,doc(),settings,ctx);
   const boxes=result.pages.flatMap(p=>p.boxes);
   const cards=boxes.filter(q=>q.b.type==="table"&&q.index==null&&!q.head).map(q=>q.lines.join(" "));
   const joined=cards.join(" ");
   if(settlementRepeat==="نهاية الكشف"){
    assert.doesNotMatch(joined,/تسديد [12]|50,000|150,000/);
    assert.match(joined,/70,000/);assert.match(joined,/160,500/);
   }else{assert.match(joined,/تسديد 1/);assert.match(joined,/50,000/);assert.match(joined,/150,000/);assert.match(joined,/160,500/);}
   assert.equal(boxes.filter(q=>q.receipt&&q.lines.join(" ").includes("ملخص نهاية الكشف")).length,settlementRepeat==="بعد كل تسديد"?0:1);
   assert.doesNotMatch(joined,/الخصم|تاريخ التسديد/);
   assert.equal(boxes.filter(q=>q.b.type==="payments").length,0);
   assert.deepEqual(boxes.filter(q=>q.b.type==="table"&&q.index===0&&!q.head).map(q=>q.row),[0,1,2,3]);
   const receipt=boxes.findIndex(q=>q.index==null&&q.lines.join(" ").includes("تسديد 1"));
   const secondPurchase=boxes.findIndex(q=>q.b.type==="table"&&q.index===0&&q.row===2);
   if(settlementRepeat==="نهاية الكشف")assert.equal(receipt,-1);else assert.ok(receipt>=0&&receipt<secondPurchase);
   for(const p of result.pages)assert.ok(p.boxes.every(q=>q.y+q.h<=p.height+.001));
  }
 }
});
test("long and narrow pages paginate without losing rows or duplicating payment",()=>{
 for(const style of ["داخل الجدول","أفقي","عمودي"]){
  const d={...preset("sales","حراري 58"),settlementDisplay:true,settlementLayout:style,settlementFields:settlementFields.join("|")};
  const doc=sample(100),result=layout(d,doc,settings,ctx);
  assert.ok(result.pages.length>1);
  const boxes=result.pages.flatMap(p=>p.boxes);
  assert.deepEqual(boxes.filter(q=>q.b.type==="table"&&q.index===0&&!q.head).map(q=>q.row),Array.from({length:100},(_,i)=>i));
  assert.ok(boxes.some(q=>q.index==null&&q.lines.join(" ").includes("12,000")));
  for(const p of result.pages)assert.ok(p.boxes.every(q=>q.y+q.h<=p.height+.001));
 }
});
test("legacy invoice with extras uses actual active receipts rather than stale duplicate markers",()=>{
 const inv={id:"a",invoiceNumber:"1",date:"2026-12-01",createdAt:"2026-12-01",customerName:"أحمد",customerId:"customer",
 items:[{id:"a",details:"سلعة",quantity:1,unitPrice:100,total:100,createdAt:"2026-12-01"},{id:"old",isPaymentRow:true,total:90,paidDate:"2026-12-02"}],
 invoiceExtras:{installmentPayments:[{id:"p",amount:30,date:"2026-12-03"}]}} as Invoice;
 assert.deepEqual(payments(sale(inv).settlementTimeline!).map(p=>p["المسدّد"]),[30]);
});
test("purchase dates are optional columns and preserve row indexes across invoice schemas",()=>{
 for(const schema of ["sheet","invoice"] as const){
  const d={...preset("sheets"),invoiceSchema:schema,settlementDisplay:true};
  d.blocks.find(b=>b.type==="table")!.only="تاريخ الشراء";
  const result=layout(d,doc(),settings,ctx);
  const dates=result.pages.flatMap(p=>p.boxes).filter(q=>q.b.type==="table"&&q.head&&q.lines.join(" ")==="تاريخ الشراء");
  assert.ok(dates.length);
  assert.ok(result.pages.flatMap(p=>p.boxes).some(q=>!q.head&&q.b.type==="table"&&q.row===2&&q.lines.join(" ")==="2026-12-08"));
 }
});
test("sectioned template displays chronological receipts exactly once and retains final totals",async()=>{
 const {enableZones}=await import("../src/studio/zones");
 const d=enableZones({...preset("sales"),settlementDisplay:true,settlementLayout:"أفقي"});
 const result=layout(d,doc(),settings,ctx);
 const rows=result.pages.flatMap(p=>p.boxes);
 assert.equal(rows.filter(q=>q.index==null&&q.lines.join(" ").includes("تسديد 1")).length,1);
 assert.equal(rows.filter(q=>q.b.type==="payments").length,0);
 assert.equal(rows.filter(q=>q.b.type==="totals"&&q.lines.join(" ")==="160,500 د.ع").length,1);
});
test("empty, fully paid, advance and voided receipts preserve original totals and don't duplicate",()=>{
 const empty=sheetDoc(customer,{...sheet,invoiceExtras:{settlementMode:"free",installmentPayments:[]}});
 assert.equal(payments(empty.settlementTimeline!).length,0);
 const full=sheetDoc(customer,{...sheet,invoiceExtras:{settlementMode:"free",installmentPayments:[{id:"full",date:"2026-12-11",amount:230500}]}});
 assert.equal(payments(full.settlementTimeline!)[0]["المتبقي بعد التسديد"],0);
 const agreement={id:"agreement",createdAt:"2026-12-02",invoiceTotal:230500,discountAmount:0,netTotal:230500,downPayment:10000,financedAmount:220500,installmentCount:1,frequency:"weekly" as const,firstDueDate:"2026-12-31",installments:[{id:"inst",dueDate:"2026-12-31",amount:220500}]};
 const advance=sheetDoc(customer,{...sheet,invoiceExtras:{settlementMode:"scheduled",installmentAgreement:agreement,installmentPayments:[{id:"void",date:"2026-12-03",amount:1000,cancelledAt:"2026-12-04"}]}});
 assert.deepEqual(payments(advance.settlementTimeline!).map(p=>p["المسدّد"]),[10000]);
 assert.equal(advance.totals?.at(-1)?.[1],220500);
});
test("multiple table blocks or a hidden main table do not reproduce the enhanced receipts",()=>{
 const d={...preset("sales"),settlementDisplay:true};
 const a=d.blocks.find(b=>b.type==="table")!;
 d.blocks.splice(d.blocks.indexOf(a)+1,0,{...a,id:"secondary"});
 const rows=layout(d,doc(),settings,ctx).pages.flatMap(p=>p.boxes);
 assert.equal(rows.filter(q=>q.index==null&&q.lines.join(" ").includes("تسديد 1")).length,1);
 d.blocks.filter(b=>b.type==="table").forEach(b=>b.hidden=true);
 const hidden=layout(d,doc(),settings,ctx).pages.flatMap(p=>p.boxes);
 assert.ok(hidden.some(q=>q.b.type==="payments"));
});


test("closing band occurs once with current total, not individual receipt amounts, in all editable modes",()=>{
 for(const mode of ["جدول عمودي","جدول أفقي","بطاقات","تصميم حر"] as const){
  for(const settlementRepeat of ["بعد كل تسديد","نهاية الكشف","بعد كل تسديد ونهاية الكشف"]){
   const d={...preset("sales"),settlementDisplay:true,settlementRepeat,settlementFields:"المتبقي قبل التسديد|المسدّد|المتبقي بعد التسديد"};
   d.settlementDesign={...defaultReceiptDesign(d),mode};
   const result=layout(d,doc(),settings,ctx);
   const boxes=result.pages.flatMap(p=>p.boxes);
   const payments=boxes.filter(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="value");
   assert.deepEqual(payments.map(q=>q.lines.join(" ")),settlementRepeat==="نهاية الكشف"?["70,000 د.ع"]:settlementRepeat==="بعد كل تسديد"?["50,000 د.ع","20,000 د.ع"]:["50,000 د.ع","20,000 د.ع","70,000 د.ع"]);
   const summary=boxes.filter(q=>q.receipt?.instance?.startsWith("summary"));
   assert.equal(summary.filter(q=>q.lines.join(" ")==="ملخص نهاية الكشف").length,settlementRepeat==="بعد كل تسديد"?0:1);
   if(summary.length){
    assert.equal(summary.find(q=>q.receipt?.field==="المتبقي قبل التسديد"&&q.receipt.part==="value")?.lines.join(" "),"230,500 د.ع");
    assert.equal(summary.find(q=>q.receipt?.field==="المتبقي بعد التسديد"&&q.receipt.part==="value")?.lines.join(" "),"160,500 د.ع");
    assert.ok(boxes.indexOf(summary[0])>boxes.findLastIndex(q=>q.b.type==="table"&&q.index===0&&!q.head&&q.row===3));
   }
  }
 }
});
test("closing summary still shows correct total with cancelled receipts, missing dates, discounts and zero payments",()=>{
 const d={...preset("sales"),settlementDisplay:true,settlementRepeat:"نهاية الكشف",settlementFields:"تاريخ التسديد|طريقة التسديد"};
 d.settlementDesign=defaultReceiptDesign(d);
 const data=doc();
 data.settlementTimeline={...data.settlementTimeline!,discount:500,net:230000,paid:0,receipts:[{id:"void",amount:20000,cancelledAt:"2026-12-24"}],untimedAdjustment:true};
 const boxes=layout(d,data,settings,ctx).pages.flatMap(p=>p.boxes);
 const final=boxes.filter(q=>q.receipt?.part==="value"&&q.receipt.instance.startsWith("summary"));
 assert.deepEqual(final.map(q=>q.lines.join(" ")),["230,500 د.ع","0 د.ع","230,000 د.ع"]);
 assert.equal(boxes.filter(q=>q.lines.join(" ")==="ملخص نهاية الكشف").length,1);
 const unknown=doc();unknown.settlementTimeline={...unknown.settlementTimeline!,lines:unknown.settlementTimeline!.lines.map(l=>({...l,at:undefined})),discount:500,net:230000,untimedAdjustment:true};
 const unknownResult=layout(d,unknown,settings,ctx);
 const summary=unknownResult.pages.flatMap(p=>p.boxes).filter(q=>q.receipt?.part==="value"&&q.receipt.instance.startsWith("summary"));
 assert.deepEqual(summary.map(q=>q.lines.join(" ")),["230,500 د.ع","70,000 د.ع","160,000 د.ع"]);
 assert.ok(unknownResult.pages.flatMap(p=>p.boxes).every(q=>!q.lines.join(" ").includes("غير متاح")));
});
