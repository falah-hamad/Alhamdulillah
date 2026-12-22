import test from "node:test";
import assert from "node:assert/strict";
import {installmentReceipts,paymentTiming,installmentSummary,invoiceWindow} from "../src/lib/receiptTimeline";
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
 assert.equal(paymentTiming(date,"2027-01-01"),"تم السداد مبكرا (قبل تاريخ الاستحقاق بـ 10 أيام)");
 assert.equal(paymentTiming(date,date),"تم السداد في تاريخ الاستحقاق");
 assert.equal(paymentTiming("2027-01-02","2027-01-01"),"تم السداد متأخر (بعد تاريخ الاستحقاق بيوم واحد)");
});
test("status and date labels follow actual completion independently of lateness",()=>{
 const due="2027-01-10";
 const unpaid=installmentSummary(100,0,due,due,[]);
 assert.equal(unpaid.status,"بانتظار السداد");
 assert.equal(unpaid.pattern,"لم يُسدّد بعد");
 assert.equal(unpaid.dateLabel,"");
 assert.equal(unpaid.timing,"لم يتم السداد، موعد الاستحقاق اليوم");
 const partial=installmentSummary(40,60,due,"2027-01-13",[date]);
 assert.equal(partial.status,"سداد جزئي");
 assert.equal(partial.dateLabel,"تاريخ آخر سداد");
 assert.equal(partial.timing,"لم يكتمل السداد، تجاوز موعد الاستحقاق 3 أيام");
 assert.equal(partial.pattern,"دفعة واحدة");
 const full=installmentSummary(0,100,due,"2027-02-01",[date,"2027-01-17"]);
 assert.equal(full.status,"سداد مكتمل");
 assert.equal(full.timing,"تم السداد متأخر (بعد تاريخ الاستحقاق بـ 7 أيام)");
 assert.equal(full.pattern,"دفعتان");
 assert.equal(full.dateLabel,"تاريخ اكتمال السداد");
 assert.equal(installmentSummary(0,100,due,due,[due]).dateLabel,"تاريخ السداد");
});
test("invoice balance spans the first and last whole receipts, excluding voids",()=>{
 const payments=[second.entry,{id:"middle",date,time:"12:00",amount:1000},first.entry,{...first.entry,id:"void",cancelledAt:date}];
 assert.deepEqual(invoiceWindow(payments,800000,["first","second"]),{before:800000,after:660000,otherReceipts:true});
 assert.deepEqual(invoiceWindow(payments,800000,["second"]),{before:709000,after:660000,otherReceipts:false});
 assert.equal(invoiceWindow(payments,800000,[]),null);
});

test("open balances and recorded payments use distinct due-date wording",()=>{
 const due="2027-04-01";
 assert.equal(installmentSummary(100,0,due,"2027-03-17",[]).timing,"لم يتم السداد، تبقى لموعد الاستحقاق 15 يوما");
 assert.equal(installmentSummary(100,0,due,"2027-04-06",[]).timing,"لم يتم السداد، تجاوز موعد الاستحقاق 5 أيام");
 assert.equal(installmentSummary(20,80,due,date,[date]).timing,"لم يكتمل السداد، تبقى لموعد الاستحقاق 100 يوم");
 assert.equal(paymentTiming("2027-03-27",due),"تم السداد مبكرا (قبل تاريخ الاستحقاق بـ 5 أيام)");
});
