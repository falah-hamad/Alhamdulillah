import {test} from "node:test";
import assert from "node:assert/strict";
import type {Customer,AccountingSheet,Product,Invoice} from "../src/types";
import {embeddedReturnInvoice,writeEmbeddedReturnInvoice} from "../src/lib/embeddedReturnInvoice";
import {applyInvoiceMovements,movementVersion} from "../src/lib/invoiceMovements";
import {prepareInvoiceDeletion,deletionVersion} from "../src/lib/invoiceDeletion";
import {getCustomerLedgerTotals} from "../src/lib/debtLedgerSources";
import {prepareEmbeddedStockSave} from "../src/lib/embeddedStock";
const at="2026-12-27T08:00:00Z";
const product={id:"p",name:"كرسي",quantity:8,purchasePrice:100,salePrice:200,stockMovements:[]} as unknown as Product;
const sheet:AccountingSheet={id:"s",name:"فاتورة اختبار",createdAt:at,rows:[{id:"r",details:"كرسي",productId:"p",quantity:2,unit:"قطعة",unitPrice:200,total:400,stockPostedQuantity:2,stockPostedProductId:"p"}],invoiceExtras:{status:"saved",installmentPayments:[]}};
const customer:Customer={id:"c",name:"أحمد",phone:"",createdAt:at,accountingSheets:[sheet],activeAccountingSheetId:"s"};
const request=(i:Invoice)=>({id:"d",at,expected:deletionVersion(i),reason:"خطأ"});
test("active movement blocks; cancel first, then delete restores baseline once, archives original and canceled history",()=>{
 const i=embeddedReturnInvoice(customer,sheet);
 const added=applyInvoiceMovements(i,[product],{id:"a",at,reason:"إضافة",expected:movementVersion(i),steps:[{id:"x",kind:"add",productId:"p",quantity:1,unitPrice:200,discount:0}]});
 const changed=writeEmbeddedReturnInvoice(customer,added.invoice);
 assert.throws(()=>prepareInvoiceDeletion(added.invoice,changed,added.products,request(added.invoice)),/ألغِ جميع الحركات/);
 const undone=applyInvoiceMovements(added.invoice,added.products,{id:"u",at,reason:"خطأ",expected:movementVersion(added.invoice),steps:[],cancelIds:["a-x"]});
 const saved=writeEmbeddedReturnInvoice(changed,undone.invoice);
 const result=prepareInvoiceDeletion(undone.invoice,saved,undone.products,request(undone.invoice));
 assert.equal(result.products[0].quantity,10);
 assert.equal(result.proof.total,400);assert.equal(result.customer.deletedAccountingSheets?.length,1);
 assert.equal(result.customer.deletedAccountingSheets?.[0].sheet.invoiceMovements?.[0].steps[0].cancelled?.id,"u");
 assert.equal(result.customer.accountingSheets?.[0].rows.length,0);
 assert.equal(getCustomerLedgerTotals(result.customer,[]).remaining,0);
 assert.throws(()=>prepareEmbeddedStockSave(result.customer,saved,[], "stale",at,false),/محذوفة/);
 assert.throws(()=>prepareInvoiceDeletion(undone.invoice,result.customer,result.products,request(undone.invoice)),/غير موجودة/);
});
test("paid, active return, external reference, and stale review are blocked",()=>{
 const paid={...sheet,invoiceExtras:{installmentPayments:[{id:"receipt",amount:100,date:at}]}};
 const c={...customer,accountingSheets:[paid]},i=embeddedReturnInvoice(c,paid);
 assert.throws(()=>prepareInvoiceDeletion(i,c,[product],request(i)),/تسديد/);
 const clean=embeddedReturnInvoice(customer,sheet);
 assert.throws(()=>prepareInvoiceDeletion(clean,customer,[product],{...request(clean),expected:"stale"}),/تغيرت/);
 const linked={...customer,accountingSheets:[sheet,{...sheet,id:"other",rows:[{...sheet.rows[0],sheetReference:{id:"s",amount:400,includedIds:[]}}]}]};
 assert.throws(()=>prepareInvoiceDeletion(clean,linked,[product],request(clean)),/ارتباط/);
});
test("legacy untracked embedded quantities never credited to stock",()=>{
 const legacy={...sheet,rows:[{...sheet.rows[0],stockPostedQuantity:undefined,stockPostedProductId:undefined}]},c={...customer,accountingSheets:[legacy]};
 const i=embeddedReturnInvoice(c,legacy);const r=prepareInvoiceDeletion(i,c,[product],request(i));
 assert.equal(r.products.length,0);assert.equal(r.proof.stock.length,0);
});
test("native deletion only restores verified stock and soft archives invoice",()=>{
 const i={...embeddedReturnInvoice(customer,sheet),id:"native",embeddedSheetId:undefined,embeddedReturnBlocked:undefined};
 assert.throws(()=>prepareInvoiceDeletion(i,customer,[product],request(i)),/إثبات/);
 const p={...product,stockMovements:[{id:"sale",type:"sale" as const,quantity:-2,referenceId:"native",createdAt:at}]};
 const r=prepareInvoiceDeletion(i,customer,[p],request(i));assert.equal(r.invoice.isDeleted,true);assert.equal(r.products[0].quantity,10);
 assert.throws(()=>prepareInvoiceDeletion(r.invoice,customer,r.products,request(r.invoice)),/محذوفة/);
});
test("a canceled receipt is retained in the archive but does not block deletion",()=>{
 const s={...sheet,invoiceExtras:{installmentPayments:[{id:"p",amount:100,date:at,cancelledAt:at}]}};const c={...customer,accountingSheets:[s]};
 const i=embeddedReturnInvoice(c,s),r=prepareInvoiceDeletion(i,c,[product],request(i));
 assert.equal(r.customer.deletedAccountingSheets?.[0].sheet.invoiceExtras?.installmentPayments?.[0].cancelledAt,at);
 assert.equal(r.products[0].quantity,10);
});
