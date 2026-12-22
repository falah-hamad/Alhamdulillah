import type { AccountingInvoiceExtras as Extras } from "../types";

export type SettlementExtras = Extras & { receiptDate?: string };
const keys = ["paymentMethod","paymentStatus","dueDate","cashDate","receiptDate","settlementMode",
  "installmentAgreement","installmentPayments","cancelledPayments","closedPlans"] as const;

// Replace the entire payment slice, including keys removed when a plan is closed.
export function withSettlement(invoice: SettlementExtras, payment: SettlementExtras): SettlementExtras {
  const next = {...invoice};
  for (const key of keys) {
    delete next[key];
    if (payment[key] !== undefined) Object.assign(next,{[key]:payment[key]});
  }
  return next;
}
export function settlementChanged(a: SettlementExtras,b: SettlementExtras) {
  return keys.some(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]));
}
