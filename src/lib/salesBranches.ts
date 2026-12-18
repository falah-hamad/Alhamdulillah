import type { Invoice } from "../types";
import { getInvoiceLedgerTotals } from "./debtLedgerSources";

export const salesBranches = {
  invoices: "إدارة الفواتير",
  "create-invoice": "إنشاء فاتورة",
  "credit-notes": "إشعارات دائنة",
  returns: "الفواتير المرتجعة",
  "recurring-invoices": "الفواتير الدورية",
  "customer-payments": "مدفوعات العملاء",
  "sales-settings": "إعدادات المبيعات",
} as const;

export const methods = ["نقدي", "تحويل بنكي", "بطاقة", "شيك", "أخرى"];

export function creditLimit(invoice: Invoice) {
  if (invoice.installments?.length || (invoice.items || []).some(i => i.sheetReference)) return 0;
  return getInvoiceLedgerTotals(invoice).remaining;
}

export function issueCredit(invoice: Invoice, amount: number, reason: string, at: string): Invoice {
  const cents = Math.round(amount * 100);
  if (!reason.trim() || !Number.isSafeInteger(cents) || cents <= 0 || cents / 100 !== amount ||
      cents > Math.round(creditLimit(invoice) * 100)) throw new Error("أدخل السبب ومبلغاً موجباً لا يتجاوز الرصيد المتبقي.");
  const {sales, paid} = getInvoiceLedgerTotals(invoice);
  const grandTotal = (Math.round(sales * 100) - cents) / 100;
  const id = "CN-" + crypto.randomUUID();
  return { ...invoice, grandTotal, paidAmount: paid, remainingAmount: (Math.round(grandTotal * 100) - Math.round(paid * 100)) / 100,
    items: [...invoice.items, { id, details: "إشعار دائن · " + reason.trim(), quantity: 0,
      unitPrice: -amount, total: -amount, creditNoteAt: at }] };
}

export function repeatableLines(invoice: Invoice) {
  return (invoice.items || []).filter(i => i.productId && i.quantity > 0 && !i.isSeparator && !i.isPaymentRow && !i.isRemainingRow && !i.sheetReference && !i.isRefundRow);
}

// Anchor monthly cycles to the original day, even after a short February.
export function nextCycle(source: Invoice, invoices: Invoice[]) {
  const plan = source.repeatPlan;
  if (!plan?.active) return "";
  const used = new Set(invoices.filter(i => i.repeatSource === source.id).map(i => i.repeatDate));
  const [year, month, day] = plan.first.split("-").map(Number);
  for (let n = 0; n <= used.size; n++) {
    const index = month - 1 + n;
    const date = plan.frequency === "weekly" ? new Date(Date.UTC(year, month - 1, day + 7 * n))
      : new Date(Date.UTC(year, index, Math.min(day, new Date(Date.UTC(year, index + 1, 0)).getUTCDate())));
    const key = date.toISOString().slice(0, 10);
    if (!used.has(key)) return key;
  }
  return "";
}
