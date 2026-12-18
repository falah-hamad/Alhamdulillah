import test from "node:test";
import assert from "node:assert/strict";
import type {Customer,Invoice,SystemSettings} from "../src/types";
import {clientDues,clientAllowed,clientSales,postReceipt,approveCredit,phoneKey,clientPages} from "../src/lib/clientAccounts";
import {deriveLedgerPayments,getCustomerLedgerTotals} from "../src/lib/debtLedgerSources";
import {customerOpenBalances} from "../src/lib/agingReports";
import {recordReceiptChanges} from "../src/lib/receiptHistory";
const date="2026-12-18",at=date+"T09:00:00Z";
const c:Customer={id:"c",phone:"",name:"فلاح",createdAt:at};
const row={id:"r",quantity:1,total:592000,details:"بضاعة",unitPrice:592000,unit:"قطعة"};
const inv={invoiceNumber:"1",customerName:c.name,customerPhone:"",createdAt:at,id:"a",items:[row],date,customerId:"c",grandTotal:592000,paidAmount:0,remainingAmount:592000,installments:[
 {id:"one",amount:292000,paidAmount:0,dueDate:date,status:"due"},{id:"two",amount:300000,paidAmount:0,dueDate:"2027-01-18",status:"due"}]} as Invoice;
const receipt={customerId:"c",customerName:"فلاح",amount:92000,date,method:"نقدي"};
test("targets a single installment and updates all readers exactly once",()=>{
 const d=clientDues(c,[inv])[0];
 const r=postReceipt(c,[inv],d.id,receipt,"p",at);
 const updated=r.invoice!;
 assert.equal(updated.installments![0].status,"partial");
 assert.equal(updated.remainingAmount,500000);
 assert.equal(getCustomerLedgerTotals(c,[updated]).remaining,500000);
 assert.equal(deriveLedgerPayments([c],[updated])[0].id,r.receiptId);
 assert.equal(customerOpenBalances([c],[updated])[0].amount,200000);
 assert.throws(()=>postReceipt(c,[updated],d.id,{...receipt,amount:200001},"q",at));
 const paid=postReceipt(c,[updated],d.id,{...receipt,amount:200000},"q",at).invoice!;
 assert.equal(paid.installments![0].status,"paid");
 assert.equal(clientDues(c,[paid])[1].amount,300000);
 assert.throws(()=>postReceipt(c,[paid],d.id,receipt,"p",at));
});
test("sheet deposit, settlement, cancellation and dashboard agree",()=>{
 const customer:Customer={...c,accountingSheets:[{id:"s",name:"فاتورة",createdAt:at,rows:[row],invoiceExtras:{discountValue:0,installmentAgreement:{
 id:"plan",createdAt:at,invoiceTotal:592000,discountAmount:0,netTotal:592000,downPayment:92000,financedAmount:500000,installmentCount:1,frequency:"monthly",firstDueDate:date,installments:[{id:"i",amount:500000,dueDate:date}]}}}]};
 const d=clientDues(customer,[])[0];
 assert.equal(d.amount,500000);
 assert.equal(clientSales(customer,[])[0].amount,592000);
 const r=postReceipt(customer,[],d.id,{...receipt,amount:500000},"pay",at);
 const updated=r.customer!;
 assert.equal(customerOpenBalances([updated],[]).length,0);
 assert.equal(getCustomerLedgerTotals(updated,[]).remaining,0);
 assert.equal(deriveLedgerPayments([updated],[]).reduce((n,p)=>n+p.amount,0),592000);
 const sheet=updated.accountingSheets[0];
 sheet.invoiceExtras=recordReceiptChanges(sheet.invoiceExtras!,[],at);
 assert.equal(deriveLedgerPayments([updated],[]).length,1);
 assert.equal(clientDues(updated,[])[0].amount,500000);
});
test("limit guards, disabled pages, phone matching and opening balances",()=>{
 const s={customerOptions:{hidden:["client-crm"],block:true,limit:600000}} as SystemSettings;
 assert.equal(clientAllowed("client-crm",s),false);
 assert.equal(Object.keys(clientPages).length,14);
 assert.equal(approveCredit(c,[inv],s,9000,()=>{}),false);
 assert.equal(approveCredit(c,[inv],s,0,()=>{}),true);
 assert.equal(phoneKey("٠٧٧٠ ١٢٣٤٥٦٧"),phoneKey("+9647701234567"));
 assert.equal(clientSales(c,[{...inv,items:[{...row,openingBalance:true}]}]).length,0);
});
