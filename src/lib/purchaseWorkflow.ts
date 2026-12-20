import { calendarDate } from "./calendarDate";
import type { Product, Supplier } from "../types";

type Printed = { printSnapshot?: import("../studio/invoiceDesign").InvoicePrintSnapshot | null };
export interface PurchaseLine {
  productId: string; name: string; unit: string; ordered: number; unitCost: number; received: number; returned: number;
}
export interface PurchaseEvent extends Printed {
  id: string; type: "receipt" | "return" | "payment"; at: string; reference: string; quantities?: Record<string, number>; amount?: number;
}
export interface PurchaseOrder extends Printed {
  id: string; createdAt: string; note: string; lines: PurchaseLine[];
  invoice?: Printed & { reference: string; at: string; dueDate?: string };
  events: PurchaseEvent[];
  sourceRequestId?: string;
  sourceQuoteId?: string;
}
type Details = { eventId: string; at: string; reference: string };
export type PurchaseAction = Printed & (
  | { type: "create"; orderId: string; at: string; note: string; lines: Array<{ productId: string; ordered: number; unitCost: number }> }
  | ({ orderId: string; type: "receipt" | "return"; quantities: Record<string, number> } & Details)
  | ({ orderId: string; type: "invoice"; dueDate?: string } & Details)
  | ({ orderId: string; type: "payment"; amount: number } & Details));

const qty = (n: number) => Math.round(n * 1000) / 1000;
const validQty = (n: number) => Number.isFinite(n) && n > 0 && n <= 1_000_000 && qty(n) === n;
const validMoney = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000_000;
export const fullyReceived = (order: PurchaseOrder) => order.lines.every(line => line.received === line.ordered);
const receivedValue = (order: PurchaseOrder) => order.lines.reduce((sum, line) => sum + Math.round(qty(line.received - line.returned) * line.unitCost), 0);

export function purchaseTotals(order: PurchaseOrder) {
  const ordered = order.lines.reduce((sum, line) => sum + Math.round(line.ordered * line.unitCost), 0);
  const billed = order.invoice ? receivedValue(order) : 0;
  const paid = order.events.filter(e => e.type === "payment").reduce((sum, e) => sum + (e.amount || 0), 0);
  return { ordered, billed, paid, remaining: billed - paid };
}

