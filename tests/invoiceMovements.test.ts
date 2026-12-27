import {test} from "node:test";
import assert from "node:assert/strict";
import type {Invoice,Product,Customer,AccountingSheet} from "../src/types";
import {applyInvoiceMovements,liveMovementRows,movementVersion,type MovementStep,type MovementRequest} from "../src/lib/invoiceMovements";
import {embeddedReturnInvoice,writeEmbeddedReturnInvoice} from "../src/lib/embeddedReturnInvoice";
import {availableCredit,applySalesReturn,returnVersion} from "../src/lib/salesReturns";
import {getInvoiceLedgerTotals} from "../src/lib/debtLedgerSources";
import {invoiceInstallmentRemaining} from "../src/lib/returnInstallments";
const at="2026-12-26T12:00:00Z";
const products=[{id:"chair",name:"كرسي",quantity:10,salePrice:20000,purchasePrice:10000},{id:"lamp",name:"مصباح",quantity:10,salePrice:10000,purchasePrice:5000},{id:"shelf",name:"رف",quantity:10,salePrice:12000,purchasePrice:6000}] as Product[];
function native(paid=60000):Invoice{return {id:"inv",invoiceNumber:"1",customerId:"c",customerName:"أحمد",customerPhone:"",date:at.slice(0,10),createdAt:at,grandTotal:100000,paidAmount:paid,remainingAmount:100000-paid,items:[{id:"c1",details:"كرسي",productId:"chair",quantity:3,unitPrice:20000,total:60000,unitCost:10000},{id:"l1",details:"مصباح",productId:"lamp",quantity:4,total:40000,unitPrice:10000,unitCost:5000},...(paid?[{id:"p",details:"تسديد",quantity:1,total:paid,unitPrice:paid,isPaymentRow:true}]:[])]}}
function embedded(paid=60000,posted=true){
 const n=native(0);const s:AccountingSheet={id:"s",name:"1",createdAt:at,rows:n.items.map(r=>({...r,unit:"قطعة",...(posted?{stockPostedQuantity:r.quantity,stockPostedProductId:r.productId}:{})})),invoiceExtras:{status:"saved",settlementMode:"free",installmentPayments:paid?[{id:"p",amount:paid,date:at.slice(0,10),method:"نقدي"}]:[]}};
 const c:Customer={id:"c",name:"أحمد",phone:"",createdAt:at,accountingSheets:[s]};return {c,i:embeddedReturnInvoice(c,s)};
}
const combined:MovementStep[]=[
 {id:"a",kind:"add",productId:"shelf",quantity:1,unitPrice:12000,discount:0},
 {id:"b",kind:"increase",lineId:"c1",productId:"chair",quantity:2,unitPrice:20000,discount:0},
 {id:"c",kind:"return",lineId:"l1",quantity:1,disposition:"restock"},
 {id:"d",kind:"price",lineId:"l1",unitPrice:10000,discount:2000}
];
const req=(i:Invoice,steps=combined,extra:Partial<MovementRequest>={}):MovementRequest=>({id:"m",at,reason:"عميل",expected:movementVersion(i),steps,...extra});
for(const mode of ["native","embedded"] as const){
 test(mode+" all four steps and persisted effective repriced goods",()=>{
  const pair=embedded(),i=mode==="native"?native():pair.i;
  const r=applyInvoiceMovements(i,products,req(i));
  assert.deepEqual(r.batch.steps.map(s=>s.delta),[12000,40000,-10000,-6000]);
  assert.equal(r.batch.after,136000);assert.equal(r.batch.remaining,76000);assert.equal(r.batch.steps.length,4);
  assert.equal(r.invoice.salesReturnBase?.total,100000);
  assert.equal(r.products.find(p=>p.id==="chair")?.quantity,8);assert.equal(r.products.find(p=>p.id==="lamp")?.quantity,11);assert.equal(r.products.find(p=>p.id==="shelf")?.quantity,9);
  assert.equal(i.items[0].quantity,3);assert.equal(i.items[1].quantity,4);
  const saved=mode==="embedded"?writeEmbeddedReturnInvoice(pair.c,r.invoice):null;
  const reload=saved?embeddedReturnInvoice(saved,saved.accountingSheets![0]):r.invoice;
  assert.equal(reload.invoiceMovements?.[0].steps.length,4);
  assert.equal(getInvoiceLedgerTotals(reload).remaining,76000);
  const lamp=liveMovementRows(reload).find(x=>x.productId==="lamp")!;
  assert.equal(lamp.quantity,3);assert.equal(lamp.unitPrice,8000);assert.equal(lamp.total,24000);
  const later=applySalesReturn(reload,r.products,{id:"later",at,reason:"return after price",expected:returnVersion(reload),lines:[{lineId:lamp.id,quantity:3,disposition:"restock"}],refundAmount:0,method:""});
  assert.equal(later.record.amount,24000);assert.equal(later.invoice.grandTotal,112000);
  const dup=applyInvoiceMovements(reload,[],req(i));assert.equal(dup.duplicate,true);assert.equal(dup.products.length,0);
 });
 test(mode+" exchange after full settlement, net credit and refund once",()=>{
   const i=mode==="native"?native(100000):embedded(100000).i;
   const steps:MovementStep[]=[{id:"r",kind:"return",lineId:"c1",quantity:1,disposition:"restock"},{id:"a",kind:"add",productId:"shelf",quantity:1,unitPrice:12000,discount:0}];
   const r=applyInvoiceMovements(i,products,req(i,steps,{refundAmount:3000,refundMethod:"نقدي"}));
   assert.equal(r.batch.after,92000);assert.equal(r.batch.paid,97000);assert.equal(r.batch.credit,5000);
   assert.equal(r.invoice.salesReturns?.reduce((n,r)=>n+availableCredit(r),0),5000);
   assert.equal(r.invoice.salesReturns?.[0].creditSettlements?.find(s=>s.kind==="offset")?.amount,12000);
   assert.equal(getInvoiceLedgerTotals(r.invoice).remaining,0);
 });
}
test("stale, repeat, oversized return, missing stock, no mutation",()=>{
 const i=native();
 assert.throws(()=>applyInvoiceMovements(i,products,req(i,[{id:"r",kind:"return",lineId:"c1",quantity:4,disposition:"restock"}])));
 assert.throws(()=>applyInvoiceMovements(i,products,req(i,[{id:"a",kind:"add",productId:"shelf",quantity:11,unitPrice:12000,discount:0}])));
 assert.throws(()=>applyInvoiceMovements(i,products,{...req(i),expected:"stale"}));
 const r=applyInvoiceMovements(i,products,req(i));assert.throws(()=>applyInvoiceMovements(r.invoice,products,req(i,combined.slice(1))));
 assert.equal(products[0].quantity,10);
});
test("legacy stock stays unchanged; damaged does not increase sellable stock",()=>{
 const untracked=embedded(0,false).i;
 assert.throws(()=>applyInvoiceMovements(untracked,products,req(untracked,[{id:"r",kind:"return",lineId:"l1",quantity:1,disposition:"restock"}])));
 const old=applyInvoiceMovements(untracked,products,req(untracked,[{id:"r",kind:"return",lineId:"l1",quantity:1,disposition:"legacy-untracked"}]));
 assert.equal(old.products.length,0);assert.equal(old.batch.after,90000);
 const i=native(0),damaged=applyInvoiceMovements(i,products,req(i,[{id:"r",kind:"return",lineId:"l1",quantity:1,disposition:"damaged"}]));
 assert.equal(damaged.products[0].quantity,10);
});
test("installment delta preserves paid installment, adds due amount and applies return credit",()=>{
 const i=native(60000);i.installments=[{id:"paid",dueDate:"2026-12-01",amount:60000,paidAmount:60000,status:"paid"},{id:"remaining",dueDate:"2027-01-01",amount:40000,paidAmount:0,status:"due"}];
 const r=applyInvoiceMovements(i,products,req(i,[{id:"a",kind:"add",productId:"shelf",quantity:1,unitPrice:12000,discount:0},{id:"r",kind:"return",lineId:"l1",quantity:1,disposition:"restock"}],{installmentDate:"2027-02-01"}));
 assert.deepEqual(r.invoice.installments?.[0],i.installments[0]);
 assert.equal(r.invoice.installments?.reduce((n,p)=>n+invoiceInstallmentRemaining(p),0),42000);
 assert.equal(r.batch.remaining,42000);
});
test("cash positive requires explicit credit choice and no receipt invented",()=>{
 const i=embedded(100000).i;i.invoiceExtras!.settlementMode="cash";
 const st:MovementStep[]=[{id:"a",kind:"add",productId:"shelf",quantity:1,unitPrice:12000,discount:0}];
 assert.throws(()=>applyInvoiceMovements(i,products,req(i,st)),/نقدية/);
 const r=applyInvoiceMovements(i,products,req(i,st,{allowCreditSale:true}));assert.equal(r.invoice.invoiceExtras?.settlementMode,"free");assert.equal(r.batch.remaining,12000);assert.equal(r.batch.paid,100000);
});
test("increase with identical sale price and cost keeps one visible line",()=>{
 const i=native(0),r=applyInvoiceMovements(i,products,req(i,[{id:"x",kind:"increase",lineId:"c1",productId:"chair",quantity:2,unitPrice:20000,discount:0}]));
 assert.equal(r.invoice.items.filter(x=>x.productId==="chair").length,1);
 assert.equal(r.invoice.items.find(x=>x.id==="c1")?.quantity,5);
 assert.equal(r.batch.steps[0].quantityBefore,3);assert.equal(r.batch.steps[0].quantityAfter,5);
});
test("original global discount allocated exactly once, then additions and returns use net lot",()=>{
 const i=embedded(0).i;i.invoiceExtras!.discountMode="percentage";i.invoiceExtras!.discountValue=10;
 const r=applyInvoiceMovements(i,products,req(i,[{id:"r",kind:"return",lineId:"l1",quantity:1,disposition:"restock"},{id:"a",kind:"add",productId:"shelf",quantity:1,unitPrice:12000,discount:0}]));
 assert.equal(r.batch.before,90000);assert.equal(r.batch.steps[0].delta,-9000);assert.equal(r.batch.after,93000);
 assert.equal(r.invoice.salesReturnBase?.invoiceExtras?.discountValue,10);
 assert.equal(r.invoice.invoiceExtras?.discountValue,0);
 assert.equal(liveMovementRows(r.invoice).find(x=>x.productId==="lamp")?.unitPrice,9000);
});

