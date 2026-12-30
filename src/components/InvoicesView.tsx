import {currentSheet} from "../lib/invoiceViews";
import {invoiceInstallmentRemaining} from "../lib/returnInstallments";
import {invoicePaper} from "../lib/invoicePaper";
import { isInvoiceKind, resolveInvoiceView, invoicePrintSettings } from "../studio/invoiceDesign";
import Preview from "../studio/Preview";
import {output} from "../studio/paint";
import {unifiedInvoices} from "../lib/unifiedInvoices";
import {sheetTotals} from "../lib/sheetReferences";
import {sale,sheetDoc} from "../studio/model";
import "./invoiceHub.css";
import React, { useState } from "react";
import {
  FileText, ChevronDown, ChevronLeft, ChevronRight, ExternalLink,
  Search,
  Printer,
  Trash2,
  Plus, Wallet, ReceiptText, ArrowDownWideNarrow, SlidersHorizontal, MoreHorizontal,
  X,
  Clock,
  Download,
  Loader2,
  Building,
  Phone,
  BookOpen,
  Copy,
  Check,
  RotateCcw
} from "lucide-react";
import { Invoice, SystemSettings } from "../types";
import { getInvoiceLedgerTotals } from "../lib/debtLedgerSources";
import { isInvoiceOverdue, getInvoiceOverdueDays } from "../utils/overdueUtils";
import { printElement, exportElementToPDF } from "../utils/printUtils";
import {
  calculateCumulativeSeparators,
  formatInvoiceAccountingText,
  getArabicDayName,
  getCurrentDateFormatted,
  getCurrentTimeFormatted,
} from "../utils/separatorUtils";
import { formatThousands } from "../utils/numberFormatting";


import type {Customer as PrintCustomer,Product as PrintProduct} from "../types";
function InvoiceContent({children}:{children:()=>React.ReactElement}){return children()}

type GuardProps = {children:React.ReactNode;onFailure:()=>void};
class InvoiceGuard extends React.Component<GuardProps,{failed:boolean}> {
  declare readonly props: GuardProps;
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.onFailure()}
  render(){return this.state.failed?null:this.props.children}
}

interface InvoicesViewProps {
  customers?:PrintCustomer[];products?:PrintProduct[];
  onCreate: () => void;
  invoices: Invoice[];
  settings: SystemSettings;
  deleteInvoice: (id: string) => void | Promise<void>;
  onSelectInvoiceForLedger: (customerId: string, invoiceId: string) => void;
}

