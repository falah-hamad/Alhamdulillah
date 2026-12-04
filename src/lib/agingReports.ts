import { calendarDate } from "./calendarDate";
import type { AppModule, Customer, Invoice, Supplier } from "../types";
import { getCustomerLedgerTotals, getInvoiceLedgerTotals } from "./debtLedgerSources";
import { purchaseTotals } from "./purchaseWorkflow";

export const AGING_PAGES = {
  "receivable-aging": { title: "أعمار ديون العملاء", modules: ["reports", "receivables"] },
  "payable-aging": { title: "أعمار مستحقات الموردين", modules: ["reports", "suppliers", "inventory"] },
} as const satisfies Record<string, { title: string; modules: readonly AppModule[] }>;
export type AgingPage = keyof typeof AGING_PAGES;
export const agingPageEnabled = (page: AgingPage, modules: readonly AppModule[]) =>
  AGING_PAGES[page].modules.every(module => modules.includes(module));

export const AGING_BUCKETS = {
  current: "غير متأخر",
  "1-30": "متأخر 1–30 يوم",
  "31-60": "متأخر 31–60 يوم",
  "61-90": "متأخر 61–90 يوم",
  "90+": "متأخر أكثر من 90 يوم",
  undated: "بلا موعد محدد",
} as const;
export type AgingBucket = keyof typeof AGING_BUCKETS;
export type OpenBalance = {
  id: string; partyId: string; name: string; document: string; documentId?: string;
  amount: number; dueDate?: string;
};
const safe = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;

export function agingBucket(dueDate: string | undefined, today: string): AgingBucket {
  const due = calendarDate(dueDate);
  if (!due || !calendarDate(today)) return "undated";
  const days = (Date.parse(today) - Date.parse(due)) / 86_400_000;
  return days <= 0 ? "current" : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
}

export function customerOpenBalances(customers: Customer[], invoices: Invoice[]): OpenBalance[] {
  const accounts = new Map(customers.filter(c => !c.isDeleted).map(c => [c.id, c]));
  const rows: OpenBalance[] = [];
  for (const invoice of invoices) {
    const account = accounts.get(invoice.customerId);
    if (!account || invoice.isDeleted) continue;
    const balance = getInvoiceLedgerTotals(invoice).remaining;
    if (balance <= 0) continue;
    const base = { partyId: account.id, name: account.name, documentId: invoice.id };
    const label = invoice.displayName || invoice.invoiceNumber || "كشف الحساب";
    const plan = Array.isArray(invoice.installments) ? invoice.installments : [];
    const slices = plan.map(p => ({ ...p, amount: Math.max(0, safe(p.amount) - safe(p.paidAmount)) }));
    const scheduled = slices.reduce((sum, p) => sum + p.amount, 0);
    // A general payment or return can change the ledger without identifying
    // which installment changed. In that case age none of the disputed balance.
    if (plan.length && scheduled <= balance) {
      for (const [i, part] of slices.entries()) {
        if (part.amount > 0) rows.push({ ...base, id: `installment:${invoice.id}:${i}`, document: `${label} · قسط ${i + 1}`, amount: part.amount, dueDate: calendarDate(part.dueDate) });
      }
      if (balance > scheduled) rows.push({ ...base, id: `unallocated:${invoice.id}`, document: `${label} · مبلغ غير مجدول`, amount: balance - scheduled });
    } else {
      rows.push({ ...base, id: `invoice:${invoice.id}`, document: plan.length ? `${label} · جدول الأقساط غير مطابق للرصيد` : label, amount: balance, dueDate: plan.length ? undefined : calendarDate(invoice.dueDate) });
    }
  }
  for (const account of accounts.values()) {
    const { remaining } = getCustomerLedgerTotals(account, []);
    if (remaining > 0) rows.push({ partyId: account.id, name: account.name, id: `sheet:${account.id}`, document: "القائمة الحسابية", amount: remaining });
  }
  return rows;
}

export function supplierOpenBalances(suppliers: Supplier[]): OpenBalance[] {
  return suppliers.filter(s => !s.isDeleted).flatMap(supplier =>
    (supplier.purchaseOrders ?? []).flatMap(order => {
      if (!order.invoice) return [];
      const { remaining } = purchaseTotals(order);
      if (remaining <= 0) return [];
      return [{
        id: `purchase:${supplier.id}:${order.id}`, name: supplier.name, partyId: supplier.id,
        document: order.invoice.reference, documentId: order.id, amount: remaining, dueDate: calendarDate(order.invoice.dueDate),
      }];
    }));
}
