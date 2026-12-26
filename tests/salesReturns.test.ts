import {test} from "node:test";
import assert from "node:assert/strict";
import type {Invoice,Product} from "../src/types";
import {applySalesReturn,previewSalesReturn,returnVersion,availableReturnQuantity,customerReturnCredit,returnUnavailable,type SalesReturnRequest,type ReturnDisposition} from "../src/lib/salesReturns";
import {getInvoiceLedgerTotals} from "../src/lib/debtLedgerSources";
import {statementPaid} from "../src/lib/sheetReferences";
import {templateDocuments} from "../src/lib/templatePrintData";
const when="2026-12-26T10:00:00Z";
function source(paid:number,discount=0):Invoice{
 return {id:"original",invoiceNumber:"A-1",customerId:"c",customerName:"أحمد",customerPhone:"",createdAt:when,date:"2026-12-26",
  grandTotal:100000-discount,paidAmount:paid,remainingAmount:Math.max(0,100000-discount-paid),items:[
    {id:"chair",details:"كرسي",productId:"p",quantity:2,total:60000,unitPrice:30000,unitCost:15000},
    {id:"desk",details:"طاولة",productId:"t",quantity:1,total:40000,unitPrice:40000,unitCost:20000},
    ...(discount?[{id:"d",details:"خصم",quantity:0,total:-discount,unitPrice:-discount,isDiscountRow:true}]:[]),
    ...(paid?[{id:"paid",details:"تسديد",quantity:1,total:paid,unitPrice:paid,isPaymentRow:true}]:[])
  ]};
}
const product={id:"p",name:"كرسي",quantity:4,purchasePrice:20000,stockMovements:[]} as unknown as Product;
const table={id:"t",name:"طاولة",quantity:2,purchasePrice:25000,stockMovements:[]} as unknown as Product;
function request(i:Invoice,refund=0,disposition:ReturnDisposition="restock",id="ret"):SalesReturnRequest{
 return {id,at:when,reason:"رجوع",expected:returnVersion(i),lines:[{lineId:"chair",quantity:1,disposition}],refundAmount:refund,method:"نقدي"};
}
for(const [paid,debt,entitlement] of [[0,70000,0],[50000,20000,0],[70000,0,0],[90000,0,20000],[100000,0,30000]] as const){
 test("financial case paid "+paid,()=>{
   const i=source(paid);
   const r=applySalesReturn(i,[product,table],request(i));
   assert.equal(r.record.after,debt);
   assert.equal(r.record.creditAmount,entitlement);
   assert.equal(r.record.refundAmount,0);
   assert.equal(r.invoice.grandTotal,70000);
   assert.equal(r.invoice.paidAmount,paid);
   assert.equal(getInvoiceLedgerTotals(r.invoice).remaining,debt);
   assert.equal(r.products[0].quantity,5);
   assert.equal(r.invoice.salesReturnBase?.total,100000);
   assert.equal(r.invoice.salesReturnBase?.items[0].quantity,2);
   assert.equal(i.items[0].quantity,2);
 });
}
test("split, full actual refunds and receipts remain historical",()=>{
 const i=source(90000),r=applySalesReturn(i,[product],request(i,12000));
 assert.equal(r.record.debtApplied,10000);
 assert.equal(r.record.creditAmount,8000);
 assert.equal(r.invoice.paidAmount,78000);
 assert.equal(getInvoiceLedgerTotals(r.invoice).paid,78000);
 assert.equal(statementPaid(r.invoice),78000);
 assert.equal(r.invoice.items.find(x=>x.id==="paid")?.total,90000);
 assert.equal(customerReturnCredit([r.invoice],"c"),8000);
 assert.throws(()=>applySalesReturn(i,[product],request(i,20001)));
 assert.throws(()=>applySalesReturn(source(0),[product],request(source(0),1)));
});
test("multiple lines, discounted price, repeated returns and stock once",()=>{
 const i=source(0,10000);
 const r=applySalesReturn(i,[product,table],{...request(i),lines:[{lineId:"chair",quantity:1,disposition:"restock"},{lineId:"desk",quantity:1,disposition:"restock"}]});
 assert.equal(r.record.amount,63000);
 assert.equal(r.record.discount,7000);
 assert.equal(r.invoice.grandTotal,27000);
 const second=applySalesReturn(r.invoice,r.products,request(r.invoice,0,"restock","ret-2"));
 assert.equal(second.record.amount,27000);
 assert.equal(second.invoice.grandTotal,0);
 assert.equal(second.products[0].quantity,6);
 assert.equal(second.invoice.salesReturnBase?.total,90000);
 const dup=applySalesReturn(second.invoice,[],request(r.invoice,0,"restock","ret-2"));
 assert.equal(dup.duplicate,true);
 assert.equal(dup.products.length,0);
 assert.throws(()=>applySalesReturn(second.invoice,[],request(second.invoice,0,"restock","ret-3")));
});
test("damage and financial-only adjustments do not inflate available stock",()=>{
 const i=source(100000);
 const damaged=applySalesReturn(i,[product],request(i,0,"damaged"));
 assert.equal(damaged.products[0].quantity,product.quantity);
 assert.deepEqual(damaged.products[0].stockMovements?.map(m=>m.quantity),[-1,1]);
 const credit=applySalesReturn(i,[],request(i,0,"credit-only"));
 assert.equal(credit.products.length,0);
 assert.equal(credit.invoice.items[0].quantity,2);
 assert.equal(availableReturnQuantity(credit.invoice,credit.invoice.items[0]),1);
 assert.equal(getInvoiceLedgerTotals(credit.invoice).sales,70000);
 const next=applySalesReturn(credit.invoice,[product],request(credit.invoice,0,"restock","next"));
 assert.equal(next.invoice.items[0].quantity,1);
 assert.equal(availableReturnQuantity(next.invoice,next.invoice.items[0]),0);
 assert.equal(next.record.creditAmount,30000);
 assert.equal(customerReturnCredit([next.invoice],"c"),60000);
});
test("reject draft, stale review, excess, duplicate lines, missing inventory and installment agreement",()=>{
 const i=source(0);
 assert.throws(()=>applySalesReturn(i,[],request(i)));
 assert.throws(()=>applySalesReturn(source(50000),[product],request(i)));
 assert.throws(()=>previewSalesReturn(i,[{lineId:"chair",quantity:3,disposition:"restock"}]));
 assert.throws(()=>previewSalesReturn(i,[request(i).lines[0],request(i).lines[0]]));
 assert.throws(()=>applySalesReturn(i,[product],{...request(i),reason:" "}));
 assert.ok(returnUnavailable({...i,invoiceExtras:{status:"draft"}}));
 assert.throws(()=>previewSalesReturn({...i,installments:[{id:"inst",dueDate:"2027-01-01",amount:90000,paidAmount:0,status:"due"}]},request(i).lines));
});
test("return printing uses the saved operation once, not another refund document",()=>{
 const i=source(100000),r=applySalesReturn(i,[product],request(i,30000));
 const docs=templateDocuments("salesReturns",{invoices:[r.invoice],customers:[],products:[],receipts:[],records:[],suppliers:[],entries:[],accounts:[],appointments:[]});
 assert.equal(docs.length,1);
 assert.equal(docs[0].reference,r.record.id);
 assert.ok(docs[0].note?.includes("مرجع فاتورة البيع: "+i.invoiceNumber));
 assert.equal(docs[0].totals?.find(x=>x[0]==="المردود فعلياً")?.[1],30000);
});

