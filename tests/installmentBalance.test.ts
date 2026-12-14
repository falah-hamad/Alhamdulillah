import assert from "node:assert/strict";
import test from "node:test";
import { cancelInstallmentPayment, correctInstallmentPayment, allocateInstallmentPayments, changeInstallmentBalance, visibleInstallments } from "../src/components/AccountingInstallmentSchedule";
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

test("carrying a partial installment moves only its outstanding balance", () => {
  const result = changeInstallmentBalance(agreement, payments, { action: "carry", installmentId: "2" });
  assert.ok(result);
  const rows = allocateInstallmentPayments(result.agreement, result.payments);
  assert.deepEqual(rows.map(row => [row.amount, row.allocated / 100, row.remaining]), [
    [100000, 100000, 0], [60000, 60000, 0], [140000, 0, 140000],
  ]);
  assert.equal(rows[1].movedAmount, 40000);
  assert.equal(changeInstallmentBalance(agreement, payments, { action: "carry", installmentId: "3" }), null);
  assert.deepEqual(payments.map(payment => payment.amount), [130000, 30000]);
});

test("rescheduling leaves old payments on their original rows even with earlier new dates", () => {
  const result = changeInstallmentBalance(agreement, payments, {
    action: "reschedule", count: 2, firstDate: "2026-12-31", frequency: "monthly", id: "new",
  });
  assert.ok(result);
  const rows = allocateInstallmentPayments(result.agreement, result.payments);
  assert.deepEqual(rows.filter(row => row.remaining > 0).map(row => [row.dueDate, row.remaining]), [
    ["2026-12-31", 70000], ["2027-01-31", 70000],
  ]);
  assert.equal(rows.find(row => row.id === "2")?.allocated, 6000000);
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), agreement.financedAmount);
  assert.deepEqual(result.payments.map(({ id, amount, date }) => ({ id, amount, date })),
    payments.map(({ id, amount, date }) => ({ id, amount, date })));
  const afterDeletion = allocateInstallmentPayments(result.agreement, result.payments.filter(payment => payment.id !== "first"));
  assert.equal(afterDeletion.reduce((sum, row) => sum + row.remaining, 0), 270000);
});

test("an eight-installment agreement continues numbering after the partially paid third installment", () => {
  const original: AccountingInvoiceInstallmentAgreement = {
    ...agreement, invoiceTotal: 800000, netTotal: 800000, financedAmount: 800000, installmentCount: 8,
    installments: Array.from({ length: 8 }, (_, index) => ({
      id: "original-" + index, dueDate: `2027-0${index + 1}-12`, amount: 100000,
    })),
  };
  const recorded = [100000, 100000, 60000].map((amount, index) => ({
    id: "receipt-" + index, installmentId: "original-" + index, amount, date: "2027-03-12",
  }));
  const result = changeInstallmentBalance(original, recorded, {
    action: "reschedule", count: 6, firstDate: "2027-01-12", frequency: "monthly", id: "rescheduled-100",
  });
  assert.ok(result);
  const rows = visibleInstallments(allocateInstallmentPayments(result.agreement, result.payments));
  assert.deepEqual(rows.map(row => row.remaining), [0, 0, 0, 90000, 90000, 90000, 90000, 90000, 90000]);
  assert.deepEqual(rows.slice(0, 3).map(row => row.allocated / 100), [100000, 100000, 60000]);
  assert.equal(rows[2].movedAmount, 40000);
  assert.equal(rows[3].id, "rescheduled-100-1");
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 800000);
  const second = changeInstallmentBalance(result.agreement, result.payments, {
    action: "reschedule", count: 3, firstDate: "2027-05-12", frequency: "monthly", id: "rescheduled-200",
  });
  assert.ok(second);
  const regrouped = visibleInstallments(allocateInstallmentPayments(second.agreement, second.payments));
  assert.deepEqual(regrouped.map(row => row.remaining), [0, 0, 0, 180000, 180000, 180000]);
});

