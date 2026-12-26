import type { AccountingSheet, AccountingSheetRow, InvoiceItem, Customer, Invoice } from "../types";

import { getCustomerAccountingSheets } from "./accountingSheets";

export type Source = AccountingSheet & { statementPaid?: number; balance?: number };
type Line = AccountingSheetRow | InvoiceItem;
export function sheetLineAmount(row: AccountingSheetRow) {
  return (
    row.sheetReference?.amount ??
    (row.isSeparator ? 0 : Number(row.total) || Number(row.quantity || 0) * Number(row.unitPrice || 0))
  );
}
export function statementAmount(row: InvoiceItem) {
  return row.sheetReference?.amount ?? Number(row.total || row.unitPrice || 0);
}
// Summary references carry their own outstanding balance, after the source discount.
export function sheetTotals(rows: AccountingSheetRow[], extras?: AccountingSheet["invoiceExtras"]) {
  let items = 0, references = 0, returns = 0;
  for (const row of rows) {
    if (row.isSalesReturnAdjustment) returns += Math.max(0,-sheetLineAmount(row));
    else if (inSummary(row)) references += sheetLineAmount(row);
    else items += sheetLineAmount(row);
  }
  const subtotal = Math.round(items * 100);
  const linked = Math.round(references * 100);
  const returned=Math.round(returns*100);
  const value = Math.max(0, Number(extras?.discountValue) || 0);
  const requested = extras?.discountMode === "percentage" ? subtotal * Math.min(100, value) / 100 : value * 100;
  const discount = Math.max(0, Math.min(subtotal, Math.round(requested)));
  return {
    itemTotal: (subtotal-returned) / 100,
    returnAmount:returned/100,
    referenceTotal: linked / 100,
    total: (subtotal + linked-returned) / 100,
    discountAmount: discount / 100,
    netTotal: (subtotal - discount + linked-returned) / 100,
  };
}
export function sheetNet(sheet: AccountingSheet) {
  return Math.max(0, sheetTotals(sheet.rows, sheet.invoiceExtras).netTotal);
}
function included(rows: Line[]) {
  return rows.flatMap((row) =>
    row.sheetReference ? [row.sheetReference.id, ...row.sheetReference.includedIds] : [],
  );
}
// Snapshots contribute to the displayed document. Their source already books the sale.
export function referenceRow(sheet: Source, placement: "summary" | "items" = "items"): AccountingSheetRow {
  return {
    id: "sheet-ref-" + crypto.randomUUID(),
    details: sheet.name,
    quantity: 0,
    unit: "",
    unitPrice: 0,
    total: 0,
    sheetReference: {
      id: sheet.id,
      amount: sourceBalance(sheet),
      placement,
      includedIds: [...new Set(included(sheet.rows))],
    },
  };
}
export function referenceOptions(sheets: Source[], rows: Line[], target?: string) {
  const used = new Set(included(rows));
  const byId = new Map(sheets.map((s) => [s.id, s]));
  return sheets
    .filter((s) => s.id !== target)
    .map((sheet) => {
      const ids = [sheet.id, ...included(sheet.rows)];
      const visited = new Set<string>();
      const reachesTarget = (id: string): boolean => {
        if (id === target) return true;
        if (visited.has(id)) return false;
        visited.add(id);
        return (byId.get(id)?.rows ?? []).some(
          (r) => !!r.sheetReference && reachesTarget(r.sheetReference.id),
        );
      };
      const amount = sourceBalance(sheet);
      const reason = ids.some((id) => used.has(id))
        ? "سبق إدراجه كلياً أو جزئياً"
        : ids.includes(target ?? "") || reachesTarget(sheet.id)
          ? "يتضمن الفاتورة الحالية"
          : !(amount > 0)
            ? "لا يوجد متبقٍ للتسديد"
            : "";
      return { sheet, amount, reason, ids };
    });
}

// Keep existing sheet IDs intact. Statement IDs have their own namespace.
export const statementKey = (id: string) => "statement:" + id;
export const isStatementKey = (id: string) => id.startsWith("statement:");

export function statementSources(customer: Customer, statements: Invoice[]): Source[] {
  const categories = statementCategories(customer);
  return statements
    .filter((s) => s.customerId === customer.id && !s.isDeleted)
    .map((s, index) => ({
      id: statementKey(s.id),
      statementPaid: statementPaid(s),invoiceExtras:s.invoiceExtras,
      name: s.displayName || `فاتورة ${index + 1}`,
      createdAt: s.createdAt,
      categoryId: categories.find((c) => c.id === s.verticalCategoryId)?.id ?? categories[0]?.id,
      rows: (s.items || [])
        .filter((r) => !r.isSeparator && !r.isPaymentRow && !r.isRemainingRow)
        .map((r) => ({ ...r, unit: r.unit || "", total: statementAmount(r), unitPrice: 0 })),
    }));
}

