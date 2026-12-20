import BoundDocument from "../studio/BoundDocument";
import {captureKind} from "../studio/invoiceDesign";
import {templateDocuments} from "../lib/templatePrintData";
import type {SystemSettings} from "../types";
import { useState,useMemo } from "react";
import type { FormEvent } from "react";
import type { Product, Supplier } from "../types";
import { fullyReceived, purchaseTotals, type PurchaseOrder, type PurchaseAction } from "../lib/purchaseWorkflow";
import { formatThousands } from "../utils/numberFormatting";

export const PURCHASE_PAGES = {
  "purchase-orders": ["create", "طلبات الشراء"],
  "purchase-invoices": ["invoice", "فواتير الشراء"],
  "purchase-receipts": ["receipt", "استلام البضاعة"],
  "purchase-returns": ["return", "مرتجعات المشتريات"],
  "purchase-payments": ["payment", "سندات الدفع للموردين"],
} as const;
export type PurchasePage = keyof typeof PURCHASE_PAGES;
const css = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";
const btn = "min-h-11 rounded-lg bg-blue-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const help = {
  create: "اختر المورد والأصناف. الطلب وحده لا يغيّر المخزون ولا ينشئ ديناً.",
  receipt: "سجّل الكمية التي وصلت، حتى لو وصلت على دفعات. تتحدّث كمية المخزون عند اعتماد الاستلام.",
  invoice: "بعد استلام الطلب بالكامل، سجّل رقم فاتورة المورد. لا تُضاف البضاعة للمخزون مرة ثانية.",
  return: "سجّل المرتجع من الكمية المستلمة. ينخفض المخزون ورصيد الفاتورة إن كانت مفوترة. ردّ المبالغ المدفوعة غير مدعوم هنا.",
  payment: "اختر فاتورة المورد وسجّل المبلغ المدفوع فعلاً. هذا سند تسجيل، ما يرسل فلوس.",
};
const eventName = { receipt: "استلام", return: "مرتجع", payment: "تسديد" };
const canAct = (order: PurchaseOrder, mode: typeof PURCHASE_PAGES[PurchasePage][0]) =>
  mode === "receipt" ? !order.invoice && !fullyReceived(order)
  : mode === "invoice" ? !order.invoice && fullyReceived(order) && order.lines.some(l => l.received > l.returned && l.unitCost > 0)
  : mode === "return" ? order.lines.some(l => l.received > l.returned)
  : mode === "payment" ? Boolean(order.invoice && purchaseTotals(order).remaining > 0) : false;

