import type { AccountingSheet, AccountingSheetRow, InvoiceItem, Customer, Invoice } from "../types";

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
export function sheetNet(sheet: AccountingSheet) {
  const total = sheet.rows.reduce((sum, row) => sum + sheetLineAmount(row), 0);
  const value = Math.max(0, Number(sheet.invoiceExtras?.discountValue) || 0);
  const discount =
    sheet.invoiceExtras?.discountMode === "percentage" ? (total * Math.min(100, value)) / 100 : value;
  return Math.max(0, Math.round((total - discount) * 100) / 100);
}
function included(rows: Line[]) {
  return rows.flatMap((row) =>
    row.sheetReference ? [row.sheetReference.id, ...row.sheetReference.includedIds] : [],
  );
}
// Snapshots contribute to the displayed document. Their source already books the sale.
export function referenceRow(sheet: AccountingSheet): AccountingSheetRow {
  return {
    id: "sheet-ref-" + crypto.randomUUID(),
    details: sheet.name,
    quantity: 0,
    unit: "",
    unitPrice: 0,
    total: 0,
    sheetReference: {
      id: sheet.id,
      amount: sheetNet(sheet),
      includedIds: [...new Set(included(sheet.rows))],
    },
  };
}
export function referenceOptions(sheets: AccountingSheet[], rows: Line[], target?: string) {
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
      const amount = sheetNet(sheet);
      const reason = ids.some((id) => used.has(id))
        ? "سبق إدراجه كلياً أو جزئياً"
        : ids.includes(target ?? "") || reachesTarget(sheet.id)
          ? "يتضمن الكشف أو القائمة الحالية"
          : !(amount > 0)
            ? "لا يوجد مبلغ"
            : "";
      return { sheet, amount, reason, ids };
    });
}

// Keep existing sheet IDs intact. Statement IDs have their own namespace.
export const statementKey = (id: string) => "statement:" + id;
export const isStatementKey = (id: string) => id.startsWith("statement:");

export function statementSources(customer: Customer, statements: Invoice[]): AccountingSheet[] {
  const categories = statementCategories(customer);
  return statements
    .filter((s) => s.customerId === customer.id && !s.isDeleted)
    .map((s, index) => ({
      id: statementKey(s.id),
      name: s.displayName || `كشف الحساب ${index + 1}`,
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
