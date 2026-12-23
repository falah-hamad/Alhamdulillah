import {editedSchedule} from "../src/lib/installmentContinuity";
import { invoiceSummaryRows, settlementSummary } from "../src/components/InvoiceSettlements";
import assert from "node:assert/strict";
import test from "node:test";
import { pinPayments, paymentPortion, cancelInstallmentPayment, correctInstallmentPayment, allocateInstallmentPayments, changeInstallmentBalance, visibleInstallments } from "../src/components/AccountingInstallmentSchedule";
import type { AccountingInvoiceInstallmentAgreement, AccountingInvoicePaymentEntry } from "../src/types";

const agreement: AccountingInvoiceInstallmentAgreement = {
  id: "agreement", createdAt: "2026-12-01", invoiceTotal: 300000, discountAmount: 0,
  netTotal: 300000, downPayment: 0, financedAmount: 300000, installmentCount: 3,
  frequency: "monthly", firstDueDate: "2027-01-01",
  installments: [1, 2, 3].map(index => ({
    id: String(index), dueDate: `2027-0${index}-01`, amount: 100000,
  })),
};
const payments: AccountingInvoicePaymentEntry[] = [
  { id: "first", amount: 130000, date: "2026-12-09" },
  { id: "second", amount: 30000, date: "2026-12-12", installmentId: "2" },
];

test("manual date change rejects paid installments while preserving old receipts", () => {
  assert.equal(changeInstallmentBalance(agreement, payments, {action:"date",installmentId:"2",dueDate:"2026-12-31"}),null);
  assert.equal(changeInstallmentBalance(agreement, payments, {action:"date",installmentId:"1",dueDate:"2027-01-02"}),null);
  const result=changeInstallmentBalance(agreement,payments,{action:"date",installmentId:"3",dueDate:"2027-04-01"});
  assert.ok(result);
  const rows=allocateInstallmentPayments(result.agreement,result.payments);
  assert.deepEqual(rows.map(r=>r.remaining),[0,40000,100000]);
  assert.equal(rows[2].dueDate,"2027-04-01");
  assert.equal(changeInstallmentBalance(agreement,payments,{action:"date",installmentId:"3",dueDate:"2026-12-31"}),null);
});

test("editing an eight-installment agreement preserves the third partial installment", () => {
  const original: AccountingInvoiceInstallmentAgreement = {
    ...agreement, invoiceTotal: 800000, netTotal: 800000, financedAmount: 800000, installmentCount: 8,
    installments: Array.from({ length: 8 }, (_, index) => ({
      id: "original-" + index, dueDate: `2027-0${index + 1}-12`, amount: 100000,
    })),
  };
  const recorded = [100000, 100000, 60000].map((amount, index) => ({
    id: "receipt-" + index, installmentId: "original-" + index, amount, date: "2027-03-12",
  }));
  let current=original;
  for(let i=0;i<3;i++){
    const revised=editedSchedule(allocateInstallmentPayments(current,recorded),original.installments.slice(2));
    assert.ok(revised);
    current={...current,installments:revised};
    const rows=visibleInstallments(allocateInstallmentPayments(current,recorded));
    assert.equal(rows.length,8);
    assert.deepEqual(rows.map(row=>row.remaining),[0,0,40000,100000,100000,100000,100000,100000]);
    assert.equal(rows[2].id,"original-2");
    assert.equal(rows[2].allocated,6000000);
    assert.equal(rows[2].movedAmount,undefined);
    assert.equal(rows.reduce((sum,row)=>sum+row.amount,0),800000);
  }
});

test("correct a saved receipt without adding a payment, including a fully paid row", () => {
  const original = [{ id: "saved", installmentId: "2", amount: 75000, date: "2026-12-12" }];
  const fixed = correctInstallmentPayment(agreement, original, "2", "saved", 100000);
  assert.deepEqual(fixed, [{ ...original[0], amount: 100000 }]);
  assert.equal(original[0].amount, 75000);
  assert.ok(fixed);
  assert.deepEqual(correctInstallmentPayment(agreement, fixed, "2", "saved", 75000), original);
  assert.equal(correctInstallmentPayment(agreement, original, "2", "saved", 100001), null);
  assert.equal(correctInstallmentPayment(agreement, original, "1", "saved", 40000), null);
});

test("correcting part of a shared receipt preserves the other installments and payments", () => {
  const fixed = correctInstallmentPayment(agreement, payments, "2", "first", 70000);
  assert.ok(fixed);
  assert.deepEqual(fixed.map(item => item.amount), [170000, 30000]);
  assert.deepEqual(allocateInstallmentPayments(agreement, fixed).map(row => row.remaining), [0, 0, 100000]);
});