export default function PurchaseWorkflowView({ settings,page, suppliers, products, currency, save, initialPurchase }: {
  settings:SystemSettings; key?: string; page: PurchasePage; suppliers: Supplier[]; products: Product[]; currency: string;
  initialPurchase?: { supplierId: string; orderId: string };
  save: (supplierId: string, action: PurchaseAction) => Promise<void>;
}) {
  const [mode, title] = PURCHASE_PAGES[page];
  const availableSuppliers = suppliers.filter(s => !s.isDeleted);
  const [supplierId, setSupplierId] = useState(initialPurchase?.supplierId ?? "");
  const [focusOrder, setFocusOrder] = useState(initialPurchase?.orderId ?? "");
  const [orderId, setOrderId] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("");
  const [lines, setLines] = useState<Extract<PurchaseAction, { type: "create" }>["lines"]>([]);
  const [reference, setReference] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [amount, setAmount] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const supplier = availableSuppliers.find(s => s.id === supplierId);
  const orders = supplier?.purchaseOrders ?? [];
  const order = orders.find(o => o.id === orderId);
  const visibleOrders = orders.filter(o => focusOrder ? o.id === focusOrder && (mode !== "invoice" || o.invoice) : mode === "create" || canAct(o, mode) || (mode === "invoice" ? o.invoice : o.events.some(e => e.type === mode)));
  const currentPage = Math.min(pageIndex, Math.max(0, Math.ceil(visibleOrders.length / 20) - 1));
  const money = (n: number) => `${formatThousands(n)} ${currency}`;
  const addLine = () => {
    if (!productId || !quantity.trim() || !unitCost.trim() || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0 || !Number.isSafeInteger(Number(unitCost)) || Number(unitCost) < 0) {
      setMessage("اختر الصنف وأدخل الكمية والتكلفة."); return;
    }
    if (lines.some(l => l.productId === productId)) { setMessage("الصنف موجود بالطلب. احذفه إذا تريد تغيير الكمية."); return; }
    setLines([...lines, { productId, ordered: Number(quantity), unitCost: Number(unitCost) }]);
    setProductId(""); setUnitCost(""); setQuantity("1"); setMessage("");
  };
  const kind=({create:"purchaseOrders",invoice:"purchases",receipt:"purchaseReceipt",return:"purchaseReturns",payment:"supplierPayments"} as const)[mode];
  const snapshot=useMemo(()=>captureKind(settings,kind),[settings,kind]);
  const documents=(o:PurchaseOrder)=>supplier?templateDocuments(kind,{
    suppliers:[{...supplier,purchaseOrders:[o]}],products,invoices:[],customers:[],receipts:[],records:[],entries:[],accounts:[],appointments:[]
  }):[];
  const atDraft=new Date().toISOString();
  const draftOrder:PurchaseOrder=mode==="create"?{
    id:"مسودة",createdAt:atDraft,note:reference,events:[],lines:lines.map(l=>{
      const product=products.find(p=>p.id===l.productId);
      return {...l,name:product?.name||"",unit:product?.unitName||"",received:0,returned:0};
    })
  }:{
    ...(order||{id:"مسودة",createdAt:atDraft,note:"",lines:[]}),
    invoice:mode==="invoice"?{reference:reference||"مسودة",at:atDraft,dueDate}:order?.invoice,
    events:mode==="invoice"?[]:[{id:"مسودة",at:atDraft,reference:reference||"مسودة",type:mode,amount:Number(amount)||0,
      quantities:Object.fromEntries(Object.entries(quantities).map(([k,v])=>[k,Number(v)||0]))}]
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !supplier) return;
    const at = new Date().toISOString();
    let action: PurchaseAction;
    if (mode === "create") action = { type: mode, orderId: id("po"), at, lines, note: reference };
    else {
      if (!order || !canAct(order, mode)) { setMessage("اختر طلباً صالحاً لهذه العملية."); return; }
      const common = { orderId: order.id, at, eventId: id(mode), reference };
      action = mode === "invoice" ? { ...common, type: mode, ...(dueDate ? { dueDate } : {}) }
        : mode === "payment" ? { ...common, type: mode, amount: Number(amount) }
        : { ...common, type: mode, quantities: Object.fromEntries(Object.entries<string>(quantities).filter(([, value]) => value.trim() && Number(value) !== 0).map(([key, value]) => [key, Number(value)])) };
    }
    if(snapshot)action.printSnapshot=snapshot;
    setBusy(true); setMessage("");
    try {
      await save(supplier.id, action);
      setReference(""); setDueDate(""); setLines([]); setAmount(""); setQuantities({}); setOrderId(""); setPageIndex(0);
      setMessage("تم حفظ العملية.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "تعذّر الحفظ."); }
    finally { setBusy(false); }
  };
  return <div dir="rtl" className="space-y-4">
    <header className="rounded-xl bg-white p-4 shadow-sm"><h2 className="text-lg font-extrabold">{title}</h2><p className="mt-2 text-sm text-slate-600">{help[mode]}</p></header>
    {!focusOrder && <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <label className="block text-sm font-bold">المورد<select required className={css} value={supplierId} disabled={busy} onChange={e => { setSupplierId(e.target.value); setOrderId(""); setQuantities({}); setLines([]); setPageIndex(0); }}>
        <option value="">{availableSuppliers.length ? "اختر المورد" : "أضف مورداً من قائمة الموردين أولاً"}</option>
        {availableSuppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {mode === "create" ? <>
        <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
          <label className="text-sm font-bold">الصنف<select className={css} value={productId} onChange={e => { setProductId(e.target.value); const p = products.find(p => p.id === e.target.value); setUnitCost(p ? String(Math.round(p.purchasePrice)) : ""); }}><option value="">اختر من البضاعة</option>{products.filter(p => !p.isDeleted).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="text-sm font-bold">الكمية المطلوبة<input className={css} type="number" min="0.001" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
          <label className="text-sm font-bold">تكلفة الوحدة<input className={css} type="number" min="0" step="1" value={unitCost} onChange={e => setUnitCost(e.target.value)} /></label>
          <button type="button" className="mt-auto min-h-11 rounded-lg border px-3 font-bold" onClick={addLine}>إضافة الصنف للطلب</button>
        </div>
        <ul className="divide-y">{lines.map(line => <li key={line.productId} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
          <span>{products.find(p => p.id === line.productId)?.name} · {line.ordered} × {money(line.unitCost)}</span>
          <button type="button" className="font-bold text-rose-700" onClick={() => setLines(lines.filter(l => l.productId !== line.productId))}>حذف</button>
        </li>)}</ul>
      </> : <>
        <label className="block text-sm font-bold">طلب الشراء<select required className={css} value={orderId} disabled={busy} onChange={e => { setOrderId(e.target.value); setQuantities({}); setAmount(""); }}>
          <option value="">اختر الطلب</option>{orders.filter(o => canAct(o, mode)).map(o => <option key={o.id} value={o.id}>{o.invoice?.reference || o.id.slice(-8)} · {o.createdAt.slice(0,10)} · {o.lines.map(l => l.name).join("، ")}</option>)}</select></label>
        {order && (mode === "receipt" || mode === "return") && order.lines.map(l => {
          const max = Math.round((mode === "receipt" ? l.ordered - l.received : l.received - l.returned) * 1000) / 1000;
          return max > 0 && <label key={l.productId} className="block text-sm font-bold">كمية {l.name} (حتى {max} {l.unit})<input type="number" min="0" max={max} step="0.001" className={css} value={quantities[l.productId] || ""} onChange={e => setQuantities({ ...quantities, [l.productId]: e.target.value })} /></label>;
        })}
        {mode === "payment" && order && <label className="block text-sm font-bold">المبلغ (المتبقي {money(purchaseTotals(order).remaining)})<input type="number" min="1" step="1" required className={css} value={amount} onChange={e => setAmount(e.target.value)} /></label>}
      </>}
      <label className="block text-sm font-bold">{mode === "create" ? "ملاحظة الطلب" : mode === "invoice" ? "رقم فاتورة المورد" : "مرجع أو بيان المستند"}<input className={css} maxLength={100} required={mode !== "create"} value={reference} disabled={busy} onChange={e => setReference(e.target.value)} /></label>
      {mode === "invoice" && <label className="block text-sm font-bold">تاريخ الاستحقاق (اختياري)<input className={css} type="date" value={dueDate} disabled={busy} onChange={e => setDueDate(e.target.value)} /></label>}
      {snapshot&&<BoundDocument draft settings={settings} snapshot={snapshot} doc={documents(draftOrder)[0]}/>}
      <button type="submit" className={btn} disabled={busy || !supplier || (mode === "create" ? !lines.length : !order)}>{busy ? "جارٍ الحفظ…" : "حفظ العملية"}</button>
      {message && <p role="status" className="rounded-lg bg-slate-50 p-3 text-sm">{message}</p>}
    </form>}
    <section className="space-y-3">
      <h3 className="font-extrabold">{focusOrder ? (mode === "invoice" ? "تفاصيل فاتورة الشراء" : "تفاصيل أمر الشراء") : "سجل العمليات"}</h3>
      {focusOrder && <button type="button" className="min-h-11 rounded-lg border bg-white px-3 text-sm font-bold" onClick={() => setFocusOrder("")}>{mode === "invoice" ? "عرض كل فواتير المورد" : "عرض كل طلبات المورد"}</button>}
      {!visibleOrders.length && <p className="rounded-lg bg-white p-4 text-sm text-slate-600">{focusOrder ? "المستند غير متاح حالياً." : supplier ? "ماكو عمليات مسجّلة لهذا المورد هنا." : "اختر المورد لعرض سجله."}</p>}
      {visibleOrders.slice(currentPage * 20, (currentPage + 1) * 20).map(o => {
        const totals = purchaseTotals(o);
        return <article key={o.id} className="space-y-2 rounded-xl bg-white p-3 shadow-sm">
          <div className="flex flex-wrap justify-between gap-2"><b>طلب {o.id.slice(-8)}{o.invoice ? ` · فاتورة ${o.invoice.reference}` : ""}</b><span className="text-sm">{o.createdAt.slice(0,10)}</span></div>
          <p className="text-sm">قيمة الطلب: {money(totals.ordered)}{o.invoice ? ` · المفوتر بعد المرتجعات: ${money(totals.billed)} · المدفوع: ${money(totals.paid)} · المتبقي: ${money(totals.remaining)}` : ""}</p>
          {o.invoice && <p className="text-sm">تاريخ الاستحقاق: <bdi>{o.invoice.dueDate || "غير محدد"}</bdi></p>}
          <ul className="text-sm">{o.lines.map(l => <li key={l.productId}>{l.name}: مطلوب {l.ordered}، مستلم {l.received}، مرتجع {l.returned} {l.unit}</li>)}</ul>
          {o.note && <p className="text-xs">{o.note}</p>}
          {o.events.length > 0 && <details className="text-sm"><summary className="font-bold">تفاصيل الحركات ({o.events.length})</summary><ul>{o.events.map(ev => <li className="py-1" key={ev.id}>{eventName[ev.type]} · {ev.at.slice(0,10)} · {ev.reference}{ev.amount == null ? "" : ` · ${money(ev.amount)}`}</li>)}</ul></details>}
          {supplier&&documents(o).map(doc=>{
            const saved=mode==="invoice"?o.invoice:mode==="create"?o:o.events.find(e=>supplier.id+e.id===doc.id);
            return saved&&(snapshot||saved.printSnapshot)?<BoundDocument key={doc.id} settings={settings} snapshot={snapshot??saved.printSnapshot} doc={doc}/>:null;
          })}
        </article>;
      })}
      {visibleOrders.length > 20 && <div className="flex gap-3"><button type="button" disabled={!currentPage} onClick={() => setPageIndex(currentPage - 1)}>السابق</button><button type="button" disabled={(currentPage + 1) * 20 >= visibleOrders.length} onClick={() => setPageIndex(currentPage + 1)}>التالي</button></div>}
    </section>
  </div>;
}
