import test from "node:test";
import assert from "node:assert/strict";
import {installmentReceipts,paymentTiming} from "../src/lib/receiptTimeline";
const date="2026-12-22";
const first={entry:{id:"first",date,time:"10:30",amount:90000,notes:"first"},portion:50000};
const second={entry:{id:"second",date,time:"14:15",amount:49000},portion:49000};
test("timeline uses only the installment share, orders by time and excludes cancelled receipts",()=>{
 const list=installmentReceipts([second,first,{entry:{...second.entry,id:"void",cancelledAt:date},portion:1000}],100000);
 assert.deepEqual(list.map(r=>[r.entry.id,r.before,r.after]),[["first",100000,50000],["second",50000,1000]]);
 assert.equal(list[0].entry.amount,90000);
 assert.equal(list[1].entry.notes,undefined);
 assert.equal(installmentReceipts([],100000).length,0);
 assert.equal(installmentReceipts([first],100000)[0].after,50000);
});
test("early, on time and late are calculated per payment date",()=>{
 assert.equal(paymentTiming(date,"2027-01-01"),"قبل الاستحقاق بـ10 أيام");
 assert.equal(paymentTiming(date,date),"في يوم الاستحقاق");
 assert.equal(paymentTiming("2027-01-02","2027-01-01"),"بعد الاستحقاق بـيوم واحد");
});