test("cancel one receipt and keep the other receipts pinned to their original rows", () => {
  const result = cancelInstallmentPayment(agreement, payments, "2", "second");
  assert.ok(result);
  assert.deepEqual(allocateInstallmentPayments(agreement, result).map(row => row.remaining), [0, 70000, 100000]);
  assert.equal(cancelInstallmentPayment(agreement, result, "2", "second"), null);
  assert.equal(cancelInstallmentPayment(agreement, payments, "1", "second"), null);
  const shared = cancelInstallmentPayment(agreement, payments, "1", "first");
  assert.ok(shared);
  assert.deepEqual(allocateInstallmentPayments(agreement, shared).map(row => row.remaining), [100000, 70000, 100000]);
  assert.equal(payments.length, 2);
});

import { buildInstallmentPlan } from "../src/components/InstallmentPlanEditor";

test("mixed stages replace the remaining 400000 after four receipts", () => {
  const stages = [
    { count: "2", amount: "25000", every: "1", unit: "weeks", date: "" },
    { count: "3", amount: "50000", every: "15", unit: "days", date: "" },
    { count: "2", amount: "100000", every: "1", unit: "months", date: "" },
  ];
  const plan = buildInstallmentPlan(stages, "stages", "2027-04-01", 40000000);
  assert.deepEqual(plan.map(row => row.dueDate), [
    "2027-04-08", "2027-04-15", "2027-04-30", "2027-05-15", "2027-05-30", "2027-06-30", "2027-07-30",
  ]);
  const original = { ...agreement, financedAmount: 800000, netTotal: 800000, invoiceTotal: 800000, installmentCount: 8,
    installments: Array.from({ length: 8 }, (_, i) => ({ id: String(i), amount: 100000, dueDate: `2027-0${i+1}-01` })) };
  const receipts = original.installments.slice(0, 4).map(row => ({ id: "p"+row.id, installmentId: row.id, amount: row.amount, date: row.dueDate }));
  const updated = editedSchedule(allocateInstallmentPayments(original,receipts),plan.map((row,i)=>({...row,id:"new-"+i})));
  assert.ok(updated);
  const result={agreement:{...original,installments:updated},payments:pinPayments(original,receipts)};
  assert.ok(result);
  assert.deepEqual(result.payments, receipts);
  const rows = visibleInstallments(allocateInstallmentPayments(result.agreement, result.payments));
  assert.deepEqual(rows.map(row => row.remaining), [0,0,0,0,25000,25000,50000,50000,50000,100000,100000]);
  const flexible = buildInstallmentPlan(stages, "flexible", "2027-04-01", 17500000);
  assert.deepEqual(flexible.map(row => row.dueDate), ["2027-04-08","2027-04-23","2027-05-23"]);
});

for (const installmentId of ["1", "2", "3"]) {
  test("partial receipts stay on installment " + installmentId + " until completed", () => {
    const entries: AccountingInvoicePaymentEntry[] = [];
    for (const [amount, expected] of [[75000, 25000], [20000, 5000], [5000, 0]]) {
      entries.push({ id: String(entries.length), amount, date: "2026-12-14", installmentId });
      const rows = visibleInstallments(allocateInstallmentPayments(agreement, entries));
      assert.equal(rows.length, 3);
      for (const row of rows) {
        assert.equal(row.amount, 100000);
        assert.equal(row.remaining, row.id === installmentId ? expected : 100000);
      }
    }
  });
}

test("cancel all receipts on a partially paid installment to unlock its date", () => {
  const entries=[{id:"a",installmentId:"2",amount:1000,date:"2026-12-22"},{id:"b",installmentId:"2",amount:2000,date:"2026-12-22"}];
  assert.equal(changeInstallmentBalance(agreement,entries,{action:"date",installmentId:"2",dueDate:"2027-02-02"}),null);
  const one=cancelInstallmentPayment(agreement,entries,"2","a")!;
  assert.equal(changeInstallmentBalance(agreement,one,{action:"date",installmentId:"2",dueDate:"2027-02-02"}),null);
  const all=cancelInstallmentPayment(agreement,one,"2","b")!;
  assert.ok(changeInstallmentBalance(agreement,all,{action:"date",installmentId:"2",dueDate:"2027-02-02"}));
});