export function statementCategories(customer: Customer) {
  return (customer.verticalLedgerCategories || []).filter(
    (c) =>
      (!c.ownerAccountId || c.ownerAccountId === customer.id) &&
      (!c.id.startsWith("vertical-category-") || c.id.startsWith(`vertical-category-${customer.id}-`)),
  );
}

export const inSummary = (row: Line) => row.sheetReference?.placement === "summary";
const money = (value = 0) => Math.max(0, Math.round((Number(value) || 0) * 100)) / 100;
export function statementPaid(statement: Invoice) {
  if(statement.invoiceExtras)return sourcePaid({id:statement.id,name:"",rows:[],createdAt:statement.createdAt,invoiceExtras:statement.invoiceExtras});
  const payments = (statement.items || []).filter((r) => r.isSeparator || r.isPaymentRow);
  return payments.length
    ? Math.max(0, payments.reduce((n, r) => n + Math.round((Number(r.isSeparator ? r.paidAmount : r.total ?? r.unitPrice) || 0) * 100), 0) / 100)
    : money(statement.paidAmount);
}
export function sourcePaid(sheet: Source) {
  const extras = sheet.invoiceExtras;
  return (
    sheet.statementPaid ??
    money(
      money(extras?.installmentAgreement?.downPayment) +
        (extras?.installmentPayments || []).reduce((n, p) => (p.cancelledAt ? n : n + (p.returnSettlement ? Math.round((Number(p.amount)||0)*100)/100 : money(p.amount))), 0),
    )
  );
}
export function sourceBalance(sheet: Source) {
  return sheet.balance ?? money(sheetNet(sheet) - sourcePaid(sheet));
}

// Only local merchandise creates debt. A receipt pays local items first, then
// the outstanding parts of linked documents, at most once per source.
export function customerSources(customer: Customer, invoices: Invoice[], excludePaymentFrom?: string) {
  const sheets: Source[] = getCustomerAccountingSheets(customer).map((s) => ({ ...s }));
  const sources = [...sheets, ...statementSources(customer, invoices)];
  const local = new Map<string, number>();
  const applied = new Map<Line, number>();
  const excess = new Map<string, number>();
  const byId = new Map(sources.map((s) => [s.id, s]));
  let paid = 0;
  for (const s of sources) {
    const linked = s.rows.reduce((n, r) => n + (r.sheetReference?.amount || 0), 0);
    const receipts = sourcePaid(s);
    paid += receipts;
    const own = sheetNet(s) - linked - receipts;
    local.set(s.id, money(own));
    excess.set(s.id, money(-own));
  }
  // Historical customer-wide payments have no sheet ID. Apply them once in saved order.
  const allocated=new Map<string,number>();
  let legacy = (customer.accountingSheetPayments || []).reduce((sum, p) => sum + money(p.amount), 0);
  paid += legacy;
  for (const s of sheets) {
    if(isStatementKey(s.id))continue;
    if (!legacy) break;
    const balance = local.get(s.id)!;
    const take = Math.min(balance, legacy);
    local.set(s.id, money(balance - take));
    allocated.set(s.id,take);
    legacy = money(legacy - take);
  }
  function walk(s: Source, budget: number, pay: boolean, seen: Set<string>): number {
    if (seen.has(s.id) || budget <= 0) return 0;
    seen.add(s.id);
    const own = local.get(s.id)!;
    let consumed = Math.min(own, budget);
    if (pay) local.set(s.id, money(own - consumed));
    for (const r of s.rows) {
      const ref = r.sheetReference;
      if (!ref || consumed >= budget) continue;
      const child = byId.get(ref.id);
      if (!child) continue;
      const used = applied.get(r) || 0;
      const take = walk(child, Math.min(money(budget - consumed), money(ref.amount - used)), pay, seen);
      if (pay) applied.set(r, used + take);
      consumed += take;
    }
    return money(consumed);
  }
  for (const s of sources) {
    if (s.id === excludePaymentFrom) continue;
    const extra = excess.get(s.id)!;
    if (extra) walk(s, extra, true, new Set());
  }
  for (const s of sheets) {
    if(isStatementKey(s.id))continue;
    if (!legacy) break;
    const appliedHere=walk(s,legacy,true,new Set());
    allocated.set(s.id,money((allocated.get(s.id)||0)+appliedHere));
    legacy=money(legacy-appliedHere);
  }
  for (const s of sources) s.balance = walk(s, Number.MAX_SAFE_INTEGER, false, new Set());
  return { sources, allocated, unallocated:legacy, ownBalances: local, paid: money(paid), remaining: money([...local.values()].reduce((n, x) => n + x, 0)) };
}