import {currentSheet,invoiceHistory,originalInvoice} from "../src/lib/invoiceViews";
import {invoicePaper} from "../src/lib/invoicePaper";
import {sheetTotals} from "../src/lib/sheetReferences";

for(const mode of ["native","embedded"] as const){
 test(mode+" unified view shows a return and price credit once each, without mutating history",()=>{
  const i=mode==="native"?native():embedded().i;
  const {invoice}=applyInvoiceMovements(i,products,req(i));
  const saved=JSON.stringify(invoice);
  const history=invoiceHistory(invoice);
  assert.equal(history.length,4);
  assert.equal(history.reduce((n,r)=>n+r.delta,100000),getInvoiceLedgerTotals(invoice).sales);
  assert.deepEqual(originalInvoice(invoice)?.items,i.items);
  const paper=currentSheet(invoicePaper(invoice));
  const lamps=paper.rows.filter(r=>r.productId==="lamp");
  assert.equal(lamps.length,1);
  assert.equal(lamps[0].quantity,3);
  assert.equal(lamps[0].total,24000);
  assert.equal(JSON.stringify(invoice),saved);
 });
}
test("legacy return, ledger discount and later receipt do not double count or leak into original",()=>{
 const {i}=embedded();
 i.invoiceExtras={...i.invoiceExtras,discountMode:"percentage",discountValue:10};
 const {invoice}=applySalesReturn(i,products,{id:"r",at,reason:"قديم",expected:returnVersion(i),lines:[{lineId:"c1",quantity:1,disposition:"restock"}],refundAmount:0,method:""});
 const legacy={id:"r",kind:"return" as const,createdAt:at,invoiceId:i.id,items:i.items,amount:18000,customerName:i.customerName};
 assert.equal(invoiceHistory(invoice,[legacy,{...legacy,id:"unrelated",invoiceId:"other"}]).length,1);
 const paper=currentSheet(invoicePaper(invoice));
 assert.equal(paper.rows[0].quantity,2);
 assert.equal(sheetTotals(paper.rows,paper.invoiceExtras).netTotal,72000);
 const later={...invoice,invoiceExtras:{...invoice.invoiceExtras,installmentPayments:[]}};
 assert.equal(originalInvoice(later)?.invoiceExtras?.installmentPayments?.length,1);
 assert.equal(originalInvoice({...invoice,salesReturnBase:undefined}),undefined);
});

