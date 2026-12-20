import BoundDocument from "../studio/BoundDocument";
import {captureKind,type InvoicePrintSnapshot} from "../studio/invoiceDesign";
import {templateDocuments,type SalesPrintRecord} from "../lib/templatePrintData";
import Preview from "../studio/Preview";
import { sale } from "../studio/model";
import { output } from "../studio/paint";
import { captureInvoicePrint, defaultInvoicePrintTemplate, invoicePrintSettings, assertInvoicePrintFits } from "../studio/invoiceDesign";
import { prepareTemplateLines, type ReadyInvoiceTemplate } from "../lib/documentTemplates";
import {approveCredit} from "../lib/clientAccounts";
import type {Draft} from "../lib/pos";
import { repeatableLines, nextCycle, salesBranches } from "../lib/salesBranches";
import React, { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { ClipboardList, FileText, Plus, RotateCcw, ShoppingCart } from "lucide-react";
import { Customer, Invoice, InvoiceItem, Product, SystemSettings } from "../types";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../lib/firebase";
import { availablePriceModes, canCreateCreditSale, priceForSale, type SalePriceMode } from "../lib/operationalModules";
import { getInvoiceLedgerTotals } from "../lib/debtLedgerSources";
import { formatThousands } from "../utils/numberFormatting";
import { exportElementToPDF, printElement } from "../utils/printUtils";

export type SalesOperation = "create-invoice" | "pos" | "quotes" | "orders" | "returns" | "installments";
type SalesRecordKind = "quote" | "order" | "return";
type SalesRecordStatus = "draft" | "sent" | "accepted" | "rejected" | "open" | "confirmed" | "delivered" | "converted" | "invoiced" | "cancelled" | "returned";
interface SalesRecord {
  printSnapshot?:InvoicePrintSnapshot|null;
  id: string;
  kind: SalesRecordKind;
  status: SalesRecordStatus;
  customerId: string;
  customerName: string;
  createdAt: string;
  validUntil?: string;
  invoiceId?: string;
  sourceId?: string;
  amount: number;
  note?: string;
  items: InvoiceItem[];
  salePriceMode?: SalePriceMode;
}
interface Props {
  key?: string;
  mode: SalesOperation;
  openPosReturns?: ()=>void;
  till?: {
    draft?: Draft;
    hold: (draft:Draft)=>void;
    walkIn: boolean;
    allowCredit: boolean;
    allowDiscount: boolean;
    guest: ()=>Customer;
  };
  invoiceTemplate?: ReadyInvoiceTemplate;
  recurring?: { source: Invoice; date: string; finish: (invoice: Invoice) => void };
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  settings: SystemSettings;
  onAddInvoice: (invoice: Omit<Invoice, "id" | "createdAt">) => Invoice;
  onUpdateInvoice: (invoice: Invoice) => Promise<void> | void;
  onUpdateProduct: (product: Product) => Promise<void> | void;
  onOpenInvoice: (customerId: string, invoiceId: string) => void;
}

const titles: Record<SalesOperation, string> = {
  "create-invoice": salesBranches["create-invoice"], pos: "نقطة البيع السريعة", quotes: "عروض الأسعار", orders: "طلبات العملاء",
  returns: salesBranches.returns, installments: "البيع الآجل والأقساط",
};
const money = (n: number, currency: string) => `${formatThousands(Number(n) || 0, { maximumFractionDigits: 6 })} ${currency}`;
const dayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function buildInstallments(balance: number, count: number, frequency: "weekly" | "monthly", key = "draft"): Invoice["installments"] {
  if (!Number.isInteger(count) || count < 2 || count > 36 || balance <= 0) return undefined;
  const chunk = Math.floor(balance / count);
  return Array.from({ length: count }, (_, index) => {
    const due = new Date();
    if (frequency === "weekly") due.setDate(due.getDate() + 7 * (index + 1));
    else due.setMonth(due.getMonth() + index + 1);
    const dueDate = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
    return { id: `installment-${key}-${index + 1}`, dueDate, amount: index === count - 1 ? balance - chunk * index : chunk, paidAmount: 0, status: "due" };
  });
}
const recordKey = (uid?: string) => `master-sales-records-${uid || "guest"}`;
const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function SalesOperationsView({ mode, till, openPosReturns, recurring, invoiceTemplate, customers, products, invoices, settings, onAddInvoice, onUpdateInvoice, onUpdateProduct, onOpenInvoice }: Props) {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const [records, setRecords] = useState<SalesRecord[]>([]);
  const draft=till?.draft;
  const creating = mode === "create-invoice";
  const [customerId, setCustomerId] = useState(draft?.customerId || recurring?.source.customerId || "");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [requestedPriceMode, setPriceMode] = useState<SalePriceMode>(draft?.price || recurring?.source.salePriceMode || "retail");
  const [paidAmount, setPaidAmount] = useState(draft?.paid || "0");
  const [discountAmount, setDiscountAmount] = useState(draft?.discount || "0");
  const [paymentMethod, setPaymentMethod] = useState(draft?.method || (creating || mode === "pos") && settings.salesDefaults?.method || "نقدي");
  const [requestedPaymentMode, setSalePaymentMode] = useState<"cash" | "credit" | "installments">(draft?.mode || "cash");
  const [installmentCount, setInstallmentCount] = useState(draft?.count || "3");
  const [installmentFrequency, setInstallmentFrequency] = useState<"weekly" | "monthly">(draft?.frequency || "monthly");
  const [posSearch, setPosSearch] = useState("");
  const [posCategory, setPosCategory] = useState("الكل");
  const [creditDueDate, setCreditDueDate] = useState(draft?.date || "");
  const [installmentTarget, setInstallmentTarget] = useState<{ invoiceId: string; installmentId: string } | null>(null);
  const [installmentPayment, setInstallmentPayment] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [note, setNote] = useState(draft ? draft.note : (creating || mode === "pos") && settings.salesDefaults?.note || "");
  const [cart, setCart] = useState<InvoiceItem[]>(() => draft ? draft.cart : recurring ? repeatableLines(recurring.source).map(item => ({
    id: "sale-item-" + crypto.randomUUID(), details: item.details, productId: item.productId,
    quantity: item.quantity, unitPrice: item.unitPrice, total: item.total,
    unitCost: products.find(product => product.id === item.productId)?.purchasePrice ?? item.unitCost ?? 0,
  })) : []);
  const [returnInvoiceId, setReturnInvoiceId] = useState("");
  const [returnItemId, setReturnItemId] = useState("");
  const [returnQty, setReturnQty] = useState("1");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const autoTemplate = React.useRef(false);
  const [chosenTemplate,setChosenTemplate]=useState("");
  function applyInvoiceTemplate(t: ReadyInvoiceTemplate) {
    try {
      const lines=prepareTemplateLines(t,products,()=>crypto.randomUUID());
      setCart(lines);setDiscountAmount(String(t.discount));setNote(t.note);setMessage("تم تعبئة البنود. اختر العميل وراجع الأسعار قبل اعتماد الفاتورة.");
    } catch(error) {setMessage(error instanceof Error?error.message:"تعذر تحميل القالب.");}
  }
  useEffect(()=>{
    if(creating && !recurring && invoiceTemplate && !autoTemplate.current){
      autoTemplate.current=true;setChosenTemplate(invoiceTemplate.id);applyInvoiceTemplate(invoiceTemplate);
    }
  },[creating,recurring,invoiceTemplate]);
  const [issuedInvoice, setIssuedInvoice] = useState<Invoice | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(true);
  const defaultTemplate = defaultInvoicePrintTemplate(settings,mode==="pos"?"pos":"sales");
  const draftPrint = useMemo(() => defaultTemplate ? captureInvoicePrint(settings, defaultTemplate) : null, [defaultTemplate, settings]);
  const recordKind=mode==="quotes"?"quotes":mode==="orders"?"orders":mode==="returns"?"salesReturns":null;
  const recordPrint=useMemo(()=>recordKind?captureKind(settings,recordKind):null,[settings,recordKind]);
  function recordDoc(record:SalesPrintRecord){
    return templateDocuments(record.kind==="quote"?"quotes":record.kind==="order"?"orders":"salesReturns",{
      records:[record],customers,products,invoices:[],suppliers:[],receipts:[],entries:[],accounts:[],appointments:[]
    })[0];
  }
  const [previewRecord, setPreviewRecord] = useState<SalesRecord | null>(null);
  const recordDesign=recordPrint??previewRecord?.printSnapshot;
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    if (mode === "pos") return;
    const key = recordKey(uid);
    try { setRecords(JSON.parse(localStorage.getItem(key) || "[]")); } catch { setRecords([]); }
    if (!uid) return;
    return onSnapshot(collection(db, "users", uid, "salesOperations"), { includeMetadataChanges: true }, (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const rows = snapshot.docs.map((item) => item.data() as SalesRecord);
      setRecords(rows);
      localStorage.setItem(key, JSON.stringify(rows));
    }, (error) => console.error("Sales operation sync failed:", error));
  }, [uid]);

  const priceModes = availablePriceModes(settings);
  const priceMode = priceModes.includes(requestedPriceMode) ? requestedPriceMode : priceModes[0];
  const creditEnabled = canCreateCreditSale(settings) && (!till || till.allowCredit);
  const salePaymentMode = creditEnabled ? requestedPaymentMode : "cash";
  const switchPriceMode = (next: SalePriceMode) => {
    if (cart.length || !priceModes.includes(next)) return;
    setPriceMode(next);
    const product = products.find((item) => item.id === productId);
    const price = product ? priceForSale(product, next) : null;
    setUnitPrice(price === null ? "" : String(price));
  };
  const walkIn=!!till?.walkIn && salePaymentMode==="cash" && !customerId;
  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const selectedProduct = products.find((product) => product.id === productId);
  const total = cart.reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const discount = Math.min(total, Math.max(0, Number(discountAmount) || 0));
  const netTotal = total - discount;
  const [tendered, setTendered] = useState("");
  const cashDrawer = !!till && salePaymentMode === "cash" && paymentMethod === "نقدي";
  const holdDraft = () => {
    if (!till || !cart.length) return false;
    till.hold({cart,customerId,discount:discountAmount,note,price:priceMode,method:paymentMethod,mode:salePaymentMode,paid:paidAmount,date:creditDueDate,count:installmentCount,frequency:installmentFrequency});
    return true;
  };
  const latestHold = React.useRef(holdDraft);
  latestHold.current = holdDraft;
  const guardCart = !!till && cart.length > 0;
  useEffect(() => {
    if (!guardCart) return;
    const source = "pos-cart";
    window.dispatchEvent(new CustomEvent("ledger-unsaved-change", {detail: {
      source, dirty: true, label: "سلة نقطة البيع · الحفظ يعلّق الفاتورة دون إصدارها",
      save: () => latestHold.current(), cancel: () => setCart([]),
    }}));
    return () => { window.dispatchEvent(new CustomEvent("ledger-unsaved-change", {detail:{source,dirty:false}})); };
  }, [guardCart]);
  const finalItems = discount > 0 ? [...cart, { id: `discount-${Date.now()}`, details: "خصم على الفاتورة", quantity: 0, unitPrice: -discount, total: -discount, isDiscountRow: true } as InvoiceItem] : cart;
  const selectedReturnInvoice = invoices.find((invoice) => invoice.id === returnInvoiceId);
  const returnItem = selectedReturnInvoice?.items.find((item) => item.id === returnItemId);
  const collectibleInvoices = useMemo(() => invoices.filter((invoice) => getInvoiceLedgerTotals(invoice).remaining > 0), [invoices]);
  const productCategories = useMemo(() => ["الكل", ...new Set(products.map((product) => product.category?.trim()).filter(Boolean) as string[])], [products]);
  const visiblePosProducts = useMemo(() => products.filter((product) => !product.isDeleted && product.quantity > 0 && (posCategory === "الكل" || product.category === posCategory) && (!posSearch.trim() || [product.name, product.category, product.barcode, product.supplierName].some((value) => value?.toLowerCase().includes(posSearch.trim().toLowerCase())))), [products, posCategory, posSearch]);

  function returnValue(selectedReturnInvoice:Invoice,returnItem:InvoiceItem,qty:number){
    const itemQty=Number(returnItem.quantity);
    const returnedGross = qty * ((Number(returnItem.total) || 0) / Math.max(0.000001, itemQty));
    const productSubtotal = selectedReturnInvoice.items.filter((item) => item.productId && !item.isPaymentRow && !item.isSeparator && !item.isRefundRow).reduce((sum, item) => sum + (Number(item.total) || 0), 0);
    const discountTotal = Math.abs(selectedReturnInvoice.items.filter((item) => item.isDiscountRow).reduce((sum, item) => sum + (Number(item.total) || 0), 0));
    const discountReturned = productSubtotal > 0 ? returnedGross * Math.min(1, discountTotal / productSubtotal) : 0;
    const returnedAmount = returnedGross - discountReturned;
    return {returnedAmount,returnedGross,discountReturned};
  }
  function draftRecord(){
    const common={id:"مسودة",createdAt:dayKey(),note,customerName:selectedCustomer?.name||""};
    if(mode!=="returns")return recordDoc({...common,kind:mode==="quotes"?"quote":"order",amount:netTotal,items:finalItems});
    const qty=Number(returnQty);
    if(!returnItem||!selectedReturnInvoice||!(qty>0&&qty<=returnItem.quantity))return;
    const amount=returnValue(selectedReturnInvoice,returnItem,qty).returnedAmount;
    return recordDoc({...common,kind:"return",customerName:selectedReturnInvoice.customerName,amount,
      items:[{...returnItem,quantity:qty,unitPrice:amount/qty,total:amount}]});
  }
  const persist = async (record: SalesRecord) => {
    // Sales documents contain only JSON data. Omit optional undefined values
    // (such as an order's quote expiration date) before sending to Firestore.
    if (uid) {
      await setDoc(doc(db, "users", uid, "salesOperations", record.id), JSON.parse(JSON.stringify({ ...record, userId: uid })));
      return;
    }
    setRecords((current) => {
      const next = [record, ...current.filter((item) => item.id !== record.id)];
      localStorage.setItem(recordKey(uid), JSON.stringify(next));
      return next;
    });
  };
  const addProductLine = (product = selectedProduct, requestedQuantity = Number(quantity), requestedPrice: number | null = unitPrice.trim() ? Number(unitPrice) : selectedProduct ? priceForSale(selectedProduct, priceMode) : null) => {
    const qty = requestedQuantity, price = requestedPrice;
    if (!product || product.isDeleted || !Number.isFinite(qty) || qty <= 0) return;
    if (price === null || !Number.isFinite(price) || price < 0) {
      setMessage(priceMode === "wholesale" ? "لا يوجد سعر جملة لهذا الصنف. سجّل سعره من «أسعار الجملة» أو أدخل سعر الوحدة في العرض أو الطلب." : "أدخل سعراً صالحاً للصنف.");
      return;
    }
    if (qty > product.quantity) { setMessage(`المتوفر من ${product.name}: ${formatThousands(product.quantity)}`); return; }
    const existing = cart.find((item) => item.productId === product.id && item.unitPrice === price);
    const nextQty = qty + (existing?.quantity || 0);
    const totalQuantity = qty + cart.filter((item) => item.productId === product.id).reduce((sum, item) => sum + item.quantity, 0);
    if (totalQuantity > product.quantity) { setMessage("الكمية المطلوبة تتجاوز المخزون المتوفر."); return; }
    const item: InvoiceItem = { id: `sale-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, productId: product.id, details: product.name, quantity: qty, unitPrice: price, total: qty * price, unitCost: product.purchasePrice };
    setCart(existing ? cart.map((line) => line.id === existing.id ? { ...line, quantity: nextQty, total: nextQty * price, unitPrice: price } : line) : [...cart, item]);
    setProductId(""); setUnitPrice(""); setQuantity("1"); setMessage("");
  };
  const makeInvoice = (items: InvoiceItem[], amountPaid: number, customer: Customer, invoiceNote?: string, extra: Partial<Invoice> = {}) => {
    const amount = items.reduce((sum, item) => sum + item.total, 0);
    if(!approveCredit(customer,invoices,settings,amount-amountPaid,setMessage))return;
    const invoice = { invoiceNumber: `INV-${Date.now().toString().slice(-8)}`, date: dayKey(), customerId: customer.id, customerName: customer.name, customerPhone: customer.phone || "", customerAddress: customer.address || "", items, grandTotal: amount, paidAmount: Math.max(0, Math.min(amount, amountPaid)), remainingAmount: Math.max(0, amount - amountPaid), notes: invoiceNote || "", ...extra, printSnapshot: draftPrint };
    assertInvoicePrintFits(invoice);
    return onAddInvoice(invoice);
  };
  const checkout = async (kind: "pos" | "quote" | "order") => {
    if (recurring && nextCycle(recurring.source, invoices) !== recurring.date) {
      setMessage("تغيّر موعد الفاتورة أو صدرت بالفعل. ارجع للجدول."); return;
    }
    if (cashDrawer && tendered && (!Number.isFinite(+tendered) || +tendered < netTotal)) {
      setMessage("المبلغ لا يغطي البيع النقدي. اختر البيع الآجل للدفع الجزئي."); return;
    }
    if (!selectedCustomer && !walkIn) { setMessage("اختر العميل أولاً."); return; }
    if (!cart.length) { setMessage("أضف صنفاً واحداً على الأقل."); return; }
    if (kind === "pos") {
      const requirements = new Map<string, number>();
      cart.forEach((item) => {
        if (item.productId) requirements.set(item.productId, (requirements.get(item.productId) || 0) + item.quantity);
      });
      for (const [id, qty] of requirements) {
        const product = products.find((item) => item.id === id && !item.isDeleted);
        if (!product || !Number.isFinite(product.quantity) || qty > product.quantity) {
          setMessage(`المتوفر حالياً لا يكفي لإصدار الفاتورة: ${product?.name ?? "الصنف لم يعد متاحاً"}.`);
          return;
        }
      }
    }
    setBusy(true); setMessage("");
    try {
      if (kind === "pos") {
        const paid = salePaymentMode === "cash" ? netTotal : Number(paidAmount);
        if (!Number.isFinite(paid) || paid < 0 || paid > netTotal) { setMessage("تحقق من مبلغ المقبوض؛ يجب أن يكون بين صفر والإجمالي بعد الخصم."); return; }
        if (salePaymentMode === "cash" && paid !== netTotal) { setMessage("في البيع النقدي يجب أن يساوي المقبوض الإجمالي بعد الخصم؛ اختر البيع الآجل أو الأقساط للرصيد المتبقي."); return; }
        if (salePaymentMode === "credit" && paid >= netTotal) { setMessage("المقبوض يساوي الإجمالي؛ اختر البيع النقدي."); return; }
        let installments: Invoice["installments"];
        if (salePaymentMode === "installments") {
          const count = Number(installmentCount), balance = netTotal - paid;
          if (!Number.isInteger(count) || count < 2 || count > 36 || balance <= 0) { setMessage("حدد من 2 إلى 36 قسطاً، واجعل هناك مبلغاً متبقياً للتقسيط."); return; }
          installments = buildInstallments(balance, count, installmentFrequency, String(Date.now()));
        }
        const firstDueDate = installments?.[0]?.dueDate;
        if (salePaymentMode === "credit" && !creditDueDate) { setMessage("حدد تاريخ استحقاق البيع الآجل."); return; }
        const invoice = makeInvoice(finalItems, paid, selectedCustomer || till!.guest(), note, { ...(recurring ? {repeatSource: recurring.source.id, repeatDate: recurring.date} : {}), salePriceMode: priceMode, initialPaymentMethod: paymentMethod, installments, dueDate: firstDueDate || (salePaymentMode === "credit" ? creditDueDate : undefined) });
        if(!invoice)return;
        if (creating) setIssuedInvoice(invoice);
        setMessage(`تم تسجيل فاتورة البيع رقم ${invoice.invoiceNumber}.`);
        setCart([]); setPaidAmount("0"); setNote(settings.salesDefaults?.note || ""); setDiscountAmount("0"); recurring?.finish(invoice);
      } else {
        const record: SalesRecord = { printSnapshot:recordPrint,id: `sale-${kind}-${Date.now()}`, kind, status: kind === "quote" ? "draft" : "open", customerId: selectedCustomer.id, customerName: selectedCustomer.name, createdAt: new Date().toISOString(), amount: netTotal, salePriceMode: priceMode, validUntil: kind === "quote" ? validUntil || undefined : undefined, note: note || undefined, items: finalItems };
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
    if (record.items.some((item) => { if (!item.productId) return false; const product = products.find((p) => p.id === item.productId); return !product || product.quantity < item.quantity; })) { setMessage("المخزون الحالي لا يكفي لتحويل هذا العرض أو الطلب إلى فاتورة."); return; }
    try {
      const invoice = makeInvoice(record.items, 0, customer, record.note, { ...(record.salePriceMode ? { salePriceMode: record.salePriceMode } : {}), inventoryDeductedByOrder: record.status === "delivered", sourceSalesOrderId: record.status === "delivered" ? record.id : undefined });
      if(!invoice)return;
      void persist({ ...record, status: "invoiced", invoiceId: invoice.id });
      setMessage(`تحول إلى فاتورة رقم ${invoice.invoiceNumber}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر إصدار الفاتورة."); }
  };
  const updateRecord = (record: SalesRecord, status: SalesRecordStatus) => void persist({ ...record, status });
  const convertAcceptedQuoteToOrder = async (quote: SalesRecord) => {
    const order: SalesRecord = { ...quote, printSnapshot:captureKind(settings,"orders"),id: `sale-order-${Date.now()}`, kind: "order", status: "confirmed", sourceId: quote.id, createdAt: new Date().toISOString() };
    await persist(order);
    await persist({ ...quote, status: "converted" });
    setMessage("تم اعتماد العرض وإنشاء طلب العميل المرتبط به.");
  };
  const deliverOrder = async (record: SalesRecord) => {
    const requirements = new Map<string, number>();
    record.items.forEach((item) => { if (item.productId) requirements.set(item.productId, (requirements.get(item.productId) || 0) + (Number(item.quantity) || 0)); });
    for (const [id, qty] of requirements) {
      const product = products.find((item) => item.id === id);
      if (!product || product.quantity < qty) { setMessage(`المخزون الحالي لا يكفي لتسليم ${product?.name || "الصنف"}.`); return; }
    }
    setBusy(true);
    try {
      for (const [id, qty] of requirements) {
        const product = products.find((item) => item.id === id)!;
        const movement = { id: `order-delivery-${record.id}-${id}`, type: "sale" as const, quantity: -qty, createdAt: new Date().toISOString(), note: `تسليم طلب عميل ${record.id}`, referenceId: record.id, customerName: record.customerName, unitCost: product.purchasePrice };
        await onUpdateProduct({ ...product, quantity: product.quantity - qty, stockMovements: [movement, ...(product.stockMovements || [])].slice(0, 250) });
      }
      await persist({ ...record, status: "delivered" });
      setMessage("تم اعتماد التسليم وتحديث المخزون. الفاتورة المرتبطة ستشير إلى هذا الطلب ولن تخصم المخزون مرة ثانية.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تسجيل التسليم."); }
    finally { setBusy(false); }
  };
  const saveReturn = async () => {
    if (selectedReturnInvoice?.pos) { setMessage("استخدم المرتجعات والاستبدال في نقاط البيع."); return; }
    if (!selectedReturnInvoice || !returnItem || returnItem.isPaymentRow || returnItem.isSeparator) { setMessage("اختر فاتورة وبند بضاعة صالحاً للإرجاع."); return; }
    const qty = Number(returnQty), itemQty = Number(returnItem.quantity) || 0;
    if (!Number.isFinite(qty) || qty <= 0 || qty > itemQty) { setMessage("كمية الإرجاع غير صحيحة."); return; }
    const {returnedAmount,returnedGross,discountReturned} = returnValue(selectedReturnInvoice,returnItem,qty);
    const ledger = getInvoiceLedgerTotals(selectedReturnInvoice);
    if (returnedAmount > ledger.sales + 0.00001 && selectedReturnInvoice.items.some(i => i.creditNoteAt)) {
      setMessage("قيمة المرتجع تتجاوز صافي الفاتورة بعد الإشعارات الدائنة."); return;
    }
    const refundAmount = Math.max(0, returnedAmount - ledger.remaining);
    const refundRow: InvoiceItem | null = refundAmount > 0 ? { id: `refund-${Date.now()}`, details: "رد مبلغ مرتجع", quantity: 1, unitPrice: -refundAmount, total: -refundAmount, isPaymentRow: true, isRefundRow: true, paidDate: dayKey(), paidNote: `رد مبلغ ${paymentMethod}`, paymentMethod } : null;
    const items = selectedReturnInvoice.items.map((item) => {
      if (item.id === returnItem.id) return { ...item, quantity: itemQty - qty, total: Math.max(0, Number(item.total) - returnedGross) };
      if (item.isDiscountRow) return { ...item, total: Number(item.total) + discountReturned, unitPrice: Number(item.total) + discountReturned };
      return item;
    }).filter((item) => item.total !== 0 || item.isPaymentRow || item.isSeparator);
    if (refundRow) items.push(refundRow);
    const newTotal = Math.max(0, selectedReturnInvoice.grandTotal - returnedAmount);
    const newPaid = Math.max(0, ledger.paid - refundAmount);
    const nextInvoice = { ...selectedReturnInvoice, items, grandTotal: newTotal, paidAmount: newPaid, remainingAmount: Math.max(0, newTotal - newPaid) };
    setBusy(true);
    try {
      await onUpdateInvoice(nextInvoice);
      await persist({ printSnapshot:recordPrint,id: `sale-return-${Date.now()}`, kind: "return", status: "returned", customerId: selectedReturnInvoice.customerId, customerName: selectedReturnInvoice.customerName, createdAt: new Date().toISOString(), invoiceId: selectedReturnInvoice.id, amount: returnedAmount, note: `${note || `إرجاع ${qty} من ${returnItem.details}`}${refundAmount > 0 ? ` · رد ${money(refundAmount, settings.currency)} عبر ${paymentMethod}` : " · خُصم من الرصيد المستحق"}`, items: [{ ...returnItem, quantity: qty, unitPrice: returnedAmount / qty, total: returnedAmount }] });
      setMessage(refundAmount > 0 ? `تم تسجيل المرتجع ورد ${money(refundAmount, settings.currency)} وتحديث المخزون.` : "تم تسجيل المرتجع وتخفيض دين العميل وتحديث المخزون."); setNote(""); setReturnQty("1"); setReturnItemId("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تسجيل المرتجع."); }
    finally { setBusy(false); }
  };

  const recordInstallmentPayment = async (invoice: Invoice, installmentId: string) => {
    const amount = Number(installmentPayment);
    const plan = invoice.installments || [];
    const installment = plan.find((item) => item.id === installmentId);
    if (!installment || !Number.isFinite(amount) || amount <= 0 || amount > installment.amount - installment.paidAmount) { setMessage("قيمة التسديد أكبر من المتبقي على هذا القسط أو غير صحيحة."); return; }
    const nextPaid = installment.paidAmount + amount;
    const nextInstallments = plan.map((item) => item.id !== installmentId ? item : { ...item, paidAmount: nextPaid, status: nextPaid >= item.amount ? "paid" as const : "partial" as const });
    const paymentRow: InvoiceItem = { id: `installment-payment-${Date.now()}`, details: `تسديد قسط · ${installment.dueDate}`, quantity: 1, unitPrice: amount, total: amount, isPaymentRow: true, installmentId, paidDate: dayKey(), paidNote: `قسط · ${paymentMethod}`, paymentMethod };
    setBusy(true);
    try {
      const currentRemaining = getInvoiceLedgerTotals(invoice).remaining;
      await onUpdateInvoice({ ...invoice, items: [...invoice.items, paymentRow], installments: nextInstallments, paidAmount: invoice.paidAmount + amount, remainingAmount: Math.max(0, currentRemaining - amount) });
      setInstallmentTarget(null); setInstallmentPayment(""); setMessage("تم تسجيل سند تسديد القسط على الفاتورة.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تسجيل التسديد."); }
    finally { setBusy(false); }
  };

  const quoteRecords = records.filter((record) => record.kind === "quote").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const orderRecords = records.filter((record) => record.kind === "order").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const draftPaid = salePaymentMode === "cash" ? netTotal : Math.min(netTotal, Math.max(0, Number(paidAmount) || 0));
  const draftDocument = (): Invoice => ({
    id: "draft", invoiceNumber: "مسودة", createdAt: "", date: dayKey(),
    customerId, customerName: selectedCustomer?.name ?? (walkIn ? "زبون عابر" : ""),
    customerPhone: selectedCustomer?.phone ?? "", customerAddress: selectedCustomer?.address ?? "",
    items: draftPaid > 0 ? [...finalItems, { id: "draft-payment", details: "دفعة مقدّمة", quantity: 1,
      unitPrice: draftPaid, total: draftPaid, isPaymentRow: true, paymentMethod }] : finalItems,
    grandTotal: netTotal, paidAmount: draftPaid, remainingAmount: netTotal - draftPaid,
    initialPaymentMethod: paymentMethod, dueDate: creditDueDate, notes: note,
    installments: salePaymentMode === "installments" ? buildInstallments(netTotal - draftPaid, Number(installmentCount), installmentFrequency) : undefined,
  });
  async function exportIssued(mode: "print" | "pdf") {
    if (!issuedInvoice?.printSnapshot || exportBusy) return;
    setExportBusy(true);
    const snap = issuedInvoice.printSnapshot;
    try { await output(snap.design, sale(issuedInvoice, customers.find(c => c.id === issuedInvoice.customerId), products), invoicePrintSettings(snap, settings), mode); }
    catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تجهيز المستند."); }
    finally { setExportBusy(false); }
  }
  const statusLabel: Record<SalesRecordStatus, string> = { draft: "مسودة", sent: "مرسل للعميل", accepted: "مقبول", rejected: "مرفوض", open: "جديد", confirmed: "مؤكد", delivered: "تم التسليم", converted: "تحول إلى طلب", invoiced: "مفوتر", cancelled: "ملغى", returned: "مرتجع" };
  const createMode = mode === "quotes" || mode === "orders";
  const kind = mode === "quotes" ? "quote" : "order";
  const createWorkflowDocument = (event: React.FormEvent) => { event.preventDefault(); void checkout(kind); };
  const printSalesDocument = async (pdf: boolean) => {
    if (!previewRecord) return;
    if(recordDesign){
      setExportBusy(true);
      const snap=recordDesign;
      try{await output(snap.design,recordDoc(previewRecord),invoicePrintSettings(snap,settings),pdf?"pdf":"print")}
      catch(e){setMessage(e instanceof Error?e.message:"تعذّر إخراج المستند")}
      finally{setExportBusy(false)}
      return;
    }
    const elementId = "sales-document-preview";
    setExportBusy(true);
    try {
      if (pdf) await exportElementToPDF(elementId, { filename: `${previewRecord.kind === "quote" ? "عرض_سعر" : "طلب_عميل"}_${previewRecord.customerName}` });
      else await printElement(elementId, { title: `${previewRecord.kind === "quote" ? "عرض سعر" : "طلب عميل"} ${previewRecord.id}` });
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تجهيز المستند للطباعة."); }
    finally { setExportBusy(false); }
  };

  const lineEditor = <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]"><label className="text-sm font-bold">الصنف<select className={`${inputClass} mt-1`} value={productId} onChange={(event) => { setProductId(event.target.value); const product = products.find((item) => item.id === event.target.value); const price = product ? priceForSale(product, priceMode) : null; setUnitPrice(price === null ? "" : String(price)); }}><option value="">اختر بضاعة</option>{products.filter((product) => !product.isDeleted && product.quantity > 0).map((product) => <option key={product.id} value={product.id}>{product.name} · متوفر {product.quantity}</option>)}</select></label><label className="text-sm font-bold">الكمية<input className={`${inputClass} mt-1`} type="number" min="0.01" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label><label className="text-sm font-bold">سعر الوحدة<input className={`${inputClass} mt-1`} type="number" min="0" step="any" value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} /></label><button type="button" onClick={() => addProductLine()} className="mt-auto inline-flex items-center justify-center gap-1 rounded-xl border border-blue-200 px-4 py-2.5 font-bold text-blue-700"><Plus className="h-4 w-4" />إضافة بند</button></div>;

  return <div dir="rtl" className="space-y-5">
    <header className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
      <span className="rounded-xl bg-blue-50 p-3 text-blue-700">{mode === "pos" ? <ShoppingCart /> : mode === "returns" ? <RotateCcw /> : mode === "orders" ? <ClipboardList /> : <FileText />}</span>
      <div><h2 className="font-extrabold text-slate-900">{titles[mode]}</h2><p className="mt-1 text-xs text-slate-500">{mode === "pos" ? "أضف الأصناف إلى السلة، حدد طريقة التحصيل، ثم احفظ البيع في فاتورة العميل." : "كل مستند محفوظ مرتبط بالعميل والفاتورة والمخزون عند اعتماده."}</p></div>
    </header>

    {(creating || mode === "pos" || createMode) && priceModes.includes("wholesale") && <div className="rounded-xl border bg-white p-3">
      <label className="flex flex-wrap items-center gap-2 text-sm font-bold">نوع التسعير<select aria-label="نوع التسعير" className="rounded-lg border px-3 py-2" value={priceMode} onChange={(e) => switchPriceMode(e.target.value === "wholesale" ? "wholesale" : "retail")} disabled={cart.length > 0 || priceModes.length === 1}>{priceModes.map((value) => <option key={value} value={value}>{value === "wholesale" ? "جملة" : "مفرد"}</option>)}</select></label>
      {cart.length > 0 && priceModes.length > 1 && <p className="mt-1 text-xs text-slate-600">أفرغ السلة قبل تغيير نوع التسعير، حتى تبقى أسعار البنود الحالية ثابتة.</p>}
    </div>}
    {(creating || mode === "pos") && <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(330px,0.85fr)]">
      {creating && !recurring && !!settings.documentTemplates?.ready?.length && <section className="space-y-3 rounded-2xl bg-white p-4">
        <label className="block font-bold">قالب فاتورة جاهز<select className={inputClass} value={chosenTemplate} onChange={e=>setChosenTemplate(e.target.value)}>
          <option value="">اختر قالباً</option>{settings.documentTemplates.ready.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
        <button type="button" className="rounded-lg border px-3 py-2 font-bold disabled:opacity-50" disabled={!chosenTemplate}
          onClick={()=>{const t=settings.documentTemplates?.ready?.find(t=>t.id===chosenTemplate);
          if(t && (!cart.length||window.confirm("استبدال البنود الحالية ببنود القالب؟")))applyInvoiceTemplate(t);}}>تعبئة البنود من القالب</button>
      </section>}
      {creating ? <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
        <h3 className="font-bold">بنود الفاتورة</h3>
        {lineEditor}
      </section> : <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
        <div className="grid gap-2 sm:grid-cols-[1fr_220px]"><input className={inputClass} value={posSearch} onChange={(event) => setPosSearch(event.target.value)} onKeyDown={e=>{if(e.key==="Enter" && posSearch.trim()){const match=visiblePosProducts.find(p=>p.barcode===posSearch.trim()); if(match){addProductLine(match,1,priceForSale(match,priceMode));setPosSearch("");}}}} placeholder="ابحث باسم البضاعة أو الباركود أو المورد" aria-label="بحث البضاعة" /><select className={inputClass} value={posCategory} onChange={(event) => setPosCategory(event.target.value)} aria-label="تصفية حسب التصنيف">{productCategories.map((category) => <option key={category} value={category}>{category === "الكل" ? "كل التصنيفات" : category}</option>)}</select></div>
        {visiblePosProducts.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{visiblePosProducts.map((product) => <button key={product.id} onClick={() => addProductLine(product, 1, priceForSale(product, priceMode))} className="flex min-h-28 flex-col items-start justify-between rounded-xl border border-slate-200 bg-white p-3 text-right transition hover:border-blue-400 hover:bg-blue-50">{product.imageUrl && <img src={product.imageUrl} alt="" className="mx-auto mb-2 size-20 rounded-lg object-contain"/>}<span className="line-clamp-2 text-sm font-bold text-slate-800">{product.name}</span><span className="mt-2 text-xs text-slate-500">متوفر {formatThousands(product.quantity)} {product.unitName || "قطعة"}</span><span className="mt-1 font-extrabold text-blue-800">{priceForSale(product, priceMode) === null ? "السعر غير مسجّل" : money(priceForSale(product, priceMode)!, settings.currency)}</span></button>)}</div> : <p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">لا توجد بضاعة مطابقة للبحث ومتوفرة بالمخزون.</p>}
      </section>}
      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
        <label className="block text-sm font-bold">العميل<select disabled={!!recurring} className={`${inputClass} mt-1`} value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">{till?.walkIn && salePaymentMode==="cash"?"زبون عابر · نقدي":"اختر العميل لتسجيل البيع"}</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} {customer.phone ? `· ${customer.phone}` : ""}</option>)}</select></label>
        <div className="max-h-[38vh] divide-y overflow-y-auto rounded-xl border border-slate-200">{cart.filter((item) => !item.isDiscountRow).map((item) => { const product = products.find((entry) => entry.id === item.productId); return <div key={item.id} className="p-3"><div className="flex items-start justify-between gap-2"><div className="font-bold">{item.details}<div className="text-xs font-normal text-slate-500">{money(item.unitPrice, settings.currency)} للوحدة</div></div><button onClick={() => setCart(cart.filter((line) => line.id !== item.id))} className="text-xs font-bold text-rose-600">حذف</button></div><div className="mt-2 flex items-center justify-between"><div className="inline-flex items-center rounded-lg border"><button aria-label="زيادة الكمية" onClick={() => product && addProductLine(product, 1, item.unitPrice)} className="px-3 py-1.5 font-bold">+</button><input aria-label={`كمية ${item.details}`} type="number" min="0.01" max={product?.quantity} step="any" value={item.quantity} onChange={(event) => { const nextQuantity = Number(event.target.value); if (Number.isFinite(nextQuantity) && nextQuantity > 0 && nextQuantity + cart.filter((line) => line.id !== item.id && line.productId === item.productId).reduce((sum, line) => sum + line.quantity, 0) <= (product?.quantity || 0)) setCart(cart.map((line) => line.id === item.id ? { ...line, quantity: nextQuantity, total: nextQuantity * line.unitPrice } : line)); }} className="w-16 border-0 bg-transparent text-center text-sm outline-none" /><button aria-label="تقليل الكمية" onClick={() => setCart(cart.map((line) => line.id === item.id ? { ...line, quantity: line.quantity - 1, total: (line.quantity - 1) * line.unitPrice } : line).filter((line) => line.id !== item.id || line.quantity > 0))} className="px-3 py-1.5 font-bold">−</button></div><b>{money(item.total, settings.currency)}</b></div></div>; })}{!cart.length && <p className="p-8 text-center text-sm text-slate-400">السلة فارغة. اختر صنفاً لإضافته.</p>}</div>
        <label className="block text-xs font-bold text-slate-600">خصم على الفاتورة<input className={`${inputClass} mt-1`} type="number" min="0" max={total} disabled={!!till && !till.allowDiscount && !Number(discountAmount)} step="1" value={discountAmount} onChange={(event) => setDiscountAmount(event.target.value)} /></label>
        <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm"><div className="flex justify-between"><span>المجموع</span><span>{money(total, settings.currency)}</span></div><div className="flex justify-between"><span>الخصم</span><span className="text-rose-700">− {money(discount, settings.currency)}</span></div><div className="flex justify-between border-t pt-2 text-base font-extrabold"><span>الصافي</span><span>{money(netTotal, settings.currency)}</span></div></div>
        {creditEnabled && <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold"><button onClick={() => { setSalePaymentMode("cash"); setPaidAmount(String(netTotal)); }} className={`rounded-lg p-2 ${salePaymentMode === "cash" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>نقدي</button><button onClick={() => { setSalePaymentMode("credit"); setPaidAmount("0"); }} className={`rounded-lg p-2 ${salePaymentMode === "credit" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>آجل</button><button onClick={() => { setSalePaymentMode("installments"); setPaidAmount("0"); }} className={`rounded-lg p-2 ${salePaymentMode === "installments" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}>أقساط</button></div>}
        {salePaymentMode !== "cash" && <label className="block text-sm font-bold">دفعة مقدمة<input className={`${inputClass} mt-1`} type="number" min="0" max={netTotal} step="1" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} /></label>}
        {salePaymentMode === "credit" && <label className="block text-sm font-bold">تاريخ الاستحقاق<input className={`${inputClass} mt-1`} type="date" min={dayKey()} value={creditDueDate} onChange={(event) => setCreditDueDate(event.target.value)} /></label>}
        {salePaymentMode === "installments" && <div className="grid grid-cols-2 gap-2"><label className="text-sm font-bold">عدد الأقساط<input className={`${inputClass} mt-1`} type="number" min="2" max="36" value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} /></label><label className="text-sm font-bold">الفاصل<select className={`${inputClass} mt-1`} value={installmentFrequency} onChange={(event) => setInstallmentFrequency(event.target.value as "weekly" | "monthly")}><option value="monthly">شهري</option><option value="weekly">أسبوعي</option></select></label></div>}
        <div className="grid grid-cols-2 gap-2"><label className="text-sm font-bold">طريقة القبض<select className={`${inputClass} mt-1`} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>نقدي</option><option>تحويل بنكي</option><option>بطاقة</option><option>شيك</option><option>أخرى</option></select></label><label className="text-sm font-bold">ملاحظات<input className={`${inputClass} mt-1`} value={note} onChange={(event) => setNote(event.target.value)} /></label></div>
        {cashDrawer && <label className="block text-sm font-bold">النقد المستلم لحساب الباقي
          <input className={inputClass} type="number" inputMode="decimal" min="0" placeholder={String(netTotal)}
            value={tendered} onChange={e=>setTendered(e.target.value)}/>
          {tendered && <span role="status" className="block py-2">{+tendered >= netTotal ?
            "الباقي للزبون "+money(+tendered-netTotal, settings.currency) : "المبلغ غير كافٍ للبيع النقدي"}</span>}
        </label>}
        {till && <button type="button" disabled={busy || !cart.length} className="w-full rounded-xl border border-amber-600 p-3 font-bold text-amber-900 disabled:opacity-50" onClick={()=>{
          try { holdDraft(); } catch { setMessage("تعذّر تعليق الفاتورة. بقيت السلة كما هي."); }
        }}>تعليق الفاتورة</button>}
        <button disabled={busy || !cart.length || (!customerId && !walkIn)} onClick={() => void checkout("pos")} className="w-full rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ الحفظ…" : salePaymentMode === "cash" ? "تحصيل وإصدار الفاتورة" : "تسجيل البيع وإصدار الفاتورة"}</button>
      </section>
    </div>}

    {recordPrint&&mode!=="returns"&&<BoundDocument draft doc={draftRecord()} settings={settings} snapshot={recordPrint}/>}
    {(creating || mode === "pos") && draftPrint && <section className="space-y-3 rounded-2xl bg-white p-4" aria-label="معاينة القالب الافتراضي">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">معاينة القالب الافتراضي: {draftPrint.name}</h3>
        <button type="button" aria-expanded={showPrintPreview} className="rounded-lg border px-3 py-2" onClick={() => setShowPrintPreview(!showPrintPreview)}>{showPrintPreview ? "إخفاء المعاينة" : "إظهار المعاينة"}</button>
      </div>
      {showPrintPreview && <><p className="text-xs text-slate-500">مسودة للمعاينة فقط. يُضاف رقم الفاتورة عند الإصدار.</p>
        <Preview design={draftPrint.design} settings={invoicePrintSettings(draftPrint, settings)} doc={sale(draftDocument(), selectedCustomer, products)}/></>}
    </section>}
    {creating && issuedInvoice?.printSnapshot && <section className="space-y-3 rounded-2xl bg-white p-4" aria-label="الفاتورة الصادرة">
      <h3 className="font-bold">الفاتورة الصادرة: {issuedInvoice.invoiceNumber} · {issuedInvoice.printSnapshot.name}</h3>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded-lg border px-3 py-2" disabled={exportBusy} onClick={() => void exportIssued("print")}>طباعة الفاتورة</button>
        <button type="button" className="rounded-lg border px-3 py-2" disabled={exportBusy} onClick={() => void exportIssued("pdf")}>تنزيل الفاتورة PDF</button>
        <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setIssuedInvoice(null)}>إغلاق الفاتورة الصادرة</button>
      </div>
      <Preview design={issuedInvoice.printSnapshot.design} settings={invoicePrintSettings(issuedInvoice.printSnapshot, settings)}
        doc={sale(issuedInvoice, customers.find(c => c.id === issuedInvoice.customerId), products)}/>
    </section>}
    {createMode && <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
      <form onSubmit={createWorkflowDocument} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3"><label className="text-sm font-bold">العميل<select required className={`${inputClass} mt-1`} value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">اختر العميل</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>{mode === "quotes" && <label className="text-sm font-bold">صلاحية العرض حتى<input className={`${inputClass} mt-1`} type="date" min={dayKey()} value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label>}<label className="text-sm font-bold">ملاحظات/شروط<textarea className={`${inputClass} mt-1`} rows={2} value={note} onChange={(event) => setNote(event.target.value)} /></label></div>
        {lineEditor}
        {cart.length > 0 && <div className="divide-y rounded-xl border">{cart.map((item) => <div key={item.id} className="flex items-center justify-between gap-2 p-3 text-sm"><span>{item.details} · {item.quantity} × {money(item.unitPrice, settings.currency)}</span><span className="flex items-center gap-3 font-bold">{money(item.total, settings.currency)}<button type="button" onClick={() => setCart(cart.filter((line) => line.id !== item.id))} className="text-rose-600">حذف</button></span></div>)}<div className="p-3 text-left font-extrabold">الإجمالي: {money(total, settings.currency)}</div></div>}
        <button disabled={busy || !cart.length} className="w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ الحفظ…" : mode === "quotes" ? "حفظ عرض السعر كمسودة" : "إنشاء طلب العميل"}</button>
      </form>
      {mode === "quotes" ? <div className="space-y-2"><h3 className="font-extrabold">عروض الأسعار</h3>{quoteRecords.map((record) => <article key={record.id} className="space-y-3 rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><b>{record.customerName}</b><div className="mt-1 text-xs text-slate-500">{new Date(record.createdAt).toLocaleDateString("ar-IQ")} · {record.items.length} أصناف · {money(record.amount, settings.currency)}{record.validUntil ? ` · صالح حتى ${record.validUntil}` : ""}</div></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{statusLabel[record.status]}</span></div><div className="flex flex-wrap gap-2"><button onClick={() => setPreviewRecord(record)} className="rounded-lg border px-3 py-2 text-xs font-bold text-slate-700">معاينة وطباعة</button>{record.status === "draft" && <button onClick={() => updateRecord(record, "sent")} className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700">تسجيل إرساله للعميل</button>}{record.status === "sent" && <><button onClick={() => updateRecord(record, "accepted")} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">اعتماد العرض</button><button onClick={() => updateRecord(record, "rejected")} className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">رفض العرض</button></>}{record.status === "accepted" && <button onClick={() => void convertAcceptedQuoteToOrder(record)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">تحويل إلى طلب عميل</button>}</div></article>)}{!quoteRecords.length && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">لا توجد عروض أسعار بعد.</p>}</div> : <div className="space-y-2"><h3 className="font-extrabold">طلبات العملاء</h3>{orderRecords.map((record) => <article key={record.id} className="space-y-3 rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><b>{record.customerName}</b><div className="mt-1 text-xs text-slate-500">{new Date(record.createdAt).toLocaleDateString("ar-IQ")} · {record.items.length} أصناف · {money(record.amount, settings.currency)}{record.sourceId ? " · صادر عن عرض سعر" : ""}</div></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{statusLabel[record.status]}</span></div><div className="flex flex-wrap gap-2"><button onClick={() => setPreviewRecord(record)} className="rounded-lg border px-3 py-2 text-xs font-bold text-slate-700">معاينة وطباعة</button>{record.status === "open" && <button onClick={() => updateRecord(record, "confirmed")} className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700">تأكيد الطلب</button>}{record.status === "confirmed" && <button disabled={busy} onClick={() => void deliverOrder(record)} className="rounded-lg bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700 disabled:opacity-50">تسجيل التسليم وتحديث المخزون</button>}{["confirmed", "delivered"].includes(record.status) && <button onClick={() => convertToInvoice(record)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">إصدار فاتورة</button>}{["open", "confirmed"].includes(record.status) && <button onClick={() => updateRecord(record, "cancelled")} className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">إلغاء الطلب</button>}</div></article>)}{!orderRecords.length && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">لا توجد طلبات عملاء بعد.</p>}</div>}
    </section>}

    {mode === "returns" && openPosReturns && <button type="button" className="rounded-xl border bg-white p-3 font-bold text-blue-800" onClick={openPosReturns}>مرتجعات واستبدال فواتير نقاط البيع</button>}
    {mode === "returns" && <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><div><h3 className="font-extrabold">إنشاء مرتجع مرتبط بفاتورة</h3><p className="mt-1 text-xs text-slate-500">تُحدّث الكمية والمبلغ وتبقى الفاتورة الأصلية مرجعاً للعملية.</p></div><label className="block text-sm font-bold">فاتورة البيع<select className={`${inputClass} mt-1`} value={returnInvoiceId} onChange={(event) => { setReturnInvoiceId(event.target.value); setReturnItemId(""); }}><option value="">اختر الفاتورة</option>{invoices.filter(invoice=>!invoice.pos).map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNumber} · {invoice.customerName}</option>)}</select></label><div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]"><label className="text-sm font-bold">الصنف<select className={`${inputClass} mt-1`} value={returnItemId} onChange={(event) => setReturnItemId(event.target.value)}><option value="">اختر الصنف</option>{selectedReturnInvoice?.items.filter((item) => item.productId && !item.isPaymentRow && !item.isSeparator && !item.isRefundRow).map((item) => <option key={item.id} value={item.id}>{item.details} · المباع {item.quantity}</option>)}</select></label><label className="text-sm font-bold">كمية الإرجاع<input className={`${inputClass} mt-1`} type="number" min="0.01" step="any" value={returnQty} onChange={(event) => setReturnQty(event.target.value)} /></label><label className="text-sm font-bold">طريقة رد المبلغ<select className={`${inputClass} mt-1`} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>نقدي</option><option>تحويل بنكي</option><option>بطاقة</option><option>شيك</option></select></label></div><label className="block text-sm font-bold">سبب المرتجع/ملاحظات<input className={`${inputClass} mt-1`} value={note} onChange={(event) => setNote(event.target.value)} /></label><button disabled={busy || !returnItemId} onClick={() => void saveReturn()} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ تسجيل المرتجع…" : "اعتماد المرتجع"}</button><div className="space-y-2">{recordPrint&&<BoundDocument draft doc={draftRecord()} settings={settings} snapshot={recordPrint}/>}<h3 className="font-bold">سجل المرتجعات</h3>{records.filter((record) => record.kind === "return").map((record) => <article key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm"><span>{record.customerName} · {record.note}<div className="text-xs text-slate-500">مرجع الفاتورة: {invoices.find((invoice) => invoice.id === record.invoiceId)?.invoiceNumber || record.invoiceId}</div></span>{(recordPrint||record.printSnapshot)&&<BoundDocument settings={settings} snapshot={recordPrint??record.printSnapshot} doc={recordDoc(record)}/>}<b>{money(record.amount, settings.currency)}</b></article>)}</div></section>}

    {mode === "installments" && <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><div><h3 className="font-extrabold">جدول الأقساط والمبالغ المستحقة</h3><p className="mt-1 text-xs text-slate-500">كل قسط له تاريخ وقيمة وحالة تسديد، ويمكن تسجيل دفعة جزئية عليه.</p></div>{collectibleInvoices.map((invoice) => { const plan = invoice.installments || []; const balance = getInvoiceLedgerTotals(invoice).remaining; return <article key={invoice.id} className="rounded-xl border p-3"><button onClick={() => onOpenInvoice(invoice.customerId, invoice.id)} className="flex w-full flex-wrap items-center justify-between gap-2 text-right"><span><b>{invoice.customerName}</b><span className="mr-2 text-xs text-slate-500">فاتورة {invoice.invoiceNumber}</span></span><b className="text-rose-700">المتبقي {money(balance, settings.currency)}</b></button>{plan.length ? <div className="mt-3 divide-y rounded-lg border">{plan.map((installment) => { const remaining = installment.amount - installment.paidAmount; return <div key={installment.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span>قسط {installment.dueDate} · {money(installment.amount, settings.currency)} · مسدد {money(installment.paidAmount, settings.currency)}</span>{remaining > 0 && <button onClick={() => { setInstallmentTarget({ invoiceId: invoice.id, installmentId: installment.id }); setInstallmentPayment(String(remaining)); }} className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700">تسجيل تسديد</button>}{remaining <= 0 && <span className="text-xs font-bold text-emerald-700">مسدد</span>}</div>; })}</div> : <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">هذه فاتورة آجلة بتاريخ استحقاق {invoice.dueDate || "غير محدد"}، ولم يُنشأ لها جدول أقساط.</p>}</article>; })}{!collectibleInvoices.length && <p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">لا توجد ذمم آجلة أو أقساط مفتوحة.</p>}
      {installmentTarget && <form onSubmit={(event) => { event.preventDefault(); const invoice = invoices.find((item) => item.id === installmentTarget.invoiceId); if (invoice) void recordInstallmentPayment(invoice, installmentTarget.installmentId); }} className="grid gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:grid-cols-[1fr_1fr_auto]"><label className="text-sm font-bold">مبلغ التسديد<input required className={`${inputClass} mt-1`} type="number" min="1" step="1" value={installmentPayment} onChange={(event) => setInstallmentPayment(event.target.value)} /></label><label className="text-sm font-bold">طريقة القبض<select className={`${inputClass} mt-1`} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>نقدي</option><option>تحويل بنكي</option><option>بطاقة</option><option>شيك</option></select></label><button disabled={busy} className="mt-auto rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white">تأكيد سند التسديد</button></form>}
    </section>}

    {previewRecord && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3" onClick={() => setPreviewRecord(null)}><div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6" onClick={(event) => event.stopPropagation()}><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-extrabold">{previewRecord.kind === "quote" ? "معاينة عرض السعر" : "معاينة طلب العميل"}</h3><div className="flex gap-2"><button disabled={exportBusy} onClick={() => void printSalesDocument(false)} className="rounded-lg border px-3 py-2 text-sm font-bold">طباعة</button><button disabled={exportBusy} onClick={() => void printSalesDocument(true)} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white">تنزيل PDF</button><button onClick={() => setPreviewRecord(null)} className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold">إغلاق</button></div></div>{recordDesign?<Preview design={recordDesign.design} settings={invoicePrintSettings(recordDesign,settings)} doc={recordDoc(previewRecord)}/>:<div id="sales-document-preview" className="space-y-4 bg-white p-3 text-slate-900"><div className="border-b pb-3 text-center"><h1 className="text-xl font-extrabold">{settings.companyName || "المؤسسة"}</h1><h2 className="mt-2 text-lg font-bold">{previewRecord.kind === "quote" ? "عرض سعر" : "طلب عميل"}</h2><p className="mt-1 text-sm">رقم المستند: {previewRecord.id} · التاريخ: {new Date(previewRecord.createdAt).toLocaleDateString("ar-IQ")}</p></div><div className="grid grid-cols-2 gap-2 text-sm"><p><b>العميل:</b> {previewRecord.customerName}</p>{previewRecord.validUntil && <p><b>صالح حتى:</b> {previewRecord.validUntil}</p>}</div><table className="w-full border-collapse text-sm"><thead><tr className="bg-slate-100"><th className="border p-2 text-right">الصنف</th><th className="border p-2">الكمية</th><th className="border p-2">سعر الوحدة</th><th className="border p-2">الإجمالي</th></tr></thead><tbody>{previewRecord.items.filter((item) => !item.isDiscountRow).map((item) => <tr key={item.id}><td className="border p-2">{item.details}</td><td className="border p-2 text-center">{item.quantity}</td><td className="border p-2 text-center">{money(item.unitPrice, settings.currency)}</td><td className="border p-2 text-center">{money(item.total, settings.currency)}</td></tr>)}</tbody><tfoot><tr className="font-extrabold"><td colSpan={3} className="border p-2 text-left">الإجمالي</td><td className="border p-2 text-center">{money(previewRecord.amount, settings.currency)}</td></tr></tfoot></table>{previewRecord.note && <p className="whitespace-pre-wrap rounded-lg border p-3 text-sm"><b>ملاحظات وشروط:</b> {previewRecord.note}</p>}</div>}</div></div>}
    {message && <p role="status" className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm font-semibold text-blue-800">{message}</p>}
  </div>;
}