export default function InvoicesView({
  invoices, onCreate, customers, products,
  settings,
  deleteInvoice,
  onSelectInvoiceForLedger,
}: InvoicesViewProps) {
  // Advanced Search & Filter States
  const [customerQuery, setCustomerQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<"all" | "paid" | "remaining" | "overdue">("all");
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null);
  const [designId,chooseDesign]=useState("");

  const [failed,setFailed]=useState(false);
  const openPreview = (id: string) => { setFailed(false); chooseDesign(""); setPreviewInvoiceId(id); };
  const [isPrinting, setIsPrinting] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [copiedInvoiceId, setCopiedInvoiceId] = useState<string | null>(null);

  const handleCopyInvoiceAccountingText = (inv: Invoice) => {
    const text = formatInvoiceAccountingText(inv, {
      includeHeader: true,
      currency: settings.currency,
    });
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
      setCopiedInvoiceId(inv.id);
      setTimeout(() => setCopiedInvoiceId(null), 2500);
    }
  };

  const [deletionError,setDeletionError]=useState("");
  const handleDelete = async (id: string, num: string) => {
    if (confirm(`هل أنت متأكد من حذف الفاتورة رقم "${num}"؟ سيعاد إرجاع كميات البضائع لمستودعك ويُلغى متبقي الدين.`)) {
      setDeletionError("");
      try{await deleteInvoice(id);if (previewInvoiceId === id) setPreviewInvoiceId(null)}catch(e){setDeletionError(e instanceof Error?e.message:"تعذر حذف الفاتورة.");}
    }
  };

  const handleResetFilters = () => {
    setCustomerQuery("");
    setDateFilter("");
    setPaymentStatus("all");
    setPage(1);setHideEmpty(false);
  };

  const [order,setOrder] = useState("new");
  const [showTools,setShowTools] = useState(false);
  const [hideEmpty,setHideEmpty] = useState(false);
  const [page,setPage] = useState(1);
  const [expanded,setExpanded]=useState<string|null>(null);
  React.useEffect(()=>setExpanded(null),[page,customerQuery,dateFilter,paymentStatus,hideEmpty,order]);
  async function printRow(inv:Invoice){
    if(isPrinting)return;
    const {snapshot}=resolveInvoiceView(inv,settings);
    if(!snapshot?.design){openPreview(inv.id);return}
    setIsPrinting(true);
    try{
      await output(snapshot.design,invoiceDocument(inv),invoicePrintSettings(snapshot,settings),"print")
    }catch{
      openPreview(inv.id);
      alert("تعذرت الطباعة المباشرة. راجع المعاينة أو اختر حفظ PDF.")
    }finally{setIsPrinting(false)}
  }
  const [actionInvoice,setActionInvoice] = useState<Invoice|null>(null);
  const actionsRef = React.useRef<HTMLDialogElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const isFilteringActive = Boolean(customerQuery.trim() || dateFilter || hideEmpty || paymentStatus !== "all");
  const tabs = [["all","الكل"],["remaining","عليها رصيد"],["overdue","متأخرة"],["paid","مسدّدة"]] as const;
  const query = customerQuery.trim().toLowerCase();
  const catalog=React.useMemo(()=>unifiedInvoices(customers||[],invoices),[customers,invoices]);
  function invoiceDocument(inv:Invoice){
    const saved=catalog.entries.get(inv.id);
    if(!saved){const customer=customers?.find(c=>c.id===inv.customerId);return customer&&!inv.pos?sheetDoc(customer,currentSheet(invoicePaper(inv))):sale(inv,customer,products)}
    return sheetDoc(saved.customer,currentSheet(saved.sheet));
  }
  const safeInvoices = React.useMemo(()=>catalog.all.map(inv=>({
    ...inv, items:Array.isArray(inv.items)?inv.items.filter(Boolean):[],
    installments:Array.isArray(inv.installments)?inv.installments.filter(Boolean):undefined
  })),[catalog]);
  const records = React.useMemo(()=>safeInvoices.map(inv=>{
    const totals=catalog.amounts.get(inv.id)??getInvoiceLedgerTotals(inv);
    const doc={...inv, remainingAmount:totals.remaining};
    const overdue=isInvoiceOverdue(doc);
    const empty=!totals.sales && !totals.paid && !(inv.items||[]).some(item=>
      !item.isSeparator&&!item.isRemainingRow&&(item.details?.trim()||item.total||item.sheetReference));
    return {inv,...totals,empty,overdue,days:overdue?getInvoiceOverdueDays(doc):0};
  }),[safeInvoices,new Date().toDateString()]);
  const matched=records.filter(({inv,empty})=>
    (!hideEmpty||!empty)&&(!dateFilter||inv.date.includes(dateFilter))&&
    (!query||inv.customerName.toLowerCase().includes(query)||inv.invoiceNumber.toLowerCase().includes(query)||inv.displayName?.toLowerCase().includes(query)));
  const counts={all:matched.length,paid:0,remaining:0,overdue:0};
  const visible=matched.filter(r=>{
    const flags={all:true,paid:!r.remaining&&!r.empty,remaining:r.remaining>0,overdue:r.overdue};
    if(flags.paid)counts.paid++;
    if(flags.remaining)counts.remaining++;
    if(flags.overdue)counts.overdue++;
    return flags[paymentStatus];
  }).sort((a,b)=>{
    if(order==="name")return a.inv.customerName.localeCompare(b.inv.customerName,"ar");
    if(order==="debt")return b.remaining-a.remaining;
    if(order==="total")return b.sales-a.sales;
    return (order==="old"?1:-1)*a.inv.date.localeCompare(b.inv.date);
  });

  const rawPreview = safeInvoices.find(inv=>inv.id===previewInvoiceId);
  const previewSheet=React.useMemo(()=>rawPreview&&!rawPreview.pos
    ?currentSheet(catalog.entries.get(rawPreview.id)?.sheet??invoicePaper(rawPreview)):undefined,[rawPreview,catalog]);
  const previewInvoice=React.useMemo(()=>{
    if(!rawPreview||!previewSheet||!rawPreview.items.some(r=>r.isSalesReturnAdjustment))return rawPreview;
    const rows=new Map<string,import("../types").AccountingSheetRow>(previewSheet.rows.map(row=>[row.id,row] as const));
    return {...rawPreview,invoiceExtras:rawPreview.invoiceExtras?previewSheet.invoiceExtras:undefined,
      items:rawPreview.items.flatMap<Invoice["items"][number]>(r=>{
        if(r.isPaymentRow||r.isSeparator||r.isRemainingRow)return [r];
        const row=rows.get(r.id);
        return row?[{...r,quantity:row.quantity,total:row.total,unitPrice:row.unitPrice}]:[];
      })};
  },[rawPreview,previewSheet]);
  const designs=(settings.documentTemplates?.print||[]).filter(t=>!t.archived&&(previewInvoice?.documentMode==="openAccount"?t.documentKind==="openAccount":isInvoiceKind(t.documentKind)));
  const automatic = React.useMemo(()=>resolveInvoiceView(previewInvoice,settings),[previewInvoice,settings]);
  const {snapshot:printSnapshot,invalid} = React.useMemo(()=>designId?resolveInvoiceView(previewInvoice,settings,designId):automatic,[automatic,previewInvoice,settings,designId]);
  const design = printSnapshot?.design;
  const printSettings = printSnapshot ? invoicePrintSettings(printSnapshot, settings) : settings;
  const savedSheet=previewInvoice&&catalog.entries.has(previewInvoice.id)?previewSheet:undefined;
  const previewTotals = previewInvoice ? (savedSheet?{sales:previewInvoice.grandTotal,paid:previewInvoice.paidAmount,remaining:previewInvoice.remainingAmount}:getInvoiceLedgerTotals(previewInvoice)) : null;
  const previewDiscount = savedSheet?sheetTotals(savedSheet.rows,savedSheet.invoiceExtras).discountAmount:previewInvoice?.items
    .filter((item) => item.isDiscountRow)
    .reduce((sum, item) => sum + Math.abs(Number(item.total) || 0), 0) || 0;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const getInstallmentStatus = (installment: NonNullable<Invoice["installments"]>[number]) => {
    const remaining = invoiceInstallmentRemaining(installment);
    if (remaining === 0) return { label: installment.returnCreditApplied ? "مسوّى بمرتجع" : "مسدد بالكامل", style: "bg-emerald-100 text-emerald-800" };
    if (installment.dueDate < todayKey) return {
      label: Number(installment.paidAmount) > 0 ? "متأخر · مسدد جزئياً" : "متأخر",
      style: "bg-rose-100 text-rose-800",
    };
    if (Number(installment.paidAmount) > 0) return { label: "مسدد جزئياً", style: "bg-amber-100 text-amber-800" };
    if (installment.dueDate === todayKey) return { label: "مستحق اليوم", style: "bg-amber-100 text-amber-800" };
    return { label: "لم يحن موعده", style: "bg-slate-100 text-slate-700" };
  };

  const summary = visible.reduce((s, r) => ({
    sales: s.sales + r.sales, paid: s.paid + r.paid, remaining: s.remaining + r.remaining,
  }), { sales: 0, paid: 0, remaining: 0 });
  const cards = [
    { label: "إجمالي الفواتير", value: summary.sales, icon: ReceiptText, tone: "gross" },
    { label: "المسدّد", value: summary.paid, icon: Wallet, tone: "received" },
    { label: "المتبقي", value: summary.remaining, icon: Clock, tone: "owed" },
  ];
  const pages = Math.max(1, Math.ceil(visible.length / 30));
  const current = Math.min(page, pages);
  const first = (current - 1) * 30;
  function turn(next: number) {
    setPage(next);
    listRef.current?.scrollIntoView({block:"start"});
  }
  return (
    <div>
      <section className="invoice-hub no-print" dir="rtl">
        <header className="ih-title">
          <h1>إدارة الفواتير <small aria-live="polite">{formatThousands(visible.length)}{isFilteringActive && " من " + formatThousands(safeInvoices.length)}</small></h1>
          <button className="ih-create" onClick={onCreate}><Plus size={19}/> فاتورة جديدة</button>
        </header>
        <div className="ih-summary">
          {cards.map(({label,value,icon:Icon,tone}) => (
            <div key={tone} className={"ih-stat "+tone}>
              <span><Icon size={18}/>{label}</span>
              <strong><bdi dir="ltr">{formatThousands(value)}</bdi> <small>{settings.currency}</small></strong>
            </div>
          ))}
        </div>
        <div className="ih-list" ref={listRef}>
          {deletionError&&<p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{deletionError}</p>}
          <div className="ih-tools">
            <label className="ih-search">
              <Search size={19}/>
              <input type="search" aria-label="البحث عن فاتورة" placeholder="اسم العميل أو رقم الفاتورة" value={customerQuery}
                onChange={e=>{setCustomerQuery(e.target.value); setPage(1)}}/>
            </label>
            <button className="ih-filter" aria-expanded={showTools} onClick={()=>setShowTools(!showTools)}>
              <SlidersHorizontal size={17}/> تصفية {Boolean(dateFilter || hideEmpty) && <i/>}
            </button>
            <label className="ih-sort"><ArrowDownWideNarrow size={18}/>
              <select aria-label="ترتيب الفواتير" value={order} onChange={e=>{setOrder(e.target.value); setPage(1)}}>
                <option value="new">الأحدث</option><option value="old">الأقدم</option>
                <option value="debt">الأعلى رصيداً</option><option value="total">الأعلى قيمة</option>
                <option value="name">اسم العميل</option>
              </select>
            </label>
          </div>
          {showTools && <div className="ih-options">
            <label>تاريخ الإصدار <input type="date" value={dateFilter} onChange={e=>{setDateFilter(e.target.value);setPage(1)}}/></label>
            <label><input type="checkbox" checked={hideEmpty} onChange={e=>{setHideEmpty(e.target.checked);setPage(1)}}/> إخفاء الكشوف الفارغة</label>
          </div>}
          <div className="ih-tabs" role="group" aria-label="حالة السداد">
            {tabs.map(([key,label])=><button key={key} aria-pressed={paymentStatus===key}
              onClick={()=>{setPaymentStatus(key);setPage(1)}}>{label} <span>{formatThousands(counts[key])}</span></button>)}
          </div>
          {isFilteringActive && <div className="ih-active">
            <span>إجماليات النتائج المعروضة {dateFilter && " · "+dateFilter}{hideEmpty && " · دون الكشوف الفارغة"}</span>
            <button onClick={handleResetFilters}><RotateCcw size={15}/> مسح التصفية</button>
          </div>}
          {visible.length===0 ? <div className="ih-blank"><Search size={32}/>
            {safeInvoices.length ? "لا توجد فواتير مطابقة" : "لا توجد فواتير بعد"}
            {isFilteringActive && <button onClick={handleResetFilters}>عرض الكل</button>}
          </div> : <>
            <div className={"ih-register"+(visible.slice(first,first+30).some(r=>[r.sales,r.paid,r.remaining].some(v=>formatThousands(v).length>10))?" ih-big-values":"")}>
            <div className="ih-line ih-head" aria-hidden="true">
              <span>العميل والفاتورة</span><span>الإجمالي</span><span>المسدّد</span><span>المتبقي</span>
            </div>
            {visible.slice(first,first+30).map(({inv,sales,paid,remaining,empty,overdue,days})=>{
              const status = empty ? "empty" : !remaining ? "paid" : overdue ? "late" : "open";
              const label = empty ? "فاتورة فارغة" : !remaining ? "مسدّدة" : overdue ? "متأخرة" : paid>0 ? "جزئية" : "غير مسدّدة";
              const open=expanded===inv.id;
              return <article className={"ih-row"+(open?" ih-expanded":"")} key={inv.id}>
                <button type="button" className="ih-line ih-toggle" aria-expanded={open}
                  onClick={()=>setExpanded(open?null:inv.id)}>
                  <span className="ih-client">
                    <span className="ih-state"><b>{inv.customerName}</b><span className={status}>{label}</span></span>
                    <bdi dir="ltr">{inv.invoiceNumber}</bdi>{inv.documentMode==="openAccount"&&<small className="mx-1 text-emerald-700">حساب مفتوح</small>}
                    <bdi dir="ltr">{inv.date}</bdi>
                  </span>
                  {cards.map(({label,tone},i)=>{
                    const amount=[sales,paid,remaining][i],value=formatThousands(amount);
                    return <span className={"ih-sum "+(amount?tone:"zero")} key={tone}>
                      <bdi dir="ltr" aria-label={(i===0?"الإجمالي":label)+" "+value+" "+settings.currency}>{value}</bdi>
                    </span>
                  })}
                  <ChevronDown size={19} aria-hidden="true"/>
                </button>
                {open&&<>
                  {(inv.pos||inv.dueDate||overdue)&&<div className="ih-details">
                    {inv.pos&&<span>نقاط البيع · {inv.pos.terminal}</span>}
                    {inv.dueDate&&<span>استحقاق <bdi dir="ltr">{inv.dueDate}</bdi></span>}
                    {overdue&&<span className="owed">تأخير {days} يوم</span>}
                  </div>}
                  <div className="ih-actions">
                    <button onClick={()=>openPreview(inv.id)}><ExternalLink size={18}/>فتح الفاتورة</button>
                    <button disabled={isPrinting} onClick={()=>void printRow(inv)}><Printer size={18}/>طباعة</button>
                    <button onClick={()=>onSelectInvoiceForLedger(inv.customerId,inv.id)}><BookOpen size={18}/>الدفتر</button>
                    <button onClick={()=>{setActionInvoice(inv);actionsRef.current?.showModal()}}><MoreHorizontal size={19}/>المزيد</button>
                  </div>
                </>}
              </article>
            })}
            </div>
            {pages>1 && <footer className="ih-pager">
              <button disabled={current===1} onClick={()=>turn(current-1)}><ChevronRight size={16}/>السابق</button>
              <span><b aria-current="page">{current}</b> من {pages}</span>
              <button disabled={current===pages} onClick={()=>turn(current+1)}>التالي<ChevronLeft size={16}/></button>
            </footer>}
          </>}
        </div>
        <dialog className="ih-menu" ref={actionsRef} aria-label="خيارات الفاتورة" onClose={()=>setActionInvoice(null)}>
          {actionInvoice && <>
            <header><strong>{actionInvoice.customerName} · <bdi>{actionInvoice.invoiceNumber}</bdi></strong>
              <button onClick={()=>actionsRef.current?.close()} aria-label="إغلاق"><X size={19}/></button></header>
            <button onClick={()=>{actionsRef.current?.close();openPreview(actionInvoice.id)}}><Printer size={18}/> معاينة وطباعة الوصل</button>
            <button onClick={()=>{actionsRef.current?.close();onSelectInvoiceForLedger(actionInvoice.customerId,actionInvoice.id)}}><BookOpen size={18}/> فتح الفاتورة</button>
            {!catalog.entries.has(actionInvoice.id)&&<button className="ih-remove" onClick={()=>{actionsRef.current?.close();void handleDelete(actionInvoice.id,actionInvoice.invoiceNumber)}}><Trash2 size={18}/> حذف الفاتورة</button>}
          </>}
        </dialog>
      </section>
      {/* Invoice Voucher Modal for Printing & PDF Export */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 bg-slate-50 border-b border-slate-200 no-print">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <h3 className="font-extrabold text-slate-800 text-sm">
                  {previewInvoice.documentMode==="openAccount"?"الحساب المفتوح":"وصل فاتورة مبيعات"} · {previewInvoice.invoiceNumber}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectInvoiceForLedger(previewInvoice.customerId, previewInvoice.id);
                    setPreviewInvoiceId(null);
                  }}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="فتح في دفتر وسجل الحسابات لتعديل المواد أو إضافة فواصل حسابية"
                >
                  <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                  <span>فتح الفاتورة</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyInvoiceAccountingText(previewInvoice)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    copiedInvoiceId === previewInvoice.id
                      ? "bg-emerald-600 text-white"
                      : "bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
                  }`}
                  title="نسخ نص الفاتورة مع فواصل الحساب لمشاركتها"
                >
                  {copiedInvoiceId === previewInvoice.id ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>تم النسخ! 📋</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ نص الفاتورة</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (isPrinting) return;
                    setIsPrinting(true);
                    try {
                      if(design)await output(design,invoiceDocument(previewInvoice),printSettings,"print");else await printElement("invoice-receipt-voucher", {
                        title: `وصل_فاتورة_${previewInvoice.invoiceNumber}_${previewInvoice.customerName}`,
                      });
                    } catch (error) {
                      console.error("Invoice receipt print failed:", error);
                      alert("تعذرت طباعة وصل الفاتورة. جرّب زر حفظ PDF.");
                    } finally {
                      setIsPrinting(false);
                    }
                  }}
                  disabled={isPrinting}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
                  title="طباعة الوصل فوراً دون أي صفحات بيضاء"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {isPrinting ? "جاري التجهيز..." : "طباعة الوصل"}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    setIsExportingPDF(true);
                    try {
                      if(design)await output(design,invoiceDocument(previewInvoice),printSettings,"pdf");else await exportElementToPDF("invoice-receipt-voucher", {
                        filename: `وصل_فاتورة_${previewInvoice.invoiceNumber}_${previewInvoice.customerName}`,
                      });
                    } catch (err) {
                      console.error("PDF export error", err);
                      alert("تعذر إنشاء ملف PDF: " + (err instanceof Error ? err.message : String(err)));
                    } finally {
                      setIsExportingPDF(false);
                    }
                  }}
                  disabled={isExportingPDF}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
                  title="حفظ الوصل كملف PDF"
                >
                  {isExportingPDF ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  {isExportingPDF ? "جاري الإنشاء..." : "حفظ PDF"}
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewInvoiceId(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {(failed||invalid)&&<p role="alert" className="p-3 no-print">تعذّر عرض القالب. فتحنا الوصل الأصلي بدون تغيير بيانات الفاتورة.</p>}
            {(!!designs.length || !!previewInvoice.printSnapshot)&&<label className="block p-3 no-print">قالب الطباعة <select className="rounded-lg border p-2" value={designId} onChange={e=>{setFailed(false);chooseDesign(e.target.value)}}><option value="">تلقائي · {automatic.snapshot?.name||"الوصل الأصلي"}</option>{previewInvoice.printSnapshot && <option value="saved">تصميم الإصدار · {previewInvoice.printSnapshot.name}</option>}<option value="builtin">الوصل الأصلي</option>{designs.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
            <div className="p-6 max-h-[75vh] overflow-y-auto">
              {design?<InvoiceGuard onFailure={()=>{setFailed(true);chooseDesign("builtin")}}><InvoiceContent>{()=> <Preview throwOnError design={design} doc={invoiceDocument(previewInvoice)} settings={printSettings}/>}</InvoiceContent></InvoiceGuard>:<div
                id="invoice-receipt-voucher"
                className="invoice-receipt-voucher-printable bg-white border-2 border-slate-300 rounded-xl p-6 text-slate-800 space-y-5 relative"
              >
                {/* Decorative side border */}
                <div className="absolute top-0 right-0 bottom-0 w-2.5 bg-blue-600" />

                {/* Voucher Header */}
                <div className="flex justify-between items-start pb-4 border-b border-dashed border-slate-200 mr-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Building className="w-4 h-4 text-blue-600" />
                      <h2 className="text-base font-extrabold text-slate-900">
                        {settings.companyName}
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 font-mono">
                      الهاتف: {settings.companyPhone || "غير مسجل"}
                    </p>
                  </div>

                  <div className="text-left font-mono text-xs space-y-1">
                    <p className="font-bold text-slate-900 bg-blue-50 text-blue-800 px-2.5 py-1 rounded">
                      وصل فاتورة رقم: {previewInvoice.invoiceNumber}
                    </p>
                    <p className="text-slate-500 text-[11px]">
                      التاريخ: {previewInvoice.date}
                    </p>
                    {previewInvoice.dueDate && (
                      <p className="text-slate-500 text-[11px]">
                        تاريخ الاستحقاق: {previewInvoice.dueDate}
                      </p>
                    )}
                  </div>
                </div>

                {/* Customer Information */}
                <div className="mr-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200 flex justify-between items-center text-xs">
                  <div>
                    <span className="text-slate-500 font-semibold ml-1">اسم العميل:</span>
                    <span className="font-extrabold text-slate-900">{previewInvoice.customerName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold ml-1">حالة السداد:</span>
                    <span
                      className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                        previewTotals?.remaining === 0
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {previewInvoice.remainingAmount === 0 ? "مسددة بالكامل" : "آجلة / غير مسددة"}
                    </span>
                  </div>
                </div>

                {/* Items Table */}
                <div className="mr-2.5">
                  <table className="w-full text-xs text-right border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-300">
                        <th className="p-2 border border-slate-300 w-10 text-center">ت</th>
                        <th className="p-2 border border-slate-300">المادة / التفاصيل</th>
                        <th className="p-2 border border-slate-300 w-16 text-center">العدد</th>
                        <th className="p-2 border border-slate-300 w-24 text-center">السعر</th>
                        <th className="p-2 border border-slate-300 w-28 text-center">المجموع</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const calculatedItems = calculateCumulativeSeparators(previewInvoice.items);
                        let regularIndex = 0;
                        return calculatedItems.map((item, idx) => {
                          if (item.isSeparator) {
                            const autoDate = item.paidDate || getCurrentDateFormatted();
                            const autoDay = item.paidDay || getArabicDayName(autoDate);
                            const autoTime = item.paidTime || getCurrentTimeFormatted();

                            return (
                              <React.Fragment key={item.id || `sep-${idx}`}>
                                {/* Divider line spanning entire width */}
                                <tr className="bg-[#faf8f4]/90 border-t border-slate-700">
                                  <td colSpan={5} className="p-0 border border-slate-300">
                                    <div className="w-full h-[1.5px] bg-slate-700/80"></div>
                                  </td>
                                </tr>

                                {/* 1. المجموع (Subtotal) */}
                                <tr className="bg-[#faf8f4]/90 border-b border-slate-300 font-bold select-text">
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400">-</td>
                                  <td className="p-2 border border-slate-300 font-bold text-slate-800 text-xs">المجموع</td>
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400">-</td>
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400">-</td>
                                  <td className="p-2 border border-slate-300 text-center font-mono font-bold text-slate-900 text-xs">
                                    {formatThousands((item.subtotal || 0))} {settings.currency}
                                  </td>
                                </tr>

                                {/* 2. الواصل (Paid Amount) */}
                                <tr className="bg-[#faf8f4]/90 border-b border-slate-300 font-bold select-text">
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400">-</td>
                                  <td className="p-2 border border-slate-300 text-xs">
                                    <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
                                      <span className="font-bold text-slate-800 whitespace-nowrap shrink-0">
                                        الواصل
                                      </span>
                                      <span className="font-medium text-slate-700 whitespace-nowrap shrink-0 text-[11px]">
                                        ( يوم {autoDay} بتاريخ <span dir="ltr" className="font-mono">{autoDate}</span>{autoTime ? ` — الساعة ${autoTime}` : ""} )
                                      </span>
                                    </div>
                                  </td>
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400">-</td>
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400">-</td>
                                  <td className="p-2 border border-slate-300 text-center font-mono font-bold text-emerald-800 text-xs">
                                    {formatThousands((Number(item.paidAmount) || 0))} {settings.currency}
                                  </td>
                                </tr>

                                {/* Divider line spanning entire width */}
                                <tr className="bg-[#faf8f4]/90">
                                  <td colSpan={5} className="p-0 border border-slate-300">
                                    <div className="w-full h-[1.5px] bg-slate-700/80"></div>
                                  </td>
                                </tr>

                                {/* 3. المتبقي (Remaining) */}
                                <tr className="bg-black/5 border-b border-slate-700 font-black select-text">
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400 bg-black/5">-</td>
                                  <td className="p-2 border border-slate-300 text-xs font-black text-slate-950">
                                    <div className="flex items-center gap-2">
                                      <span>المتبقي</span>
                                      {(item.remainingAmount || 0) === 0 ? (
                                        <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full font-sans">
                                          مسدد بالكامل ✓
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full font-sans">
                                          مطلوب بذمة الزبون
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400 bg-black/5">-</td>
                                  <td className="p-2 border border-slate-300 text-center font-mono text-slate-400 bg-black/5">-</td>
                                  <td className="p-2 border border-slate-300 text-center font-mono font-black text-slate-950 text-sm bg-black/5">
                                    {formatThousands((item.remainingAmount || 0))} {settings.currency}
                                  </td>
                                </tr>
                              </React.Fragment>
                            );
                          }

                          regularIndex++;
                          return (
                            <tr key={item.id || `item-${idx}`} className="border-b border-slate-200">
                              <td className="p-2 border border-slate-200 text-center font-mono">{regularIndex}</td>
                              <td className="p-2 border border-slate-200 font-medium text-slate-800">{item.details}</td>
                              <td className="p-2 border border-slate-200 text-center font-mono font-bold">{item.quantity}</td>
                              <td className="p-2 border border-slate-200 text-center font-mono">
                                {formatThousands(item.unitPrice)} {settings.currency}
                              </td>
                              <td className="p-2 border border-slate-200 text-center font-mono font-bold text-slate-900">
                                {formatThousands(item.total)} {settings.currency}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>

                {previewInvoice.installments?.length ? <section className="mr-2.5 space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 print:break-inside-avoid">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold text-blue-950">جدول الأقساط ومواعيد الاستحقاق</h3>
                    <span className="text-[10px] font-semibold text-blue-800">تتحدث حالة كل قسط حسب التسديد وتاريخ الاستحقاق</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] border-collapse text-[10px] sm:text-[11px]">
                      <thead><tr className="bg-white text-slate-600">
                        <th className="border p-2 text-right">القسط</th>
                        <th className="border p-2">تاريخ الاستحقاق</th>
                        <th className="border p-2">المبلغ المستحق</th>
                        <th className="border p-2">المسدد لهذا القسط</th>
                        <th className="border p-2">المتبقي على القسط</th>
                        <th className="border p-2">الحالة</th>
                      </tr></thead>
                      <tbody>{previewInvoice.installments.map((installment, index) => {
                        const remaining = invoiceInstallmentRemaining(installment);
                        const status = getInstallmentStatus(installment);
                        return <tr key={installment.id} className="bg-white">
                          <td className="border p-2 font-bold">القسط {index + 1}</td>
                          <td className="border p-2 text-center" dir="ltr">{installment.dueDate}</td>
                          <td className="border p-2 text-center">{formatThousands(installment.amount)} {settings.currency}</td>
                          <td className="border p-2 text-center text-emerald-800">{formatThousands(installment.paidAmount)} {settings.currency}</td>
                          <td className="border p-2 text-center font-bold">{formatThousands(remaining)} {settings.currency}</td>
                          <td className="border p-2 text-center"><span className={`inline-block rounded-full px-2 py-1 font-bold ${status.style}`}>{status.label}</span></td>
                        </tr>;
                      })}</tbody>
                    </table>
                  </div>
                </section> : null}

                {/* Financial Summary */}
                <div className="mr-2.5 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                  <h3 className="mb-2 font-extrabold text-slate-800">ملخص الفاتورة والتسديد</h3>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
                    <div className="flex justify-between gap-2"><span className="font-sans text-slate-600">المجموع قبل الخصم</span><b>{formatThousands((previewTotals?.sales || 0) + previewDiscount)} {settings.currency}</b></div>
                    <div className="flex justify-between gap-2"><span className="font-sans text-rose-700">الخصم</span><b className="text-rose-700">− {formatThousands(previewDiscount)} {settings.currency}</b></div>
                    <div className="flex justify-between gap-2"><span className="font-sans text-slate-600">الصافي</span><b>{formatThousands(previewTotals?.sales)} {settings.currency}</b></div>
                    <div className="flex justify-between gap-2"><span className="font-sans text-emerald-700">المدفوع</span><b className="text-emerald-700">{formatThousands(previewTotals?.paid)} {settings.currency}</b></div>
                    <div className="flex justify-between gap-2 rounded bg-rose-50 px-2 py-1"><span className="font-sans font-bold text-slate-800">المتبقي</span><b className={(previewTotals?.remaining || 0) > 0 ? "text-rose-700" : "text-emerald-700"}>{formatThousands(previewTotals?.remaining)} {settings.currency}</b></div>
                  </div>
                </div>

                {/* Signatures */}
                <div className="mr-2.5 pt-6 border-t border-dashed border-slate-200 grid grid-cols-2 gap-6 text-[11px] text-slate-600 text-center">
                  <div>
                    <p className="font-semibold">توقيع البائع / المحاسب</p>
                    <p className="mt-8 border-t border-dotted border-slate-300 pt-1 font-bold text-slate-800">
                      {settings.signaturePlaceholder || "الإدارة"}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold">توقيع المستلم (العميل)</p>
                    <p className="mt-8 border-t border-dotted border-slate-300 pt-1 font-bold text-slate-800">
                      {previewInvoice.customerName}
                    </p>
                  </div>
                </div>
              </div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
