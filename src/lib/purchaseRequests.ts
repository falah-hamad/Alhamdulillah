import type { Product, Supplier } from "../types";
import { applyPurchaseAction, type PurchaseOrder } from "./purchaseWorkflow";

export const PROCUREMENT_ROUTE = "purchase-requests-quotes";
export const PROCUREMENT_TITLE = "طلبات وعروض أسعار الموردين";
export const REQUEST_STORAGE_KEY = "acc_guest_purchase_requests_v1";
export type RequestLine = { productId: string; name: string; unit: string; quantity: number };
export type SupplierQuote = { id: string; supplierId: string; supplierName: string; reference: string; at: string; prices: number[] };
export type PurchaseRequest = {
  id: string; at: string; title: string; lines: RequestLine[]; quotes: SupplierQuote[];
  choice?: { orderId: string; supplierId: string; quoteId: string; at: string };
};
export type RequestAction = (
  | { type: "create"; title: string; lines: { productId: string; quantity: number }[] }
  | { type: "quote"; supplierId: string; quoteId: string; reference: string; prices: number[] }
  | { type: "convert"; quoteId: string }
) & { id: string; at: string };

export function quoteValue(lines: RequestLine[], prices: number[]): number {
  return lines.reduce((sum, l,i) => sum + Math.round(l.quantity * prices[i]), 0);
}
const validQuantity = (n: number) => n > 0 && n <= 1_000_000 && Math.round(n * 1000) / 1000 === n;
const validPrice = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000_000;
const orderKey = (id: string) => `po-from-${id}`;
export function readLocalRequests(): PurchaseRequest[] {
  try {
    const stored = JSON.parse(localStorage.getItem(REQUEST_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(stored)) throw new Error();
    return stored;
  } catch { throw new Error("تعذّر قراءة طلبات عروض الأسعار المحفوظة."); }
}

export function applyRequestAction(prior: PurchaseRequest | undefined, products: Product[], supplier: Supplier | undefined, action: RequestAction): {
  request: PurchaseRequest; orders?: PurchaseOrder[];
} {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(action.id)) throw new Error("رقم الطلب غير صالح.");
  if (action.type === "create") {
    if (prior) return { request: prior };
    const title = action.title.trim();
    if (!title || title.length > 100) throw new Error("أدخل عنواناً للطلب (حتى 100 حرف).");
    if (!action.lines.length || action.lines.length > 25 || new Set(action.lines.map(l => l.productId)).size !== action.lines.length) throw new Error("أضف من صنف واحد إلى 25 صنفاً مختلفاً.");
    const lines = action.lines.map(line => {
      const product = products.find(p => p.id === line.productId && !p.isDeleted);
      if (!product || !validQuantity(line.quantity)) throw new Error("راجع الصنف والكمية المطلوبة.");
      return { ...line, name: product.name, unit: product.unitName || "قطعة" };
    });
    return { request: { id: action.id, at: action.at, title, lines, quotes: [] } };
  }
  if (!prior) throw new Error("الطلب غير موجود.");
  if (prior.choice) {
    if (action.type === "convert" && prior.choice.quoteId === action.quoteId) return { request: prior };
    throw new Error("تم تحويل هذا الطلب إلى أمر شراء بالفعل.");
  }
  if (!supplier || supplier.isDeleted) throw new Error("المورد غير متاح.");
  if (action.type === "quote") {
    if (supplier.id !== action.supplierId) throw new Error("المورد غير متاح.");
    if (prior.quotes.some(q => q.id === action.quoteId)) return { request: prior };
    if (prior.quotes.length >= 30) throw new Error("الحد الأقصى 30 عرضاً للطلب.");
    const reference = action.reference.trim();
    if (!reference || reference.length > 100) throw new Error("أدخل رقم عرض المورد أو بياناً قصيراً.");
    const total = quoteValue(prior.lines, action.prices);
    if (action.prices.length !== prior.lines.length || !action.prices.every(validPrice) || !validPrice(total) || !total) throw new Error("أدخل سعراً لكل بند وإجمالياً أكبر من صفر.");
    const quote = { id: action.quoteId, supplierId: supplier.id, supplierName: supplier.name, reference, at: action.at, prices: [...action.prices] };
    return { request: { ...prior, quotes: [...prior.quotes, quote] } };
  }
  const quote = prior.quotes.find(q => q.id === action.quoteId && q.supplierId === supplier.id);
  if (!quote) throw new Error("عرض السعر غير موجود.");
  const orderId = orderKey(prior.id);
  if (supplier.purchaseOrders?.some(order => order.id === orderId)) throw new Error("أمر الشراء المرتبط موجود مسبقاً.");
  for (const line of prior.lines) {
    const product = products.find(p => p.id === line.productId && !p.isDeleted);
    if (!product || (product.unitName || "قطعة") !== line.unit) throw new Error(`الصنف ${line.name} محذوف أو تغيّرت وحدته. أنشئ طلباً جديداً.`);
  }
  const result = applyPurchaseAction(supplier, products, {
    type: "create", orderId, at: action.at, note: `من طلب عروض: ${prior.title} · عرض ${quote.reference}`,
    lines: prior.lines.map((line,i) => ({ productId: line.productId, ordered: line.quantity, unitCost: quote.prices[i] })),
  });
  return {
    request: { ...prior, choice: { quoteId: quote.id, orderId, supplierId: supplier.id, at: action.at } },
    orders: result.orders.map(o => o.id === orderId ? { ...o, sourceRequestId: prior.id, sourceQuoteId: quote.id } : o),
  };
}
