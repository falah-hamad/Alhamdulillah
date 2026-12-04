import type { AppModule, Customer, Invoice, Product, Supplier } from "../types";
import { getInvoiceLedgerTotals } from "./debtLedgerSources";
import { purchaseTotals } from "./purchaseWorkflow";
import { calendarDate } from "./calendarDate";

export const REPORT_ROUTES = {
  "sales-report": { title: "تقارير المبيعات", modules: ["reports", "sales"] },
  "purchases-report": { title: "تقارير المشتريات", modules: ["reports", "suppliers", "inventory"] },
  "inventory-report": { title: "تقارير المخزون", modules: ["reports", "inventory"] },
} as const satisfies Record<string, { title: string; modules: readonly AppModule[] }>;
export type OperationReport = keyof typeof REPORT_ROUTES;
export const reportEnabled = (report: OperationReport, modules: readonly AppModule[]) =>
  REPORT_ROUTES[report].modules.every(module => modules.includes(module));

export const saleReportRows = (customers: Customer[], invoices: Invoice[]) => {
  const active = new Map(customers.filter(c => !c.isDeleted).map(c => [c.id, c.name]));
  return invoices.flatMap(invoice => {
    if (invoice.isDeleted || !active.has(invoice.customerId)) return [];
    const { sales, paid, remaining } = getInvoiceLedgerTotals(invoice);
    if (sales <= 0) return [];
    return [{ id: invoice.id, ownerId: invoice.customerId, name: active.get(invoice.customerId)!, label: invoice.displayName || invoice.invoiceNumber,
      date: calendarDate((invoice.date || invoice.createdAt || "").slice(0,10)), amount: sales, paid, remaining }];
  });
};
export const purchaseReportRows = (suppliers: Supplier[]) => suppliers.filter(s => !s.isDeleted).flatMap(supplier =>
  (supplier.purchaseOrders ?? []).flatMap(order => {
    if (!order.invoice) return [];
    const { billed, paid, remaining } = purchaseTotals(order);
    return [{ id: order.id, ownerId: supplier.id, name: supplier.name, label: order.invoice.reference,
      date: calendarDate((order.invoice.at || "").slice(0,10)), amount: billed, paid, remaining }];
  }));
export const inventoryReportRows = (products: Product[]) => products.filter(p => !p.isDeleted).map(p => {
  const quantity = Number(p.quantity);
  const cost = Number(p.purchasePrice);
  const estimate = Number.isFinite(quantity) && p.purchasePrice != null && Number.isFinite(cost) && cost >= 0 ? quantity * cost : null;
  return { id: p.id, name: p.name, category: p.category, quantity: Number.isFinite(quantity) ? quantity : null, unit: p.unitName || "قطعة",
    estimate: estimate != null && Number.isFinite(estimate) ? estimate : null };
});

export type StockCount = { id: string; at: string; expected: number; counted: number; reason: string };
const rounded = (value: number) => Math.round(value * 1000) / 1000;
/** Update only quantity/history, using the exact prior quantity as a concurrency check. */
export function stockCountPatch(product: Product, count: StockCount) {
  if (product.isDeleted) throw new Error("الصنف غير متاح.");
  const current = Number(product.quantity);
  if (!Number.isFinite(current) || current !== count.expected) throw new Error("المخزون تغيّر منذ فتح الجرد. أعد اختيار الصنف وراجع الكمية.");
  if (!Number.isFinite(count.counted) || count.counted < 0 || count.counted > 1_000_000_000 || rounded(count.counted) !== count.counted) {
    throw new Error("أدخل كمية من صفر إلى مليار، وبحد أقصى ثلاث خانات عشرية.");
  }
  const reason = count.reason.trim();
  if (!reason || reason.length > 180) throw new Error("أدخل سبب التسوية (حتى 180 حرف).");
  const delta = rounded(count.counted - current);
  if (!delta) throw new Error("الكمية المعدودة مطابقة للمخزون؛ ماكو تسوية للتسجيل.");
  const movement = { id: count.id, type: "adjustment" as const, createdAt: count.at, quantity: delta,
    note: `جرد: ${current} ← ${count.counted} · ${reason}`,
    ...(Number.isFinite(product.purchasePrice) ? { unitCost: product.purchasePrice } : {}) };
  return { quantity: count.counted, stockMovements: [movement, ...(Array.isArray(product.stockMovements) ? product.stockMovements : [])].slice(0,250) };
}

export function expenseJournalLines(accounts: import("./generalLedger").ChartAccount[], expense: string, payment: string, amount: number, description: string) {
  if (!accounts.some(a => a.id === expense && a.isActive && a.type === "expense")) throw new Error("اختر حساب مصروف فعال.");
  if (!["1000", "1010"].includes(payment) || !accounts.some(a => a.id === payment && a.isActive && a.type === "asset")) throw new Error("اختر صندوقاً أو حساباً بنكياً فعالاً.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000 || Math.round(amount * 100) / 100 !== amount) throw new Error("أدخل مبلغاً صحيحاً أكبر من صفر، وبحد أقصى خانتين عشريتين.");
  if (!description.trim()) throw new Error("اكتب بيان المصروف.");
  return [{ accountId: expense, debit: amount, credit: 0, description: description.trim() }, { accountId: payment, debit: 0, credit: amount, description: description.trim() }];
}
