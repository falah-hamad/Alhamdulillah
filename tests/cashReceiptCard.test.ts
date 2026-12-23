import test from "node:test";
import assert from "node:assert/strict";
import { settleCash, updateCashReceipts, type CashReceiptDetails } from "../src/lib/receiptHistory";
import { sourcePaid } from "../src/lib/sheetReferences";
import type { AccountingInvoiceExtras } from "../src/types";
const at="2026-12-23T17:00:00Z";
const details:CashReceiptDetails={expectedAmount:500000,date:"2026-12-23",time:"19:54",method:"نقداً",receivedBy:"موظف اختبار",notes:"تسديد تجريبي"};
test("full cash receipt stores actual form fields and exact amount once",()=>{
 const saved=settleCash({settlementMode:"cash"},500000,at,"fallback",details);
 const p=saved.installmentPayments![0];
 assert.deepEqual([p.amount,p.date,p.time,p.method,p.receivedBy,p.notes,p.directCash],
 [500000,details.date,details.time,details.method,details.receivedBy,details.notes,true]);
 assert.equal(saved.paymentStatus,"مدفوعة");assert.equal(saved.cashDate,details.date);
 assert.equal(sourcePaid({invoiceExtras:saved} as any),500000);
 assert.deepEqual(settleCash(saved,500000,at,"other"),saved);
});
test("never charge prior payments twice, reject stale confirmation or missing details",()=>{
 const prior={id:"prior",amount:100000,date:"2026-12-22"};
 const extras:AccountingInvoiceExtras={settlementMode:"cash",installmentPayments:[prior]};
 assert.throws(()=>settleCash(extras,500000,at,"",details));
 assert.throws(()=>settleCash(extras,500000,at,"",{...details,expectedAmount:400000,receivedBy:""}));
 const saved=settleCash(extras,500000,at,"",{...details,expectedAmount:400000});
 assert.deepEqual(saved.installmentPayments![0],prior);assert.equal(saved.installmentPayments![1].amount,400000);
 assert.equal(sourcePaid({invoiceExtras:saved} as any),500000);
});
test("receipt metadata changes retain cash mode and void preserves the original receipt",()=>{
 const saved=settleCash({settlementMode:"cash"},500000,at,"",details);
 const p=saved.installmentPayments![0];
 const changed=updateCashReceipts(saved,[{...p,notes:"تصحيح الملاحظة"}],at);
 assert.equal(changed.settlementMode,"cash");assert.equal(changed.installmentPayments![0].directCash,true);
 assert.equal(changed.installmentPayments![0].revisions?.length,1);
 const voided=updateCashReceipts(changed,[],at);
 assert.equal(voided.settlementMode,"free");assert.equal(voided.cancelledPayments?.[0].id,p.id);
 assert.equal(voided.cancelledPayments?.[0].directCash,true);assert.equal(sourcePaid({invoiceExtras:voided} as any),0);
});
