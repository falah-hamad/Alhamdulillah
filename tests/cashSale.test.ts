import assert from "node:assert/strict";
import test from "node:test";
import { cashBlockReason, leaveCash, settleCash } from "../src/lib/receiptHistory";
import { sheetTotals, referenceRow, sourceBalance } from "../src/lib/sheetReferences";
import { getCustomerLedgerTotals } from "../src/lib/debtLedgerSources";
import { settlementSummary } from "../src/components/InvoiceSettlements";
import type { AccountingSheet, Customer, AccountingInvoiceExtras } from "../src/types";

const at = "2026-12-17T19:00:00Z";
const later = "2026-12-18T19:00:00Z";
const sheet = (id: string, total: number): AccountingSheet => ({
  id, name: id, createdAt: at, rows: [{ id, total, quantity: 1, unitPrice: total, unit: "", details: id }],
});

test("cash clears the discounted invoice and linked balance exactly once", () => {
  const invoice = sheet("new", 592000);
  const old = sheet("old", 408000);
  invoice.rows.push(referenceRow(old, "summary"));
  const extras: AccountingInvoiceExtras = { settlementMode: "cash", discountMode: "amount", discountValue: 2000 };
  const totals = sheetTotals(invoice.rows, extras);
  const saved = settleCash(extras, totals.netTotal, at, "seller");
  invoice.invoiceExtras = saved;
  const receipt = saved.installmentPayments![0];
  assert.equal(receipt.amount, 998000);
  assert.equal(receipt.recordedAt, at);
  assert.equal(receipt.method, "نقداً");
  assert.equal(sourceBalance(invoice), 0);
  const balances = getCustomerLedgerTotals({ id: "c", accountingSheets: [old, invoice] } as Customer, []);
  assert.equal(balances.remaining, 0);
  assert.equal(balances.paid, 998000);
  assert.deepEqual(settleCash(saved, totals.netTotal, later, "other"), saved);
  assert.equal(extras.installmentPayments, undefined);
});

test("cash edits revise one receipt and changing to credit archives it", () => {
  const saved = settleCash({}, 592000, at, "seller");
  const revised = settleCash(saved, 590000, later, "seller");
  const payments = revised.installmentPayments!;
  assert.equal(payments.length, 1);
  assert.equal(payments[0].id, saved.installmentPayments![0].id);
  assert.equal(payments[0].revisions?.length, 1);
  assert.equal(settlementSummary(592000, 2000, payments).balance, 0);
  const credit = leaveCash(revised, later);
  assert.equal(credit.settlementMode, "free");
  assert.equal(credit.cancelledPayments?.[0].cancelledAt, later);
  assert.equal(settlementSummary(592000, 2000, credit.installmentPayments!).balance, 590000);
  assert.equal(saved.installmentPayments![0].amount, 592000);
});

test("cash cannot overwrite a partial receipt, an installment agreement or an empty invoice", () => {
  const partial = { installmentPayments: [{ id: "paid", date: at, amount: 60000 }] };
  assert.throws(() => settleCash(partial, 100000, at, "seller"));
  assert.equal(settlementSummary(100000, 0, partial.installmentPayments).balance, 40000);
  assert.ok(cashBlockReason({ installmentAgreement: { downPayment: 100 } } as AccountingInvoiceExtras, 100000));
  for (const amount of [0, -1, NaN, Infinity]) assert.throws(() => settleCash({}, amount, at, "seller"));
});
