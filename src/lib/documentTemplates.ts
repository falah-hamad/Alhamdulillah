import type { AccountingInvoiceAttachment, Invoice, Product } from "../types";

export interface ReadyInvoiceTemplate {
  id: string;
  name: string;
  lines: { productId: string; quantity: number; price: number }[];
  discount: number;
  note: string;
}
export interface TextTemplate { id: string; name: string; body: string; subject?: string }
export interface PrintTemplate {
  builtinKey?:string;
  design?:import("../studio/model").Design; favorite?:boolean; archived?:boolean;
  id: string; name: string; title: string; color: "blue" | "green" | "gray";
  compact: boolean; contact: boolean; footer: string;
  documentKind?: import("./templatePrintData").PrintKind;
  isDefault?: boolean;
  expenseText?: string;
}
export interface DocumentTemplateSettings {
  openAccountInitialized?:boolean;
  ready?: ReadyInvoiceTemplate[];
  print?: PrintTemplate[];
  email?: TextTemplate[];
  sms?: TextTemplate[];
  terms?: TextTemplate[];
  files?: AccountingInvoiceAttachment[];
}
export const templatePages = {
  "template-print": "قوالب للطباعة",
  "template-ready": "قوالب الفواتير الجاهزة",
  "template-email": "قوالب البريد الإلكتروني",
  "template-sms": "قوالب الرسائل SMS",
  "template-terms": "الشروط والأحكام",
  "template-files": "إدارة الملفات والمستندات",
} as const;

export const defaultPrintTemplate: PrintTemplate = {
  id: "", name: "التصميم الأساسي", title: "", color: "blue", compact: false, contact: true, footer: "",
};

export function fromInvoice(invoice: Invoice, name: string, id: string): ReadyInvoiceTemplate {
  const lines = invoice.items
    .filter(i => !i.isSeparator && !i.isDiscountRow && !i.isPaymentRow && !i.isRefundRow && !i.sheetReference)
    .map(i => ({productId: i.productId || "", quantity: i.quantity, price: i.unitPrice}));
  if (!lines.length || lines.length > 50 || lines.some(l =>
    !l.productId || !Number.isFinite(l.quantity) || l.quantity <= 0 || !Number.isFinite(l.price) || l.price < 0))
    throw Error("اختر فاتورة فيها أصناف من المخزون وبكميات وأسعار صالحة (حد أقصى 50 بنداً).");
  const discount = invoice.items.filter(i => i.isDiscountRow).reduce((sum,i)=>sum+Math.max(0,-i.total),0);
  return {id, name: name.trim(), lines, discount, note: ""};
}

export function prepareTemplateLines(template: ReadyInvoiceTemplate, products: Product[], newId: () => string) {
  const quantities = new Map<string, number>();
  return template.lines.map(l => {
    const p = products.find(p => p.id === l.productId && !p.isDeleted);
    if (!p) throw Error("أحد أصناف القالب غير متاح. حدّث القالب قبل استخدامه.");
    const requested = (quantities.get(l.productId) || 0) + l.quantity;
    if (!Number.isFinite(requested) || requested > p.quantity)
      throw Error("المخزون لا يكفي للصنف: " + p.name);
    quantities.set(l.productId, requested);
    return { id: newId(), productId: p.id, details: p.name, quantity: l.quantity,
      unitPrice: l.price, total: l.price * l.quantity, unitCost: p.purchasePrice };
  });
}
export const messageFields = ["العميل","المؤسسة","رقم_الفاتورة","المتبقي","الاستحقاق"] as const;
export function fillMessage(body: string, values: Partial<Record<(typeof messageFields)[number], string>>) {
  return body.replace(/\{\{([^{}]+)\}\}/g, (_, field) => {
    const value = values[field as keyof typeof values];
    if (typeof value !== "string" || !value.trim()) throw Error("بيانات غير متاحة للحقل: " + field);
    return value;
  });
}

export const expenseFields=["المؤسسة","رقم_القيد","التاريخ","الحساب","البيان","المبلغ","العملة"] as const;
export function renderExpenseTemplate(text: string, values: Record<(typeof expenseFields)[number],string>) {
  const unknown = [...text.matchAll(/\{\{([^{}]+)\}\}/g)].find(([,key])=>!expenseFields.includes(key as typeof expenseFields[number]));
  if (unknown) throw Error("حقل غير مدعوم: "+unknown[1]);
  return text.replace(/\{\{([^{}]+)\}\}/g,(_,field)=>values[field as keyof typeof values]||"");
}

export function safeDocumentUrl(url: string) {
  try { return new URL(url).protocol === "https:" && new URL(url).hostname === "firebasestorage.googleapis.com"; }
  catch { return false; }
}
