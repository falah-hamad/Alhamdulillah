import type { AccountingInvoiceExtras, AccountingInvoicePaymentEntry as Payment } from "../types";

export const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " د.ع";
export const receiptNumber = (p: Payment) => p.id.replace(/^invoice-payment-/, "");
export const describe = (p: Payment) =>
  [money(p.amount), p.date, p.time, p.method, p.receivedBy, p.notes].filter(Boolean).join(" · ");

// Keep voids outside the live payments collection so older readers also exclude them.
export function recordReceiptChanges(
  extras: AccountingInvoiceExtras,
  next: Payment[],
  at: string,
): AccountingInvoiceExtras {
  const previous = extras.installmentPayments || [];
  const ids = new Set(next.map((p) => p.id));
  const removed = previous.filter((p) => !ids.has(p.id)).map((p) => ({ ...p, cancelledAt: at }));
  const installmentPayments = next.map((p) => {
    const old = previous.find((x) => x.id === p.id);
    if (!old || describe(old) === describe(p)) return p;
    return { ...p, revisions: [...(old.revisions || []), { at, before: describe(old), after: describe(p) }] };
  });
  return {
    ...extras,
    installmentPayments,
    cancelledPayments: [...(extras.cancelledPayments || []), ...removed],
  };
}

// Compute balances in chronological order before any filtering or display sorting.
export function receiptRows(entries: Payment[], opening: number) {
  let balance = Math.round(opening * 100);
  const stamp = (p: Payment) => p.date + (p.time || "") + (p.recordedAt || "");
  return [...entries]
    .sort((a, b) => stamp(a).localeCompare(stamp(b)))
    .map((p, i) => {
      const before = balance / 100;
      if (!p.cancelledAt) balance -= Math.round(p.amount * 100);
      return { p, number: i + 1, before, after: balance / 100 };
    });
}