import {availableCredit,settleReturnCredit} from "../src/lib/salesReturns";
import {deriveLedgerPayments} from "../src/lib/debtLedgerSources";
test("allocate credit to another invoice without recording cash twice; refund remaining",()=>{
 const a=source(100000),r=applySalesReturn(a,[product],request(a)).invoice;
 const b={...source(50000),id:"b",invoiceNumber:"B"};
 const e={id:"credit-1",at:when,returnId:"ret",kind:"apply" as const,amount:20000,targetInvoiceId:"b"};
 const applied=settleReturnCredit(r,b,e);
 assert.equal(applied.source.paidAmount,80000);
 assert.equal(applied.target?.remainingAmount,30000);
 assert.equal(availableCredit(applied.source.salesReturns![0]),10000);
 assert.equal(customerReturnCredit([applied.source,applied.target!],"c"),10000);
 assert.equal(getInvoiceLedgerTotals(applied.target!).remaining,30000);
 const payments=deriveLedgerPayments([{id:"c",name:"أحمد",phone:"",address:"",createdAt:when}],[applied.source,applied.target!]);
 assert.equal(payments.reduce((n,p)=>n+p.amount,0),150000);
 assert.equal(settleReturnCredit(applied.source,applied.target,e).duplicate,true);
 assert.throws(()=>settleReturnCredit(applied.source,undefined,{...e,id:"x",kind:"refund",amount:10001,method:"نقدي"}));
 const refunded=settleReturnCredit(applied.source,undefined,{id:"credit-2",at:when,returnId:"ret",kind:"refund",amount:10000,method:"نقدي"});
 assert.equal(refunded.source.paidAmount,70000);
 assert.equal(availableCredit(refunded.source.salesReturns![0]),0);
 assert.equal(customerReturnCredit([refunded.source],"c"),0);
});
import {invoiceInstallmentRemaining} from "../src/lib/returnInstallments";
test("return from installment invoice relieves latest debt without altering paid rows, amounts or dates",()=>{
 const i=source(40000);
 i.installments=[{id:"p1",amount:30000,paidAmount:30000,dueDate:"2027-01-01",status:"paid"},{id:"p2",amount:30000,paidAmount:10000,dueDate:"2027-02-01",status:"partial"},{id:"p3",amount:40000,paidAmount:0,dueDate:"2027-03-01",status:"due"}];
 const r=applySalesReturn(i,[product],request(i)).invoice;
 assert.deepEqual(r.installments?.map(x=>x.paidAmount),[30000,10000,0]);
 assert.deepEqual(r.installments?.map(x=>x.amount),[30000,30000,40000]);
 assert.deepEqual(r.installments?.map(x=>x.dueDate),i.installments.map(x=>x.dueDate));
 assert.deepEqual(r.installments?.map(invoiceInstallmentRemaining),[0,20000,10000]);
 assert.equal(r.remainingAmount,30000);
 const another=applySalesReturn(r,[product],request(r,0,"restock","again")).invoice;
 assert.deepEqual(another.installments?.map(invoiceInstallmentRemaining),[0,0,0]);
 assert.equal(another.remainingAmount,0);
});
import {recoverGuestReturn,commitGuestReturn,GUEST_RETURN_PENDING} from "../src/lib/returnLocalCommit";
function storeFixture(i:Invoice,p:Product){
 const map=new Map([["acc_guest_invoices",JSON.stringify([i])],["acc_guest_products",JSON.stringify([p])]]);
 const store={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},removeItem:(k:string)=>{map.delete(k)}};
 return {store,map};
}
test("guest journal restores stock exactly once after interrupted two-key write",()=>{
 const i=source(0),result=applySalesReturn(i,[product],request(i));
 const {store,map}=storeFixture(i,product);
 map.set(GUEST_RETURN_PENDING,JSON.stringify({invoice:result.invoice,products:result.products}));
 map.set("acc_guest_invoices",JSON.stringify([result.invoice]));
 assert.ok(recoverGuestReturn(store));
 assert.equal(JSON.parse(map.get("acc_guest_products")!)[0].quantity,5);
 map.set(GUEST_RETURN_PENDING,JSON.stringify({invoice:result.invoice,products:result.products}));
 recoverGuestReturn(store);
 assert.equal(JSON.parse(map.get("acc_guest_products")!)[0].quantity,5);
 assert.equal(JSON.parse(map.get("acc_guest_invoices")!)[0].salesReturns.length,1);
});
test("failed guest product write rolls invoice back instead of claiming success",()=>{
 const i=source(0),result=applySalesReturn(i,[product],request(i));
 const {store,map}=storeFixture(i,product);let failing=true;
 const unreliable={...store,setItem:(k:string,v:string)=>{if(k==="acc_guest_products"&&failing){failing=false;throw Error("quota");}store.setItem(k,v)}};
 assert.throws(()=>commitGuestReturn(unreliable,{invoice:result.invoice,products:result.products},[result.invoice],result.products));
 assert.equal(JSON.parse(map.get("acc_guest_invoices")!)[0].grandTotal,100000);
 assert.equal(JSON.parse(map.get("acc_guest_products")!)[0].quantity,4);
 assert.equal(map.has(GUEST_RETURN_PENDING),false);
});
test("standalone monetary credit on issued invoice creates no stock movement",()=>{
 const i=source(90000);
 const r=applySalesReturn(i,[],{...request(i),lines:[],creditOnlyAmount:30000});
 assert.equal(r.record.kind,"credit-note");
 assert.equal(r.record.creditAmount,20000);
 assert.equal(r.record.debtApplied,10000);
 assert.equal(r.products.length,0);
 assert.equal(r.invoice.items[0].quantity,2);
 assert.equal(getInvoiceLedgerTotals(r.invoice).sales,70000);
 assert.throws(()=>applySalesReturn(i,[],{...request(i),lines:[],creditOnlyAmount:100001}));
});
test("100% discounted physical goods may be returned with no refund",()=>{
 const i=source(0,100000);
 const r=applySalesReturn(i,[product],request(i));
 assert.equal(r.record.amount,0);
 assert.equal(r.products[0].quantity,5);
 assert.equal(r.invoice.grandTotal,0);
 assert.equal(r.invoice.paidAmount,0);
});