export function applyPurchaseAction(supplier: Supplier, products: Product[], action: PurchaseAction): { orders: PurchaseOrder[]; products: Product[] } {
  if (supplier.isDeleted) throw new Error("المورد غير متاح.");
  const print = action.printSnapshot ? {printSnapshot:action.printSnapshot} : {};
  const orders = Array.isArray(supplier.purchaseOrders) ? supplier.purchaseOrders : [];
  const prior = orders.find(o => o.id === action.orderId);
  const getProduct = (id: string) => products.find(p => p.id === id && !p.isDeleted);
  if (action.type === "create") {
    if (prior) return { orders, products: [] };
    if (!action.lines.length || action.lines.length > 50 || new Set(action.lines.map(line => line.productId)).size !== action.lines.length) throw new Error("أضف من صنف واحد إلى 50 صنفاً مختلفاً.");
    const lines = action.lines.map(line => {
      const product = getProduct(line.productId);
      if (!product || !validQty(line.ordered) || !validMoney(line.unitCost) || !validMoney(Math.round(line.ordered * line.unitCost))) throw new Error("راجع الصنف والكمية وتكلفة الوحدة.");
      return { ...line, name: product.name, unit: product.unitName || "قطعة", received: 0, returned: 0 };
    });
    if (!validMoney(lines.reduce((sum, line) => sum + Math.round(line.ordered * line.unitCost), 0))) throw new Error("إجمالي الطلب خارج الحدود.");
    return { orders: [{ ...print, id: action.orderId, createdAt: action.at, note: action.note.trim(), lines, events: [] }, ...orders], products: [] };
  }
  if (!prior) throw new Error("طلب الشراء غير موجود.");
  if (prior.events.some(e => e.id === action.eventId)) return { orders, products: [] };
  const changed = (order: PurchaseOrder, changedProducts: Product[] = []) => ({ orders: orders.map(o => o.id === prior.id ? order : o), products: changedProducts });
  const reference = action.reference.trim();
  if (!reference) throw new Error("أدخل رقم المستند أو بيان العملية.");
  if (action.type === "invoice") {
    if (prior.invoice) throw new Error("هذا الطلب مفوتر بالفعل.");
    if (!fullyReceived(prior) || receivedValue(prior) === 0) throw new Error("أكمل الاستلام قبل الفوترة. لازم يبقى مبلغ للفوترة بعد المرتجع.");
    if (orders.some(o => o.invoice?.reference.toLocaleLowerCase() === reference.toLocaleLowerCase())) throw new Error("رقم الفاتورة مسجل لهذا المورد من قبل.");
    const dueDate = calendarDate(action.dueDate);
    if (action.dueDate && !dueDate) throw new Error("تاريخ الاستحقاق غير صالح.");
    return changed({ ...prior, invoice: { ...print, reference, at: action.at, ...(dueDate ? { dueDate } : {}) } });
  }
  const detail = { ...print, id: action.eventId, type: action.type, at: action.at, reference };
  if (action.type === "payment") {
    const { remaining } = purchaseTotals(prior);
    if (!prior.invoice || !validMoney(action.amount) || action.amount <= 0 || action.amount > remaining) throw new Error("التسديد لازم يكون أكبر من صفر وما يتجاوز رصيد الفاتورة.");
    return changed({ ...prior, events: [...prior.events, { ...detail, amount: action.amount }] });
  }
  if (action.type === "receipt" && prior.invoice) throw new Error("لا يمكن تعديل الاستلام بعد الفوترة.");
  const quantities = action.quantities;
  const ids = Object.keys(quantities);
  if (!ids.length || ids.some(id => !prior.lines.some(l => l.productId === id) || !validQty(quantities[id]))) throw new Error("حدد كمية صالحة لصنف من الطلب.");
  const isReturn = action.type === "return";
  const changedProducts: Product[] = [];
  const lines = prior.lines.map(line => {
    const requested = quantities[line.productId];
    if (!requested) return line;
    const current = getProduct(line.productId);
    const limit = qty(isReturn ? line.received - line.returned : line.ordered - line.received);
    if (!current || requested > limit || (isReturn && requested > Number(current.quantity))) throw new Error(`الكمية غير متاحة لهذه العملية: ${line.name}.`);
    const delta = isReturn ? -requested : requested;
    const updatedStock = qty(Number(current.quantity) + delta);
    if (!Number.isFinite(updatedStock) || updatedStock < 0) throw new Error("رصيد المخزون غير صالح.");
    const movement = {
      id: `${action.eventId}-${line.productId}`, type: isReturn ? "return" as const : "restock" as const,
      quantity: delta, createdAt: action.at, note: `${isReturn ? "مرتجع شراء" : "استلام شراء"} · ${reference}`,
      referenceId: prior.id, unitCost: line.unitCost,
    };
    changedProducts.push({ ...current, quantity: updatedStock, stockMovements: [movement, ...(current.stockMovements || [])].slice(0, 250) });
    return { ...line, received: qty(line.received + (isReturn ? 0 : requested)), returned: qty(line.returned + (isReturn ? requested : 0)) };
  });
  const updated = { ...prior, lines, events: [...prior.events, { ...detail, quantities }] };
  if (updated.invoice && purchaseTotals(updated).remaining < 0) throw new Error("هذا المرتجع يحتاج استرداد مبلغ من المورد. سجّل مرتجعاً ضمن المبلغ غير المسدّد.");
  return changed(updated, changedProducts);
}
