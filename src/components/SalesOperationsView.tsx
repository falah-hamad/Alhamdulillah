import React, { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { ClipboardList, FileText, Plus, RotateCcw, ShoppingCart } from "lucide-react";
import { Customer, Invoice, InvoiceItem, Product, SystemSettings } from "../types";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../lib/firebase";
import { getInvoiceLedgerTotals } from "../lib/debtLedgerSources";
import { formatThousands } from "../utils/numberFormatting";

export type SalesOperation = "pos" | "quotes" | "orders" | "returns" | "installments";
type SalesRecordKind = "quote" | "order" | "return";
interface SalesRecord {
  id: string;
  kind: SalesRecordKind;
  status: "open" | "converted" | "returned";
  customerId: string;
  customerName: string;
  createdAt: string;
  validUntil?: string;
  invoiceId?: string;
  amount: number;
  note?: string;
  items: InvoiceItem[];
}
interface Props {
  mode: SalesOperation;
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  settings: SystemSettings;
  onAddInvoice: (invoice: Omit<Invoice, "id" | "createdAt">) => Invoice;
  onUpdateInvoice: (invoice: Invoice) => Promise<void> | void;
  onOpenInvoice: (customerId: string, invoiceId: string) => void;
}

const titles: Record<SalesOperation, string> = {
  pos: "نقطة البيع السريعة", quotes: "عروض الأسعار", orders: "طلبات العملاء",
  returns: "مرتجعات المبيعات", installments: "البيع الآجل والأقساط",
};
const money = (n: number, currency: string) => `${formatThousands(Math.round(Number(n) || 0))} ${currency}`;
const dayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const recordKey = (uid?: string) => `master-sales-records-${uid || "guest"}`;
const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function SalesOperationsView({ mode, customers, products, invoices, settings, onAddInvoice, onUpdateInvoice, onOpenInvoice }: Props) {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const [records, setRecords] = useState<SalesRecord[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [paidAmount, setPaidAmount] = useState("0");
  const [validUntil, setValidUntil] = useState("");
  const [note, setNote] = useState("");
  const [cart, setCart] = useState<InvoiceItem[]>([]);
  const [returnInvoiceId, setReturnInvoiceId] = useState("");
  const [returnItemId, setReturnItemId] = useState("");
  const [returnQty, setReturnQty] = useState("1");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const key = recordKey(uid);
    try { setRecords(JSON.parse(localStorage.getItem(key) || "[]")); } catch { setRecords([]); }
    if (!uid) return;
    return onSnapshot(collection(db, "users", uid, "salesOperations"), (snapshot) => {
      const rows = snapshot.docs.map((item) => item.data() as SalesRecord);
      setRecords(rows);
      localStorage.setItem(key, JSON.stringify(rows));
    }, (error) => console.error("Sales operation sync failed:", error));
  }, [uid]);

  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const selectedProduct = products.find((product) => product.id === productId);
  const total = cart.reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const selectedReturnInvoice = invoices.find((invoice) => invoice.id === returnInvoiceId);
  const returnItem = selectedReturnInvoice?.items.find((item) => item.id === returnItemId);
  const collectibleInvoices = useMemo(() => invoices.filter((invoice) => getInvoiceLedgerTotals(invoice).remaining > 0), [invoices]);

  const persist = async (record: SalesRecord) => {
    const next = [record, ...records.filter((item) => item.id !== record.id)];
    setRecords(next);
    localStorage.setItem(recordKey(uid), JSON.stringify(next));
    if (uid) await setDoc(doc(db, "users", uid, "salesOperations", record.id), { ...record, userId: uid });
  };
  const addProductLine = () => {
    const qty = Number(quantity), price = Number(unitPrice || selectedProduct?.salePrice);
    if (!selectedProduct || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) return;
    if (qty > selectedProduct.quantity) { setMessage(`المتوفر من ${selectedProduct.name}: ${formatThousands(selectedProduct.quantity)}`); return; }
    const existing = cart.find((item) => item.productId === selectedProduct.id);
    const nextQty = qty + (existing?.quantity || 0);
    if (nextQty > selectedProduct.quantity) { setMessage("الكمية المطلوبة تتجاوز المخزون المتوفر."); return; }
    const item: InvoiceItem = { id: `sale-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, productId: selectedProduct.id, details: selectedProduct.name, quantity: qty, unitPrice: price, total: qty * price, unitCost: selectedProduct.purchasePrice };
    setCart(existing ? cart.map((line) => line.productId === item.productId ? { ...line, quantity: nextQty, total: nextQty * price, unitPrice: price } : line) : [...cart, item]);
    setProductId(""); setUnitPrice(""); setQuantity("1"); setMessage("");
  };
  const makeInvoice = (items: InvoiceItem[], amountPaid: number, customer: Customer, invoiceNote?: string) => {
    const amount = items.reduce((sum, item) => sum + item.total, 0);
    return onAddInvoice({ invoiceNumber: `INV-${Date.now().toString().slice(-8)}`, date: dayKey(), customerId: customer.id, customerName: customer.name, customerPhone: customer.phone || "", customerAddress: customer.address || "", items, grandTotal: amount, paidAmount: Math.max(0, Math.min(amount, amountPaid)), remainingAmount: Math.max(0, amount - amountPaid), notes: invoiceNote || "" });
  };
  const checkout = async (kind: "pos" | "quote" | "order") => {
    if (!selectedCustomer) { setMessage("اختر العميل أولاً."); return; }
    if (!cart.length) { setMessage("أضف صنفاً واحداً على الأقل."); return; }
    setBusy(true); setMessage("");
    try {
      if (kind === "pos") {
        const paid = Number(paidAmount);
        if (!Number.isFinite(paid) || paid < 0 || paid > total) { setMessage("تحقق من مبلغ المقبوض؛ يجب أن يكون بين صفر والإجمالي."); return; }
        const invoice = makeInvoice(cart, paid, selectedCustomer, note);
        setMessage(`تم تسجيل فاتورة البيع رقم ${invoice.invoiceNumber}.`);
        setCart([]); setPaidAmount("0"); setNote("");
      } else {
        const record: SalesRecord = { id: `sale-${kind}-${Date.now()}`, kind, status: "open", customerId: selectedCustomer.id, customerName: selectedCustomer.name, createdAt: new Date().toISOString(), amount: total, validUntil: kind === "quote" ? validUntil || undefined : undefined, note: note || undefined, items: cart };
        await persist(record);
        setMessage(kind === "quote" ? "تم حفظ عرض السعر." : "تم حفظ طلب العميل.");
        setCart([]); setNote(""); setValidUntil("");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حفظ العملية."); }
    finally { setBusy(false); }
  };
  const convertToInvoice = (record: SalesRecord) => {
    const customer = customers.find((item) => item.id === record.customerId);
    if (!customer) { setMessage("العميل المرتبط غير موجود."); return; }
    if (record.items.some((item) => { const product = products.find((p) => p.id === item.productId); return !product || product.quantity < item.quantity; })) { setMessage("المخزون الحالي لا يكفي لتحويل هذا العرض أو الطلب إلى فاتورة."); return; }
    const invoice = makeInvoice(record.items, 0, customer, record.note);
    void persist({ ...record, status: "converted", invoiceId: invoice.id });
    setMessage(`تحول إلى فاتورة رقم ${invoice.invoiceNumber}.`);
  };
  const saveReturn = async () => {
    if (!selectedReturnInvoice || !returnItem || returnItem.isPaymentRow || returnItem.isSeparator) { setMessage("اختر فاتورة وبند بضاعة صالحاً للإرجاع."); return; }
    const qty = Number(returnQty), itemQty = Number(returnItem.quantity) || 0;
    if (!Number.isFinite(qty) || qty <= 0 || qty > itemQty) { setMessage("كمية الإرجاع غير صحيحة."); return; }
    const returnedAmount = qty * ((Number(returnItem.total) || 0) / Math.max(1, itemQty));
    const ledger = getInvoiceLedgerTotals(selectedReturnInvoice);
    if (returnedAmount > ledger.remaining) { setMessage("لا يمكن إرجاع مبلغ أكبر من المتبقي على الفاتورة. معالجة ردّ مبالغ الفواتير المسددة تحتاج سند ردّ مستقل."); return; }
    const items = selectedReturnInvoice.items.map((item) => item.id !== returnItem.id ? item : { ...item, quantity: itemQty - qty, total: Math.max(0, Number(item.total) - returnedAmount) }).filter((item) => item.total > 0 || item.isPaymentRow || item.isSeparator);
    const nextInvoice = { ...selectedReturnInvoice, items, grandTotal: Math.max(0, selectedReturnInvoice.grandTotal - returnedAmount), remainingAmount: Math.max(0, ledger.remaining - returnedAmount) };
    setBusy(true);
    try {
      await onUpdateInvoice(nextInvoice);
      await persist({ id: `sale-return-${Date.now()}`, kind: "return", status: "returned", customerId: selectedReturnInvoice.customerId, customerName: selectedReturnInvoice.customerName, createdAt: new Date().toISOString(), invoiceId: selectedReturnInvoice.id, amount: returnedAmount, note: note || `إرجاع ${qty} من ${returnItem.details}`, items: [{ ...returnItem, quantity: qty, total: returnedAmount }] });
      setMessage("تم تسجيل المرتجع وتحديث الفاتورة ورصيد المخزون."); setNote(""); setReturnQty("1"); setReturnItemId("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تسجيل المرتجع."); }
    finally { setBusy(false); }
  };

  const createMode = mode === "pos" || mode === "quotes" || mode === "orders";
  const kind = mode === "quotes" ? "quote" : "order";
  const savedRecords = records.filter((record) => mode === "quotes" ? record.kind === "quote" : record.kind === "order");
  return <div dir="rtl" className="space-y-5">
    <header className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><span className="rounded-xl bg-blue-50 p-3 text-blue-700">{mode === "pos" ? <ShoppingCart /> : mode === "returns" ? <RotateCcw /> : mode === "orders" ? <ClipboardList /> : <FileText />}</span><div><h2 className="font-extrabold text-slate-900">{titles[mode]}</h2><p className="mt-1 text-xs text-slate-500">تُربط المبيعات بالفواتير والعملاء والمخزون المسجل في التطبيق.</p></div></header>
    {mode === "installments" && <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-100"><div className="border-b p-4 font-bold">الفواتير ذات الرصيد المتبقي</div>{collectibleInvoices.length ? collectibleInvoices.map((invoice) => { const balance = getInvoiceLedgerTotals(invoice).remaining; return <button key={invoice.id} onClick={() => onOpenInvoice(invoice.customerId, invoice.id)} className="flex w-full flex-wrap items-center justify-between gap-2 border-b p-4 text-right hover:bg-slate-50"><span><b>{invoice.customerName}</b><span className="mr-2 text-xs text-slate-500">فاتورة {invoice.invoiceNumber} · استحقاق {invoice.dueDate || "غير محدد"}</span></span><b className="text-rose-700">{money(balance, settings.currency)}</b></button>; }) : <p className="p-8 text-center text-sm text-slate-500">لا توجد فواتير مستحقة حالياً.</p>}</section>}
    {mode === "returns" && <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><label className="block text-sm font-bold">فاتورة البيع<select className={`${inputClass} mt-1`} value={returnInvoiceId} onChange={(event) => { setReturnInvoiceId(event.target.value); setReturnItemId(""); }}><option value="">اختر الفاتورة</option>{invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNumber} · {invoice.customerName}</option>)}</select></label><div className="grid gap-3 sm:grid-cols-3"><label className="text-sm font-bold">البند<select className={`${inputClass} mt-1`} value={returnItemId} onChange={(event) => setReturnItemId(event.target.value)}><option value="">اختر البضاعة</option>{selectedReturnInvoice?.items.filter((item) => item.productId && !item.isPaymentRow && !item.isSeparator).map((item) => <option key={item.id} value={item.id}>{item.details} · المتبقي بالفاتورة {item.quantity}</option>)}</select></label><label className="text-sm font-bold">كمية الإرجاع<input className={`${inputClass} mt-1`} type="number" min="1" step="1" value={returnQty} onChange={(event) => setReturnQty(event.target.value)} /></label><div className="flex items-end"><button disabled={busy} onClick={() => void saveReturn()} className="w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50">تسجيل المرتجع</button></div></div><p className="text-xs leading-5 text-amber-800">يرتبط المرتجع بفاتورة موجودة. الإرجاع متاح ضمن الرصيد غير المسدد؛ رد المبالغ المسددة يحتاج سند ردّ مستقل.</p>{records.filter((record) => record.kind === "return").map((record) => <div key={record.id} className="rounded-xl border p-3 text-sm">{record.customerName} · {record.note} · {money(record.amount, settings.currency)}</div>)}</section>}
    {createMode && <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold">العميل<select className={`${inputClass} mt-1`} value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">اختر العميل</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>{mode === "quotes" && <label className="text-sm font-bold">صالح لغاية<input className={`${inputClass} mt-1`} type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label>}</div><div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]"><label className="text-sm font-bold">البضاعة<select className={`${inputClass} mt-1`} value={productId} onChange={(event) => { setProductId(event.target.value); const p = products.find((x) => x.id === event.target.value); setUnitPrice(p ? String(p.salePrice) : ""); }}><option value="">اختر بضاعة</option>{products.filter((product) => product.quantity > 0).map((product) => <option key={product.id} value={product.id}>{product.name} · متوفر {product.quantity}</option>)}</select></label><label className="text-sm font-bold">الكمية<input className={`${inputClass} mt-1`} type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label><label className="text-sm font-bold">سعر الوحدة<input className={`${inputClass} mt-1`} type="number" min="0" step="1" value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} /></label><button onClick={addProductLine} className="mt-auto inline-flex items-center justify-center gap-1 rounded-xl border border-blue-200 px-4 py-2.5 font-bold text-blue-700"><Plus className="h-4 w-4" />إضافة</button></div>
      {cart.length > 0 && <div className="divide-y rounded-xl border">{cart.map((item) => <div key={item.id} className="flex items-center justify-between gap-2 p-3 text-sm"><span>{item.details} · {item.quantity} × {money(item.unitPrice, settings.currency)}</span><span className="flex items-center gap-3 font-bold">{money(item.total, settings.currency)}<button onClick={() => setCart(cart.filter((line) => line.id !== item.id))} className="text-rose-600">حذف</button></span></div>)}<div className="p-3 text-left font-extrabold">الإجمالي: {money(total, settings.currency)}</div></div>}
      {mode === "pos" && <label className="block text-sm font-bold">المبلغ المقبوض<input className={`${inputClass} mt-1`} type="number" min="0" step="1" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} /></label>}
      {mode !== "pos" && <label className="block text-sm font-bold">ملاحظات<textarea className={`${inputClass} mt-1`} rows={2} value={note} onChange={(event) => setNote(event.target.value)} /></label>}
      <button disabled={busy || !cart.length} onClick={() => void checkout(mode === "pos" ? "pos" : kind)} className="w-full rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ الحفظ…" : mode === "pos" ? "إتمام البيع وتسجيل الفاتورة" : mode === "quotes" ? "حفظ عرض السعر" : "حفظ طلب العميل"}</button>
      {mode !== "pos" && <div className="space-y-2">{savedRecords.map((record) => <article key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"><div><b>{record.customerName}</b><div className="mt-1 text-xs text-slate-500">{new Date(record.createdAt).toLocaleDateString("ar-IQ")} · {record.status === "converted" ? "تحول إلى فاتورة" : `${record.items.length} أصناف · ${money(record.amount, settings.currency)}`}{record.validUntil ? ` · صالح لغاية ${record.validUntil}` : ""}</div></div>{record.status === "open" && <button onClick={() => convertToInvoice(record)} className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700">تحويل إلى فاتورة</button>}</article>)}</div>}</section>}
    {message && <p role="status" className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm font-semibold text-blue-800">{message}</p>}
  </div>;
}
