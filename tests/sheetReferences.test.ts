import assert from "node:assert/strict";
import test from "node:test";
import type { AccountingSheet, Customer, Invoice } from "../src/types";
import {
  customerSources,
  sourceBalance,
  inSummary,
  referenceOptions,
  referenceRow,
  sheetLineAmount,
  sheetNet,
  sheetTotals,
  statementAmount,
  statementKey,
  statementSources,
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

test("statements and sheets can be mixed in either destination, without cycles or duplicate debt", () => {
  const customer = { id: "c", accountingSheetRows: [] } as unknown as Customer;
  const a = sheet("a", 150000);
  const payment = { ...a.rows[0], id: "pay", isSeparator: true, paidAmount: 50000 };
  const original: Invoice = {
    id: "a",
    displayName: "كشف قديم",
    customerId: "c",
    customerName: "فلاح",
    customerPhone: "",
    date: "2026-12-01",
    createdAt: "2026-12-01",
    invoiceNumber: "1",
    items: [...sheet("b", 350000).rows, payment],
    grandTotal: 350000,
    paidAmount: 50000,
    remainingAmount: 300000,
  };
  const sources = statementSources(customer, [
    original,
    { ...original, customerId: "other" },
    { ...original, isDeleted: true },
  ]);
  assert.equal(sources.length, 1);
  const [v] = sources;
  const target = sheet("target", 250000);
  const added = [referenceRow(a), referenceRow(v)];
  added[1].details = "حساب قديم";
  added[1].rowFontColor = "#ff0000";
  assert.equal(original.displayName, "كشف قديم");
  assert.equal(added[1].sheetReference!.amount, 300000);
  target.rows.push(...added);
  assert.equal(sheetNet(target), 700000);
  assert.equal(
    target.rows.reduce((n, r) => n + statementAmount(r), 0),
    700000,
  );
  assert.equal(referenceOptions([a, v], [], statementKey("a"))[0].sheet.id, "a");
  assert.ok(referenceOptions([target], [], v.id)[0].reason);
  const combined = {
    ...original,
    id: "combined",
    items: [...target.rows, { ...payment, paidAmount: 450000 }],
  };
  customer.accountingSheetRows = a.rows;
  assert.equal(getCustomerLedgerTotals(customer, [original, combined]).remaining, 250000);
  customer.accountingSheetRows = [referenceRow(v)];
  customer.accountingSheetPayments = [{ id: "p", amount: 100000, date: "2026-12-02" }];
  assert.equal(getCustomerLedgerTotals(customer, [original]).remaining, 200000);
});

test("insert only outstanding after discount, deposit and active receipts, without double-counting", () => {
  const old = sheet("old", 1000000);
  old.invoiceExtras = {
    discountValue: 5000,
    installmentAgreement: { downPayment: 100000 } as any,
    installmentPayments: [
      { id: "a", amount: 100000, date: "2026-12-17" },
      { id: "b", amount: 20000, date: "2026-12-17", cancelledAt: "2026-12-17" },
    ],
  };
  const current = sheet("new", 805000);
  current.invoiceExtras = {
    discountValue: 5000,
    installmentPayments: [{ id: "c", amount: 280000, date: "2026-12-17" }],
  };
  const row = referenceRow(old, "summary");
  assert.equal(row.sheetReference!.amount, 795000);
  assert.ok(inSummary(row));
  current.rows.push(row);
  const customer = {
    id: "f",
    accountingSheets: [old, current],
    accountingSheetRows: [...old.rows, ...current.rows],
  } as Customer;
  assert.equal(sheetNet(current), 1595000);
  assert.equal(sourceBalance(current), 1315000);
  assert.equal(getCustomerLedgerTotals(customer, []).remaining, 1315000);
  old.invoiceExtras.installmentPayments!.push({ id: "d", amount: 795000, date: "2026-12-18" });
  const { sources, remaining } = customerSources(customer, []);
  assert.equal(remaining, 520000);
  assert.equal(row.sheetReference!.amount, 795000);
  assert.equal(sourceBalance(sources[1]), 520000);
  assert.ok(referenceOptions(sources, [])[0].reason);
});
test("a payment against a combined document reduces the source only once", () => {
  const old = sheet("old", 500000),
    current = sheet("new", 50000);
  current.rows.push(referenceRow(old));
  current.invoiceExtras = { installmentPayments: [{ id: "pay", amount: 75000, date: "2026-12-17" }] };
  const customer = { id: "c", accountingSheets: [old, current] } as Customer;
  const { sources, remaining } = customerSources(customer, []);
  assert.equal(remaining, 475000);
  assert.equal(sourceBalance(sources[0]), 475000);
  assert.equal(sourceBalance(sources[1]), 475000);
});

import { invoiceSummaryRows, settlementSummary } from "../src/components/InvoiceSettlements";

test("summary balances enter the grand total once, after the merchandise discount", () => {
  const current = sheet("new", 592000);
  current.rows.push(referenceRow(sheet("one", 4000000), "summary"), referenceRow(sheet("two", 408000), "summary"));
  const payments = [
    { id: "paid", date: "2026-12-17", amount: 300000 },
    { id: "void", date: "2026-12-17", amount: 50000, cancelledAt: "2026-12-17" },
  ];
  for (const [mode, value, discount] of [
    ["amount", 0, 0], ["percentage", 10, 59200], ["amount", 20000, 20000], ["amount", 700000, 592000],
  ] as const) {
    current.invoiceExtras = { discountMode: mode, discountValue: value, installmentPayments: payments };
    const { total, itemTotal, referenceTotal, discountAmount } = sheetTotals(current.rows, current.invoiceExtras);
    assert.equal(itemTotal, 592000);
    assert.equal(referenceTotal, 4408000);
    assert.equal(discountAmount, discount);
    const result = settlementSummary(total, discountAmount, payments);
    assert.deepEqual(invoiceSummaryRows(total, discountAmount, result, referenceTotal), [
      ["المجموع الكلي", 5000000 - discount], ["الخصم", discount],
      ["الصافي بعد الخصم", 592000 - discount], ["المسدّد", 300000], ["المتبقي", 4700000 - discount],
    ]);
    assert.equal(sheetNet(current), result.net);
    assert.equal(sourceBalance(current), result.balance);
  }
});