import {clientSales} from "../src/lib/clientAccounts";
test("time-based customer sales show return at its actual date and loss cost is not invented",()=>{
 const i={...source(0),date:"2026-11-01"};
 const r=applySalesReturn(i,[product],request(i,0,"damaged")).invoice;
 const entries=clientSales({id:"c",name:"أحمد",phone:"",address:"",createdAt:when},[r]);
 assert.equal(entries.filter(e=>e.date==="2026-11-01").reduce((n,e)=>n+e.amount,0),100000);
 assert.equal(entries.find(e=>e.id==="ret")?.amount,-30000);
 assert.equal(entries.find(e=>e.id==="ret")?.cost,0);
});
import {activities,drawer,type Stamp,type Session} from "../src/lib/pos";
test("point of sale common return posts only actual cash refund, including later credit refund",()=>{
 const stamp:Stamp={at:when,day:"2026-12-26",device:"d",terminal:"cashier",session:"s",staff:"",operator:"test",shift:""};
 const i={...source(100000),pos:{...stamp,total:100000,paid:100000,method:"نقدي",cost:50000,discount:0}};
 const r=applySalesReturn(i,[product],{...request(i,10000),posStamp:stamp});
 const session:Session={...stamp,id:"s",kind:"session",opening:0};
 assert.equal(r.record.creditAmount,20000);
 assert.equal(drawer(session,activities([r.invoice]),[]).expected,90000);
 assert.equal(r.products[0].quantity,5);
 const next=settleReturnCredit(r.invoice,undefined,{id:"refund-credit",at:when,returnId:"ret",kind:"refund",amount:20000,method:"نقدي",posStamp:stamp});
 assert.equal(drawer(session,activities([next.source]),[]).expected,70000);
 assert.equal(availableCredit(next.source.salesReturns![0]),0);
 assert.throws(()=>applySalesReturn(i,[product],request(i)));
});
import {hasIncomingInvoiceReference} from "../src/lib/salesReturns";
test("linked invoice is never silently offset through another statement",()=>{
 const a=source(0),b={...source(0),id:"b",items:[{id:"ref",details:"دين سابق",quantity:0,total:0,unitPrice:0,sheetReference:{id:"statement:original",amount:100000,includedIds:[]}}]};
 assert.equal(hasIncomingInvoiceReference(a.id,[a,b]),true);
 assert.equal(hasIncomingInvoiceReference(a.id,[a]),false);
});
