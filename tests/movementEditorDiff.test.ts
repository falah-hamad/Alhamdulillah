import {test} from "node:test";
import assert from "node:assert/strict";
import type {AccountingSheet,Customer,Invoice,Product} from "../src/types";
import {embeddedReturnInvoice} from "../src/lib/embeddedReturnInvoice";
import {applyInvoiceMovements,liveMovementRows,movementVersion} from "../src/lib/invoiceMovements";
import {deriveEditorMovements,movementEditorRows} from "../src/lib/movementEditorDiff";
import {getInvoiceLedgerTotals} from "../src/lib/debtLedgerSources";
const at="2026-12-26T12:00:00Z";
const products=[{id:"chair",name:"كرسي",quantity:10,salePrice:20000,purchasePrice:10000,unitName:"قطعة"},{id:"lamp",name:"مصباح",quantity:10,salePrice:10000,purchasePrice:5000,unitName:"قطعة"},{id:"shelf",name:"رف",quantity:10,salePrice:12000,purchasePrice:6000,unitName:"قطعة"}] as Product[];
function source(embedded=true,paid=60000):Invoice{
 const rows=[{id:"c1",details:"كرسي",productId:"chair",quantity:3,unit:"قطعة",unitPrice:20000,total:60000,unitCost:10000,stockPostedQuantity:3,stockPostedProductId:"chair"},{id:"l1",details:"مصباح",productId:"lamp",unit:"قطعة",quantity:4,total:40000,unitPrice:10000,unitCost:5000,stockPostedQuantity:4,stockPostedProductId:"lamp"}];
 const sheet:AccountingSheet={id:"s",name:"1",createdAt:at,rows,invoiceExtras:{status:"saved",settlementMode:"free",installmentPayments:paid?[{id:"paid",amount:paid,date:at.slice(0,10),method:"نقدي"}]:[]}};
 const customer:Customer={id:"c",name:"أحمد",phone:"",createdAt:at,accountingSheets:[sheet]};
 return embedded?embeddedReturnInvoice(customer,sheet):{id:"inv",invoiceNumber:"1",customerId:"c",customerName:"أحمد",customerPhone:"",date:at.slice(0,10),createdAt:at,grandTotal:100000,paidAmount:paid,remainingAmount:100000-paid,items:rows,invoiceExtras:sheet.invoiceExtras};
}
const options=(i:Invoice,id="edit")=>({id,at,expected:movementVersion(i),installmentDate:"2027-01-10"});
for(const embedded of [true,false]){
 test("same editor diff, all four commercial kinds, embedded="+embedded,()=>{
  const i=source(embedded),rows=movementEditorRows(i);
  const target=[{...rows[1],quantity:3,unitPrice:8000,total:24000},{...rows[0],quantity:5,total:100000},{id:"n",details:"رف",productId:"shelf",unit:"قطعة",unitPrice:12000,quantity:1,total:12000}];
  const d=deriveEditorMovements(i,target,i.invoiceExtras!,products,options(i));
  assert.deepEqual(new Set(d.request.steps.map(s=>s.kind)),new Set(["add","increase","return","price"]));
  assert.equal(d.preview.batch.after,136000);assert.equal(d.preview.batch.remaining,76000);
  const r=applyInvoiceMovements(i,products,d.request);assert.equal(r.batch.steps.length,4);
  assert.equal(r.products.find(p=>p.id==="chair")?.quantity,8);assert.equal(r.products.find(p=>p.id==="lamp")?.quantity,11);
  assert.equal(r.products.find(p=>p.id==="shelf")?.quantity,9);assert.equal(i.items[0].quantity,3);
  assert.equal(liveMovementRows(r.invoice).filter(r=>r.productId==="chair").reduce((s,r)=>s+r.quantity,0),5);
 });
 test("increase and price together separate, same product, embedded="+embedded,()=>{
  const i=source(embedded),rows=movementEditorRows(i);rows[0]={...rows[0],quantity:5,unitPrice:18000,total:90000};
  const r=deriveEditorMovements(i,rows,i.invoiceExtras!,products,options(i));
  assert.deepEqual(r.request.steps.map(s=>s.kind),["price","increase"]);
  assert.equal(r.preview.batch.after,130000);assert.equal(r.preview.products[0].quantity,8);
 });
}
test("remove and add replacement; no fake stock change for manual item",()=>{
 const i=source(),rows=movementEditorRows(i);const target=[rows[0],{id:"manual",details:"أجور خدمة",unit:"",quantity:1,unitPrice:2000,total:2000}];
 const r=deriveEditorMovements(i,target,i.invoiceExtras!,products,options(i));
 assert.equal(r.preview.batch.after,62000);assert.deepEqual(r.request.steps.map(s=>s.kind),["return","add"]);
 assert.equal(r.preview.products.length,1);assert.equal(r.preview.products[0].id,"lamp");
});
test("price-only global discount creates per-line financial steps without stock",()=>{
 const i=source(),rows=movementEditorRows(i);
 const r=deriveEditorMovements(i,rows,{...i.invoiceExtras,discountMode:"percentage",discountValue:10},products,options(i));
 assert.equal(r.preview.batch.after,90000);assert.equal(r.preview.products.length,0);
 assert.ok(r.request.steps.every(s=>s.kind==="price"));
});
test("mixed tracked/untracked reduction, damaged handling and no stock inflation",()=>{
 const i=source();i.items[0].stockPostedQuantity=1;const rows=movementEditorRows(i).filter(r=>r.id!=="c1");
 const r=deriveEditorMovements(i,rows,i.invoiceExtras!,products,{...options(i),dispositions:{c1:"damaged"}});
 assert.equal(r.request.steps.length,2);assert.equal(r.preview.products[0].quantity,10);
 assert.equal(r.preview.batch.after,40000);
});
test("format/order alone and stale draft do not create movements",()=>{
 const i=source(),rows=movementEditorRows(i);assert.throws(()=>deriveEditorMovements(i,[rows[1],{...rows[0],rowFontBold:true}],i.invoiceExtras!,products,options(i)),/لا توجد تغييرات/);
 assert.throws(()=>deriveEditorMovements(i,rows,i.invoiceExtras!,products,{...options(i),expected:"stale"}),/تغيرت الفاتورة/);
 assert.throws(()=>deriveEditorMovements(i,[{...rows[0],details:"اسم بديل"},rows[1]],i.invoiceExtras!,products,options(i)),/عربة التسوق/);
});
test("repeat movement after repricing prior partially returned item",()=>{
 const i=source(),rows=movementEditorRows(i);rows[1]={...rows[1],quantity:2,unitPrice:8000,total:16000};
 const a=deriveEditorMovements(i,rows,i.invoiceExtras!,products,options(i)).preview,after=movementEditorRows(a.invoice);
 const r=deriveEditorMovements(a.invoice,after.filter(x=>x.productId!=="lamp"),a.invoice.invoiceExtras!,products.map(p=>a.products.find(x=>x.id===p.id)||p),options(a.invoice,"next"));
 assert.equal(r.preview.batch.after,60000);assert.equal(r.preview.batch.steps[0].delta,-16000);
});
test("non-stock manually added on native invoice can be returned without stock",()=>{
 const i=source(false,0);delete i.invoiceExtras;
 // Native legacy invoices use actual receipt rows; no receipt in this scenario.
 const first=deriveEditorMovements(i,[...movementEditorRows(i),{id:"m",details:"خدمة",unit:"",quantity:2,unitPrice:1000,total:2000}],{},products,options(i)).preview;
 const row=liveMovementRows(first.invoice).find(r=>r.details==="خدمة")!;
 assert.equal(row.quantity,2);assert.equal(first.products.length,0);
 const next=deriveEditorMovements(first.invoice,movementEditorRows(first.invoice).filter(r=>r.id!==row.id),{},products,options(first.invoice,"manual-return")).preview;
 assert.equal(next.batch.after,100000);assert.equal(next.products.length,0);
});
test("exact cent allocation does not create phantom price movement on unchanged editor rows",()=>{
 const i=source(true,0);i.items=[{id:"tiny",details:"بند",quantity:3,unit:"",unitPrice:10,total:30}];
 i.invoiceExtras={...i.invoiceExtras,discountMode:"amount",discountValue:.01};
 const rows=movementEditorRows(i);assert.equal(rows[0].total,29.99);
 assert.throws(()=>deriveEditorMovements(i,rows,{...i.invoiceExtras,discountValue:0},products,options(i)),/لا توجد تغييرات/);
 const r=deriveEditorMovements(i,[...rows,{id:"x",details:"خدمة",unit:"",quantity:1,unitPrice:1,total:1}],{...i.invoiceExtras,discountValue:0},products,options(i));
 assert.equal(r.preview.batch.after,30.99);assert.equal(r.request.steps.length,1);
});