import {movementHistoryRows} from "../src/lib/templatePrintData";
test("multi-item return prints one row per item, same operation reference and no duplicated delta",()=>{
 const {i}=embedded(0);
 const {invoice,record}=applySalesReturn(i,products,{id:"r-group",at,reason:"ترجيع صنفين",expected:returnVersion(i),lines:[{lineId:"c1",quantity:1,disposition:"restock"},{lineId:"l1",quantity:2,disposition:"restock"}],refundAmount:0,method:""});
 const snapshot=JSON.stringify(invoice),history=invoiceHistory(invoice);
 assert.equal(history.length,1);assert.equal(history[0].lines?.length,2);
 const rows=movementHistoryRows(history);
 assert.equal(rows.length,2);
 assert.equal(rows[0][1],rows[1][1]);
 assert.deepEqual(rows.map(r=>r[2]),["كرسي × 1","مصباح × 2"]);
 assert.deepEqual(rows.map(r=>r[5]),[20000,10000]);
 assert.equal(rows.reduce((n,r)=>n+Number(r[7]),0),-record.amount);
 assert.equal(JSON.stringify(invoice),snapshot);
 assert.deepEqual(originalInvoice(invoice)?.items,i.items);
 assert.equal(originalInvoice(invoice)?.grandTotal,100000);
 assert.equal(getInvoiceLedgerTotals(invoice).sales,60000);
});
test("legacy document difference is reconciled once without pretending unknown before/after quantities",()=>{
 const i=native(0);
 const legacy={id:"legacy",kind:"return" as const,createdAt:at,invoiceId:i.id,items:i.items,amount:95000,customerName:i.customerName};
 const records=invoiceHistory(i,[legacy]);const rows=movementHistoryRows(records);
 assert.equal(rows.length,3);
 assert.equal(rows[2][2],"فرق تسوية المستند");
 assert.equal(rows.reduce((n,r)=>n+Number(r[7]),0),-95000);
 assert.deepEqual(rows[0].slice(3,5),["",""]);
});
test("movement-derived and linked return rows are never counted twice",()=>{
 const i=native(0),{invoice,batch}=applyInvoiceMovements(i,products,req(i));
 const rows=movementHistoryRows(invoiceHistory(invoice));
 assert.equal(rows.length,batch.steps.length);
 assert.equal(rows.reduce((sum,r)=>sum+Number(r[7]),0),batch.after-batch.before);
});

