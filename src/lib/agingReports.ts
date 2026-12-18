import { calendarDate } from "./calendarDate";
import type { AppModule, Customer, Invoice, Supplier } from "../types";
import {clientDues} from "./clientAccounts";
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
  return customers.flatMap(c=>clientDues(c,invoices)).filter(d=>d.amount>0);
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
