import assert from "node:assert/strict";
import test from "node:test";
import type { AccountingSheet, Customer, Invoice } from "../src/types";
import {
  referenceOptions,
  referenceRow,
  sheetLineAmount,
  sheetNet,
  statementAmount,
} from "../src/lib/sheetReferences";
import { getCustomerLedgerTotals } from "../src/lib/debtLedgerSources";
import { formatInvoiceAccountingText } from "../src/utils/separatorUtils";

const sheet = (id: string, total: number): AccountingSheet => ({
  id,
  name: id,
  createdAt: "2026-12-01",
  rows: [{ id: "item-" + id, details: "item", quantity: 1, unit: "قطعة", unitPrice: total, total }],
});

test("both documents show snapshots without booking a second sale or stock quantity", () => {
  const a = sheet("a", 350000),
    b = sheet("b", 150000),
    c = sheet("c", 250000);
  const refs = [referenceRow(a), referenceRow(b)];
  const items = [...c.rows, ...refs];
  assert.equal(
    items.reduce((n, row) => n + sheetLineAmount(row), 0),
    750000,
  );
  assert.equal(
    items.reduce((n, row) => n + statementAmount(row), 0),
    750000,
  );
  const customer = { id: "customer", accountingSheetRows: [...a.rows, ...b.rows, ...refs] } as Customer;
  const invoice: Invoice = {
    id: "v",
    date: "2026-12-01",
    createdAt: "2026-12-01",
    invoiceNumber: "1",
    customerName: "فلاح",
    customerPhone: "",
    customerId: customer.id,
    items,
    grandTotal: 250000,
    remainingAmount: 250000,
    paidAmount: 0,
  };
  const totals = getCustomerLedgerTotals(customer, [invoice]);
  assert.equal(totals.sales, 750000);
  assert.equal(totals.remaining, 750000);
  assert.equal(totals.quantity, 3);
  assert.match(formatInvoiceAccountingText(invoice), /750,000/);
  assert.equal(a.rows.length, 1);
  const paid = {
    ...invoice,
    items: [...items, { ...items[0], id: "sep", isSeparator: true, paidAmount: 300000 }],
  };
  assert.equal(getCustomerLedgerTotals(customer, [paid]).remaining, 450000);
});
test("snapshot uses source net after discount, independent of later changes", () => {
  const a = sheet("a", 100000);
  a.invoiceExtras = { discountMode: "percentage", discountValue: 10 };
  const row = referenceRow(a);
  a.invoiceExtras = { discountMode: "amount", discountValue: 5000 };
  assert.equal(sheetNet(a), 95000);
  assert.equal(sheetLineAmount(row), 90000);
  assert.equal(row.productId, undefined);
});
test("reject self, duplicate, indirect overlap and cycles", () => {
  const a = sheet("a", 10),
    b = sheet("b", 20),
    c = sheet("c", 30);
  b.rows.push(referenceRow(a));
  c.rows.push(referenceRow(b));
  const choices = referenceOptions([a, b, c], a.rows, a.id);
  assert.deepEqual(
    choices.map((x) => x.sheet.id),
    ["b", "c"],
  );
  assert.ok(choices.every((x) => x.reason));
  assert.ok(referenceOptions([a, b, c], [referenceRow(c)]).every((x) => x.reason));
});