import {movementHistoryGroups} from "../src/lib/templatePrintData";
import {layout} from "../src/studio/layout";
import {preset} from "../src/studio/model";
test("multi-item return grouped heading once, detailed quantities and exact return subtotal",()=>{
 const {i}=embedded(0);
 const {invoice,record}=applySalesReturn(i,products,{id:"grp",at,reason:"ترجيع صنفين",expected:returnVersion(i),lines:[{lineId:"c1",quantity:1,disposition:"restock"},{lineId:"l1",quantity:2,disposition:"restock"}],refundAmount:0,method:""});
 assert.deepEqual(record.lines.map(l=>[l.quantityBefore,l.quantity,l.quantityAfter]),[[3,1,2],[4,2,2]]);
 const old={...invoice,salesReturns:invoice.salesReturns!.map(r=>({...r,lines:r.lines.map(({quantityBefore,quantityAfter,...line})=>line)}))};
 const groups=movementHistoryGroups(invoiceHistory(old));
 assert.equal(groups.length,1);assert.equal(groups[0].heading,"ترجيع بضاعة رقم 1  |  2026-12-26");
 assert.deepEqual(groups[0].rows,[["كرسي",3,1,2,20000,0,20000],["مصباح",4,2,2,10000,0,20000]]);
 assert.equal(groups[0].summaryValue,40000);
 const missing={...old,salesReturnBase:undefined};
 assert.deepEqual(movementHistoryGroups(invoiceHistory(missing))[0].rows[0].slice(1,4),["غير متوفر",1,"غير متوفر"]);
 const inconsistent={...old,items:old.items.map(r=>r.id==="c1"?{...r,quantity:4}:r)};
 assert.equal(movementHistoryGroups(invoiceHistory(inconsistent))[0].rows[0][1],"غير متوفر");
 assert.equal(getInvoiceLedgerTotals(invoice).sales,60000);
});
test("two consecutive old returns reconstruct the before and after from preserved quantities",()=>{
 const {i}=embedded(0);
 const first=applySalesReturn(i,products,{id:"r1",at,reason:"أول",expected:returnVersion(i),lines:[{lineId:"c1",quantity:1,disposition:"restock"}],refundAmount:0,method:""});
 const second=applySalesReturn(first.invoice,products.map(p=>first.products.find(x=>x.id===p.id)||p),{id:"r2",at:"2026-12-26T15:00:00Z",reason:"ثاني",expected:returnVersion(first.invoice),lines:[{lineId:"c1",quantity:1,disposition:"restock"}],refundAmount:0,method:""});
 const old={...second.invoice,salesReturns:second.invoice.salesReturns!.map(r=>({...r,lines:r.lines.map(({quantityBefore,quantityAfter,...line})=>line)}))};
 const groups=movementHistoryGroups(invoiceHistory(old));
 assert.deepEqual(groups.map(g=>g.rows[0].slice(1,4)),[[3,1,2],[2,1,1]]);
});
test("grouped document paginates item details, prints heading and subtotal only once per operation",()=>{
 const group={heading:"ترجيع بضاعة رقم 1 | 2026-12-26",headers:["الصنف","الكمية قبل","الكمية المرتجعة","الكمية بعد","سعر المفرد","الخصم","مبلغ المرتجع"],rows:Array.from({length:35},(_,i)=>["صنف "+i,5,2,3,3000,0,6000]),summaryLabel:"إجمالي الترجيع",summaryValue:210000};
 const second={...group,heading:"ترجيع بضاعة رقم 2 | 2026-12-27",rows:[["صنف آخر",3,1,2,1000,0,1000]],summaryValue:1000};
 const doc={id:"test",title:"كشف حركات الفاتورة",label:"test",headers:["التاريخ","الحركة","الصنف","الكمية قبل","الكمية بعد","السعر قبل","السعر بعد","الفرق"],rows:[],tableGroups:[group,second],totals:[["صافي الحركات",-211000]] as [string,number][]};
 const ctx={font:"",measureText:(text:string)=>({width:text.length*1.1} as TextMetrics)};
 const {pages}=layout(preset("statement"),doc,{companyName:"ماستر",currency:"د.ع"} as import("../src/types").SystemSettings,ctx);
 assert.ok(pages.length>1);
 const boxes=pages.flatMap(p=>p.boxes);
 for(const g of [group,second])assert.equal(boxes.filter(b=>b.lines.join(" ")===g.heading).length,1);
 assert.equal(boxes.filter(b=>b.lines.join(" ").includes("إجمالي الترجيع:")).length,2);
 assert.equal(boxes.filter(b=>b.lines.join(" ")==="صافي الحركات").length,1);
 assert.ok(pages.every(p=>p.boxes.every(b=>b.y+b.h<=p.height+.01)));
});
