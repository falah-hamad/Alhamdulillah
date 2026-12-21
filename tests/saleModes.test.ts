import test from "node:test";
import assert from "node:assert/strict";
import {changeSaleMode,settleCash,recordReceiptChanges} from "../src/lib/receiptHistory";
import {sourcePaid} from "../src/lib/sheetReferences";
const at="2026-12-21T12:00:00Z";
const original:any={settlementMode:"scheduled",installmentAgreement:{id:"plan",createdAt:at,downPayment:200000},installmentPayments:[{id:"old",date:"2026-12-19",amount:80000,installmentId:"one"}]};
test("archive schedule without dropping advance or prior payments",()=>{
 const free=changeSaleMode(original,"free",at);
 assert.equal(free.installmentAgreement,undefined);
 assert.equal(free.closedPlans?.length,1);
 assert.equal(free.installmentPayments?.[1].installmentId,undefined);
 assert.equal(original.installmentPayments[0].installmentId,"one");
 assert.equal(sourcePaid({invoiceExtras:free} as any),280000);
});
test("cash after installments collects only outstanding amount and repeated save is idempotent",()=>{
 const cash=settleCash(original,1593500,at,"");
 assert.equal(cash.installmentPayments?.[2].amount,1313500);
 assert.deepEqual(settleCash(cash,1593500,at,""),cash);
 assert.throws(()=>settleCash(cash,1500000,at,""));
 const free=changeSaleMode(cash,"free",at);
 assert.equal(sourcePaid({invoiceExtras:free} as any),1593500);
 const voided=recordReceiptChanges(free,free.installmentPayments!.slice(0,2),at);
 assert.equal(voided.cancelledPayments?.length,1);
 assert.equal(sourcePaid({invoiceExtras:voided} as any),280000);
});
test("partial payment and void retained when paying remaining balance",()=>{
 const x=settleCash({installmentPayments:[{id:"1",date:at,amount:7.12},{id:"2",date:at,amount:3,cancelledAt:at}]},10,at,"");
 assert.equal(x.installmentPayments?.[2].amount,2.88);
});