test("partial payment distributes only the remainder across later open rows", () => {
  const plan = {
    ...agreement, installmentCount: 8, invoiceTotal: 800000, financedAmount: 800000, netTotal: 800000,
    installments: Array.from({ length: 8 }, (_, i) => ({
      id: String(i + 1), dueDate: `2027-0${i + 1}-01`, amount: 100000,
    })),
  };
  const paid = [100000, 100000, 60000].map((amount, i) => ({
    id: "p" + i, installmentId: String(i + 1), amount, date: "2026-12-12",
  }));
  const action = { action: "distribute", installmentId: "3" } as const;
  const result = changeInstallmentBalance(plan, paid, action);
  assert.ok(result);
  const rows = allocateInstallmentPayments(result.agreement, result.payments);
  assert.deepEqual(rows.map(r => r.remaining), [0, 0, 0, 108000, 108000, 108000, 108000, 108000]);
  assert.deepEqual(rows.map(r => r.dueDate), plan.installments.map(r => r.dueDate));
  assert.equal(rows[2].movedAmount, 40000);
  assert.equal(rows[2].allocated, 6000000);
  const more = [...paid, { ...paid[0], id: "p4", installmentId: "4" }];
  const mixed = changeInstallmentBalance(plan, more, action);
  assert.ok(mixed);
  assert.deepEqual(allocateInstallmentPayments(mixed.agreement, mixed.payments).map(r => r.remaining),
    [0, 0, 0, 0, 110000, 110000, 110000, 110000]);
  assert.equal(changeInstallmentBalance(plan, paid, { ...action, installmentId: "8" }), null);
});

test("rescheduling a single row preserves other outstanding amounts and receipts", () => {
  const result = changeInstallmentBalance(agreement, payments, {
    action: "reschedule", installmentId: "2", count: 2, firstDate: "2027-04-01",
    frequency: "monthly", id: "rescheduled-302",
  });
  assert.ok(result);
  const rows = visibleInstallments(allocateInstallmentPayments(result.agreement, result.payments));
  assert.deepEqual(rows.map(row => row.remaining), [0, 0, 100000, 20000, 20000]);
  assert.equal(rows[1].allocated, 6000000);
  assert.equal(rows[2].dueDate, agreement.installments[2].dueDate);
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
  const result = changeInstallmentBalance(original, receipts, {
    action: "reschedule", plan, count: 7, id: "rescheduled-500", firstDate: plan[0].dueDate, frequency: "weekly",
  });
  assert.ok(result);
  assert.deepEqual(result.payments, receipts);
  const rows = visibleInstallments(allocateInstallmentPayments(result.agreement, result.payments));
  assert.deepEqual(rows.map(row => row.remaining), [0,0,0,0,25000,25000,50000,50000,50000,100000,100000]);
  const flexible = buildInstallmentPlan(stages, "flexible", "2027-04-01", 17500000);
  assert.deepEqual(flexible.map(row => row.dueDate), ["2027-04-08","2027-04-23","2027-05-23"]);
});

test("split a partial payment into one final installment without duplicating debt", () => {
  for (const installmentId of ["1", "3"]) {
    const result = changeInstallmentBalance(agreement, [
      { id: "partial", amount: 75000, date: "2026-12-14", installmentId }
    ], { action: "reschedule", installmentId, count: 1, firstDate: "2027-04-01", frequency: "monthly", id: "rescheduled-123" });
    assert.ok(result);
    const rows = visibleInstallments(allocateInstallmentPayments(result.agreement, result.payments));
    assert.equal(rows.length, 4);
    assert.equal(rows.find(row => row.id === installmentId)?.remaining, 0);
    assert.equal(rows[3].remaining, 25000);
    assert.equal(rows[3].dueDate, "2027-04-01");
    assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 300000);
    assert.equal(rows.reduce((sum, row) => sum + row.remaining, 0), 225000);
  }
});