test("one editor distinguishes a registration correction from a real customer return; same current invoice and stock, different history",async()=>{
 const {invoiceHistory,currentSheet}=await import("../src/lib/invoiceViews");
 const {invoicePaper}=await import("../src/lib/invoicePaper");
 const {invoiceMovementDocument}=await import("../src/lib/templatePrintData");
 const i=source(true,0);
 const rows=movementEditorRows(i).map(r=>r.id==="c1"?{...r,quantity:1,total:20000}:r);
 const wrong=deriveEditorMovements(i,rows,i.invoiceExtras!,products,{...options(i,"wrong"),origin:"correction"}).preview;
 const genuine=deriveEditorMovements(i,rows,i.invoiceExtras!,products,{...options(i,"real"),origin:"customer"}).preview;
 for(const r of [wrong,genuine]){
   assert.equal(r.invoice.id,i.id);
   assert.equal(r.invoice.invoiceNumber,i.invoiceNumber);
   assert.equal(r.batch.after,60000);
   assert.equal(r.products[0].quantity,12);
   assert.equal(currentSheet(invoicePaper(r.invoice)).rows.find(x=>x.id==="c1")?.quantity,1);
   assert.equal(r.invoice.salesReturnBase?.items[0].quantity,3);
 }
 assert.equal(wrong.invoice.salesReturns?.[0].origin,"correction");
 assert.equal(wrong.products[0].stockMovements?.[0].type,"adjustment");
 assert.equal(genuine.products[0].stockMovements?.[0].type,"return");
 assert.equal(invoiceHistory(wrong.invoice)[0].origin,"correction");
 assert.equal(invoiceHistory(genuine.invoice)[0].origin,"customer");
 assert.match(invoiceMovementDocument(i,[{batch:wrong.batch,step:wrong.batch.steps[0]}],true).title,/تصحيح/);
 const undone=applyInvoiceMovements(wrong.invoice,wrong.products,{id:"delete",at,expected:movementVersion(wrong.invoice),reason:"خطأ",steps:[],cancelIds:[wrong.batch.steps[0].id]});
 assert.equal(undone.batch.steps[0].cancelled?.reason,"خطأ");
 assert.equal(undone.products[0].quantity,10);
 assert.equal(getInvoiceLedgerTotals(undone.invoice).sales,100000);
 assert.equal(invoiceHistory(undone.invoice).filter(x=>!x.cancelled).length,0);
});
test("presentation-only save preserves raw return evidence and never posts a movement",async()=>{
 const {presentationOnlyRows}=await import("../src/lib/movementEditorDiff");
 const i=source(true,0),rows=movementEditorRows(i).map(r=>r.id==="c1"?{...r,quantity:2,total:40000}:r);
 const r=deriveEditorMovements(i,rows,i.invoiceExtras!,products,{...options(i),origin:"customer"}).preview;
 const raw=r.invoice.items.map(x=>({...x,unit:x.unit||""}));
 const style=movementEditorRows(r.invoice).map(row=>({...row,rowFontBold:true}));
 const visual=presentationOnlyRows(r.invoice,style,r.invoice.invoiceExtras!,raw);
 assert.ok(visual);
 assert.equal(visual.find(x=>x.id==="c1")?.quantity,3);
 assert.equal(visual.find(x=>x.id==="c1")?.rowFontBold,true);
 assert.ok(visual.some(x=>x.isSalesReturnAdjustment));
 assert.equal(presentationOnlyRows(r.invoice,[{...style[0],quantity:1},...style.slice(1)],r.invoice.invoiceExtras!,raw),null);
});