test("five separate receipts settle one installment and partly pay two others", () => {
  const plan = { ...agreement, installmentCount: 8, financedAmount: 800000, netTotal: 800000, invoiceTotal: 800000,
    installments: Array.from({length: 8}, (_, i) => ({
      id: String(i+1), dueDate: "2027-0" + (i+1) + "-01", amount: 100000,
    })) };
  const receipts = [75000,25000,50000,25000,30000].map((amount,i) => ({
    amount, id: String(i+1), date: "2027-01-01", installmentId: ["1","1","2","2","3"][i],
  }));
  assert.deepEqual(settlementSummary(800000,0,receipts,plan), {
    net:800000, paid:205000, balance:595000, receipts:5, count:8, full:1, partial:2, unpaid:5,
  });
  assert.deepEqual(allocateInstallmentPayments(plan,receipts).slice(0,3).map(r => r.remaining),[0,25000,70000]);
  const corrected = correctInstallmentPayment(plan,receipts,"2","4",50000)!;
  assert.equal(settlementSummary(800000,0,corrected,plan).full,2);
  const cancelled = cancelInstallmentPayment(plan,corrected,"1","2")!;
  assert.equal(settlementSummary(800000,0,cancelled,plan).balance,595000);
  assert.deepEqual(cancelled.map(p => p.id),["1","3","4","5"]);
});

test("free receipts have no installments, general receipt retains each installment share", () => {
  const entries = [{id:"p",amount:175000,date:"2026-12-16"}];
  assert.deepEqual(settlementSummary(800000,5000,entries), {
    net:795000, paid:175000, balance:620000, receipts:1, count:0, full:0, partial:0, unpaid:0,
  });
  const pinned = pinPayments(agreement,entries);
  assert.deepEqual(["1","2"].map(id => paymentPortion(pinned[0],id)), [100000,75000]);
  assert.equal(settlementSummary(300000,0,pinned,agreement).receipts,1);
});

test("financial sheet includes the advance once and only active receipts", () => {
  const plan = { ...agreement, invoiceTotal: 850000, discountAmount: 50000, netTotal: 800000,
    downPayment: 100000, financedAmount: 700000, installmentCount: 7,
    installments: Array.from({length: 7}, (_, i) => ({
      id: String(i+1), dueDate: "2027-0" + (i+1) + "-01", amount: 100000,
    })) };
  const active = [75000,25000,50000,30000].map((amount,i) => ({
    amount, id: String(i+1), date: "2027-01-01",
  }));
  const result = settlementSummary(850000,50000,active,plan);
  assert.deepEqual([result.net, result.paid, result.balance], [800000,280000,520000]);
  assert.deepEqual(invoiceSummaryRows(850000,50000,result), [
    ["المجموع الكلي",850000], ["الخصم",50000], ["الصافي بعد الخصم",800000],
    ["المسدّد",280000], ["المتبقي",520000],
  ]);
  const free = settlementSummary(850000,50000,active);
  assert.deepEqual([free.net, free.paid, free.balance], [800000,180000,620000]);
});

test("batch cancellation only accepts receipts on the selected installment and preserves unrelated receipts",()=>{
  const rows = [...payments,{...payments[1],id:"other",installmentId:"3",installmentAllocations:undefined}];
  assert.equal(cancelInstallmentPayment(agreement,rows,"2",[]),null);
  assert.equal(cancelInstallmentPayment(agreement,rows,"2",["first","other"]),null);
  assert.equal(cancelInstallmentPayment(agreement,rows,"2",["second","missing"]),null);
  const result=cancelInstallmentPayment(agreement,rows,"2",["first","second"]);
  assert.deepEqual(result?.map(r=>r.id),["other"]);
  assert.deepEqual(cancelInstallmentPayment(agreement,payments,"2",["first","second"]),[]);
});

test("receipt corrections preserve identity, files and allocations even without an amount change",()=>{
  const attachments=[{id:"a",name:"receipt",url:"local",uploadedAt:"2026-12-12"}];
  const original=[payments[0],{...payments[1],attachments}];
  const fields={date:"2026-12-14",receivedBy:"علي",time:"11:30",method:"تحويل",notes:"اختبار"};
  const updated=correctInstallmentPayment(agreement,original,"2","second",30000,fields);
  assert.ok(updated);
  assert.equal(updated.length,2);
  assert.deepEqual(updated[1],{...original[1],...fields});
  assert.equal(correctInstallmentPayment(agreement,updated,"2","second",30000,fields),null);
  assert.equal(correctInstallmentPayment(agreement,updated,"2","second",30000,{...fields,date:""}),null);
  const next=correctInstallmentPayment(agreement,updated,"2","second",20000,{...fields,notes:""});
  assert.deepEqual(next?.[1],{...updated[1],amount:20000,notes:""});
  assert.equal(original[1].amount,30000);
});
