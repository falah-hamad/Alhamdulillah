import assert from "node:assert/strict";
import test from "node:test";
import { agingBucket, agingPageEnabled, customerOpenBalances, supplierOpenBalances } from "../src/lib/agingReports";
import { applyPurchaseAction, type PurchaseOrder } from "../src/lib/purchaseWorkflow";
import type { Customer, Invoice, Supplier } from "../src/types";

const today = "2026-12-04";
const customer = { id: "c", name: "زبون الاختبار", createdAt: today } as Customer;
const invoice: Invoice = {
  id: "i", invoiceNumber: "INV-2026", customerId: "c", customerName: "زبون الاختبار", customerPhone: "", createdAt: today, date: today,
  grandTotal: 5000, paidAmount: 0, remainingAmount: 5000, dueDate: "2026-11-30",
  items: [{ id: "sale", details: "بضاعة", quantity: 1, unitPrice: 5000, total: 5000 },
    { id: "receipt", details: "تسديد", quantity: 1, unitPrice: 1000, total: 1000, isPaymentRow: true }],
};
const installment = (id: string, dueDate: string, amount: number, paidAmount = 0) => ({ id, dueDate, amount, paidAmount, status: "due" as const });

test("classifies explicit local calendar dates and rejects invented or invalid deadlines", () => {
  assert.equal(agingBucket(undefined, today), "undated");
  assert.equal(agingBucket("2026-02-30", today), "undated");
  assert.equal(agingBucket("2026-12-04", today), "current");
  assert.equal(agingBucket("2026-11-04", today), "1-30");
  assert.equal(agingBucket("2026-11-03", today), "31-60");
  assert.equal(agingBucket("2026-10-05", today), "31-60");
  assert.equal(agingBucket("2026-10-04", today), "61-90");
  assert.equal(agingBucket("2026-09-05", today), "61-90");
  assert.equal(agingBucket("2026-09-04", today), "90+");
});

test("customer report follows live ledger rows, ignores deleted records and keeps undated sheet balance", () => {
  const account = { ...customer, accountingSheetRows: [{ id: "row", total: 2000 } as NonNullable<Customer["accountingSheetRows"]>[number]] };
  const rows = customerOpenBalances([account, { ...customer, id: "deleted", isDeleted: true }], [
    invoice, { ...invoice, id: "deleted", isDeleted: true }, { ...invoice, id: "old", customerId: "deleted" },
  ]);
  assert.deepEqual(rows.map(r => [r.documentId, r.amount, r.dueDate]), [["i", 4000, "2026-11-30"], [undefined, 2000, undefined]]);
});

test("instalments age individually without inflating outstanding receivables", () => {
  const installments = [installment("first", "2026-11-01", 3000, 1000), installment("second", "2026-12-28", 2000)];
  const rows = customerOpenBalances([customer], [{ ...invoice, installments }]);
  assert.deepEqual(rows.map(r => [r.amount, agingBucket(r.dueDate, today)]), [[2000, "31-60"], [2000, "current"]]);
  const mismatched = customerOpenBalances([customer], [{ ...invoice, installments: [installment("first", "2026-11-01", 5000)] }]);
  assert.equal(mismatched.length, 1);
  assert.equal(mismatched[0].amount, 4000);
  assert.equal(mismatched[0].dueDate, undefined);
});

test("supplier due date is validated and persisted; only billed balances age after returns and payments", () => {
  const order: PurchaseOrder = { id: "o", createdAt: today, note: "", events: [],
    lines: [{ productId: "p", name: "بضاعة", unit: "قطعة", ordered: 5, received: 5, returned: 1, unitCost: 1000 }] };
  const supplier: Supplier = { name: "مورد الاختبار", id: "s", createdAt: today, transactions: [], purchaseOrders: [order] };
  const action = { type: "invoice" as const, orderId: order.id, eventId: "i", reference: "BILL-5", at: today };
  assert.deepEqual(supplierOpenBalances([supplier]), []);
  assert.throws(() => applyPurchaseAction(supplier, [], { ...action, dueDate: "2026-02-30" }), /تاريخ الاستحقاق/);
  assert.equal(applyPurchaseAction(supplier, [], action).orders[0].invoice?.dueDate, undefined);
  const billed = { ...supplier, purchaseOrders: applyPurchaseAction(supplier, [], { ...action, dueDate: "2026-11-15" }).orders };
  const paid = { ...billed, purchaseOrders: applyPurchaseAction(billed, [], { ...action, type: "payment", amount: 1000 }).orders };
  const rows = supplierOpenBalances([paid, { ...paid, id: "deleted", isDeleted: true }]);
  assert.deepEqual(rows.map(r => [r.partyId, r.documentId, r.amount, r.dueDate]), [["s", "o", 3000, "2026-11-15"]]);
  const settled = { ...paid, purchaseOrders: applyPurchaseAction(paid, [], { ...action, eventId: "second", type: "payment", amount: 3000 }).orders };
  assert.deepEqual(supplierOpenBalances([settled]), []);
});

test("the same module rules gate the sidebar and the actual view", () => {
  assert.equal(agingPageEnabled("receivable-aging", ["reports", "receivables"]), true);
  assert.equal(agingPageEnabled("receivable-aging", ["reports"]), false);
  assert.equal(agingPageEnabled("payable-aging", ["reports", "suppliers"]), false);
  assert.equal(agingPageEnabled("payable-aging", ["reports", "suppliers", "inventory"]), true);
});
