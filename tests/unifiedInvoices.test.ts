import test from "node:test";
import assert from "node:assert/strict";
import {invoiceName,invoiceKey,unifiedInvoices} from "../src/lib/unifiedInvoices";
const rows=[{id:"r",quantity:1,unitPrice:200,total:200,details:"مصباح"}];
const sheet={id:"old",name:"القائمة الحسابية 1",rows,invoiceExtras:{discountMode:"percentage",discountValue:10,installmentPayments:[{amount:30},{amount:15,cancelledAt:"2026-12-20"}]}};
const c:any={id:"c",name:"فلاح",accountingSheets:[sheet],accountingSheetRows:rows,accountingSheetPayments:[{amount:10}]};
const inv:any={id:"i",customerId:"c",items:[{total:100},{isPaymentRow:true,total:20}]};
test("mixed invoices retain IDs and allocate legacy receipts once",()=>{
 const before=JSON.stringify([c,inv]);
 const {all,amounts}=unifiedInvoices([c],[inv]);
 assert.equal(all.length,2);
 assert.equal(all[0].id,"i");
 assert.equal(all[1].displayName,"فاتورة 1");
 assert.deepEqual(amounts.get(invoiceKey("c","old")),{sales:180,paid:40,remaining:140});
 assert.equal(amounts.get("i")?.remaining,80);
 assert.equal(JSON.stringify([c,inv]),before);
});
test("owner isolation and legacy fallback without empty defaults",()=>{
 const result=unifiedInvoices([c,{...c,id:"b"},{id:"d",accountingSheetRows:rows},{id:"x"},{id:"y",accountingSheets:[{...sheet,ownerAccountId:"c"}]}] as any,[]);
 assert.equal(result.entries.size,3);
 assert.ok(result.entries.has(invoiceKey("b","old")));
 assert.ok(result.entries.has(invoiceKey("d","legacy-accounting-d")));
});
test("generated labels only",()=>{
 assert.equal(invoiceName("كشف الحساب 2",""),"فاتورة 2");
 assert.equal(invoiceName("كشف حسابي",""),"فاتورة");
 assert.equal(invoiceName("المعرض",""),"المعرض");
});
test("linked balances count once",()=>{
 const linked={...sheet,invoiceExtras:{},rows:[...rows,{id:"ref",total:80,sheetReference:{sheetId:"statement:i",amount:80}}]};
 const {amounts}=unifiedInvoices([{...c,accountingSheets:[linked]}],[inv]);
 assert.equal([...amounts.values()].reduce((n,t)=>n+t.remaining,0),270);
});

import {paperAccount,invoicePaper,writePaper} from "../src/lib/invoicePaper";
import {getCustomerLedgerTotals} from "../src/lib/debtLedgerSources";
test("editing an old invoice uses the same paper without duplicating inventory or payments",()=>{
 const original={...inv,invoiceNumber:"INV1",date:"2026-12-01",items:[{id:"sale",quantity:2,productId:"lamp",unitPrice:100,total:100},{id:"paid",isSeparator:true,paidAmount:20,paidDate:"2026-12-01"}]};
 const view=paperAccount(c,[original]);
 const account=view.customer;
 const paper=account.accountingSheets[1];
 assert.equal(paper.rows[0].unitPrice,50);
 assert.equal(view.split(account).changed.length,0);
 const updated={...paper,rows:[{...paper.rows[0],details:"مروحة"}]};
 const {saved,changed,removed}=view.split({...account,accountingSheets:[account.accountingSheets[0],updated]});
 assert.deepEqual(removed,[]);
 assert.equal(changed.length,1);
 assert.equal(changed[0].id,original.id);
 assert.equal(changed[0].items[0].productId,"lamp");
 assert.equal(changed[0].items[1].paidDate,"2026-12-01");
 assert.equal(saved.accountingSheets.length,1);
 assert.equal(saved.accountingSheetRows.length,1);
 assert.equal(getCustomerLedgerTotals(saved,changed).remaining,getCustomerLedgerTotals(c,[original]).remaining);
 assert.equal(invoicePaper(changed[0]).rows[0].details,"مروحة");
});
test("discount and receipt on converted invoice survive reopening",()=>{
 const s=invoicePaper(inv);
 const next=writePaper(inv,{...s,invoiceExtras:{discountMode:"amount",discountValue:10,installmentPayments:[{id:"p",amount:25,date:"2026-12-01"}]}});
 assert.equal(next.remainingAmount,65);
 assert.equal(invoicePaper(next).invoiceExtras?.installmentPayments?.length,1);
 assert.equal(getCustomerLedgerTotals({id:"c"} as any,[next]).remaining,65);
});

test("adding a blank invoice preserves an issued invoice and its receipts in the same category",()=>{
 const owner={...c,accountingSheets:[],accountingSheetRows:[],accountingSheetPayments:[],
   accountingSheetCategories:[{id:"store",name:"المعرض"}]};
 const first={...inv,invoiceNumber:"1",verticalCategoryId:"store",date:"2026-12-27"};
 const view=paperAccount(owner,[first]);
 const second={id:"accounting-sheet-c-new",ownerAccountId:"c",name:"فاتورة 2",categoryId:"store",rows:[],createdAt:"2026-12-27"};
 const {saved,changed,removed}=view.split({...view.customer,activeAccountingSheetId:second.id,
   accountingSheets:[...view.customer.accountingSheets,second]});
 assert.deepEqual(changed,[]);
 assert.deepEqual(removed,[]);
 assert.deepEqual(saved.accountingSheets,[second]);
 const reopened=paperAccount(saved,[first]).customer;
 assert.equal(reopened.activeAccountingSheetId,second.id);
 assert.equal(reopened.accountingSheets.filter(s=>s.categoryId==="store").length,2);
 const {amounts}=unifiedInvoices([saved],[first]);
 assert.equal(amounts.get(first.id)?.paid,20);
 assert.equal(amounts.get(invoiceKey(owner.id,second.id))?.remaining,0);
});
