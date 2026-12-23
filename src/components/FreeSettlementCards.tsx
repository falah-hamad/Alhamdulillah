import { useEffect, useState } from "react";
import { MoreVertical, Paperclip, Plus, Receipt } from "lucide-react";
import type { AccountingInvoicePaymentEntry as Payment } from "../types";
import { money, receiptNumber, receiptRows } from "../lib/receiptHistory";
import { safeDocumentUrl } from "../lib/documentTemplates";
import type { CashReceiptAction } from "./CashSettlementCard";
import type { settlementSummary } from "./InvoiceSettlements";

type Summary = ReturnType<typeof settlementSummary>;
type Row = ReturnType<typeof receiptRows>[number];
type Props = {
  summary: Summary;
  gross: number;
  discount: number;
  priorCredit: number;
  payments: Payment[];
  cancelled: Payment[];
  disabled: boolean;
  onAdd: () => void;
  onAction: (action: CashReceiptAction) => void;
  onNote: (id: string, note: string) => void;
  onFiles: (id: string, files: File[]) => Promise<void>;
};

export function freeSettlementRows(payments: Payment[], cancelled: Payment[], opening: number, priorCredit=0) {
  // Share chronological numbering and balance calculation with the receipt register.
  return receiptRows([...payments,...cancelled], (Math.round(opening*100)-Math.round(priorCredit*100))/100)
    .filter(({p})=>!p.cancelledAt);
}

function MoneyStrip({fields}:{fields:{label:string;amount:number;green?:boolean}[]}) {
  return <dl data-payment-money-strip="true" className="grid grid-cols-[repeat(3,minmax(0,1fr))] rounded-xl bg-[#e8f2ff] py-2.5 text-center">
    {fields.map(({label,amount,green},index)=><div key={label} className={"min-w-0 px-1.5 sm:px-3 "+(index?"border-r border-blue-200":"")}>
      <dt className="text-[11px] leading-relaxed text-slate-600 sm:text-sm">{label}</dt>
      <dd className={"mt-1 break-words text-sm font-extrabold tabular-nums sm:text-lg "+(green?"text-emerald-700":"text-blue-950")}><bdi>{money(amount)}</bdi></dd>
    </div>)}
  </dl>;
}

function PaymentCard({row,disabled,onAction,onNote,onFiles}:{
  row:Row;disabled:boolean;onAction:Props["onAction"];onNote:Props["onNote"];onFiles:Props["onFiles"];
}) {
  const {p,number,before,after}=row;
  const [error,setError]=useState("");
  const [uploading,setUploading]=useState(false);
  const [note,setNote]=useState(p.notes||"");
  useEffect(()=>setNote(p.notes||""),[p.id,p.notes]);
  const [showFiles,setShowFiles]=useState(false);
  const attachments=p.attachments||[];
  const details=[["طريقة السداد",p.method],["المستلم",p.receivedBy],["تاريخ السداد",p.date],["وقت السداد",p.time]];
  async function attach(files:File[]) {
    if(!files.length||disabled||uploading)return;
    setError("");
    if(files.some(f=>f.size>10*1024*1024)){setError("الحد الأعلى لكل ملف 10 MB.");return}
    setUploading(true);
    try{await onFiles(p.id,files);setShowFiles(true)}
    catch{setError("تعذر رفع المرفق. تحقق من تسجيل الدخول والاتصال.")}
    finally{setUploading(false)}
  }
  return <article aria-label={"تسديد "+number} className="min-w-0 space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:px-4 sm:py-3">
    <header className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><Receipt size={17}/></span>
        <h4 className="font-extrabold text-slate-900">تسديد {number}</h4>
      </div>
      <button type="button" aria-label={"إجراءات تسديد "+number} onClick={()=>onAction({id:p.id,section:"actions"})}
        className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600"><MoreVertical size={19}/></button>
    </header>
    <MoneyStrip fields={[{label:"المتبقي قبل التسديد",amount:before},{label:"المسدّد",amount:p.amount,green:true},{label:"المتبقي بعد التسديد",amount:after}]}/>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:gap-y-2">
      {details.map(([label,value])=><div className="min-w-0" key={label}>
        <dt className="text-xs text-slate-500">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-bold text-slate-900"><bdi>{value||"—"}</bdi></dd>
      </div>)}
      <div className="col-span-2 flex min-w-0 flex-wrap items-baseline gap-x-2 border-t border-slate-100 pt-2">
        <dt className="shrink-0 text-xs text-slate-500">رقم الوصل</dt>
        <dd className="min-w-0 break-all text-xs font-semibold text-slate-800"><bdi>{receiptNumber(p)}</bdi></dd>
      </div>
    </dl>
    <label className="grid min-w-0 gap-1 text-xs font-bold text-slate-700">ملاحظات التسديد
      <textarea aria-label={"ملاحظات تسديد "+number} rows={1} className="min-h-9 w-full resize-y rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-normal"
        disabled={disabled} value={note} onChange={e=>setNote(e.target.value)}
        onBlur={()=>{if(note!==(p.notes||""))onNote(p.id,note)}} placeholder="ملاحظة (اختياري)"/>
    </label>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
      <button type="button" onClick={()=>setShowFiles(v=>!v)} aria-expanded={showFiles} className="text-xs font-bold text-slate-700 sm:text-sm">مرفقات التسديد ({attachments.length})</button>
      <label className={"inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700 "+(disabled||uploading?"opacity-50":"cursor-pointer")}>
        <Paperclip size={15}/>{uploading?"جارٍ الرفع…":"إرفاق"}
        <input type="file" aria-label={"إرفاق ملف لتسديد "+number} multiple disabled={disabled||uploading} className="sr-only"
          onChange={e=>{const files=Array.from(e.target.files||[]) as File[];e.target.value="";void attach(files)}}/>
      </label>
    </div>
    {showFiles&&<div className="space-y-1 rounded-lg bg-slate-50 p-2 text-xs">
      {attachments.length?attachments.map(f=><div key={f.id} className="min-w-0 break-words">{safeDocumentUrl(f.url)?<a href={f.url} target="_blank" rel="noreferrer" className="font-bold text-blue-700 underline">{f.name}</a>:f.name}</div>):<span className="text-slate-500">لا توجد مرفقات.</span>}
    </div>}
    {error&&<p role="alert" className="text-xs text-rose-700">{error}</p>}
  </article>;
}

export function FreeSettlementCards({summary,gross,discount,priorCredit,payments,cancelled,disabled,onAdd,onAction,onNote,onFiles}:Props) {
  const rows=freeSettlementRows(payments,cancelled,summary.net,priorCredit);
  const ratio=summary.net>0?Math.max(0,Math.min(100,summary.paid/summary.net*100)):0;
  const status=summary.balance<=0?"مسددة بالكامل":summary.paid>0?"مسددة جزئياً":"غير مسددة";
  return <section aria-label="التسديد الآجل" className="space-y-3">
    <article aria-label="الملخص العام للتسديد" className="space-y-2.5 rounded-2xl border border-blue-200 bg-white p-3 shadow-sm sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-extrabold text-slate-900">الملخص العام</h3>
        <span className={"rounded-full px-2.5 py-1 text-xs font-bold "+(summary.balance<=0?"bg-emerald-50 text-emerald-700":"bg-blue-50 text-blue-700")}>{status}</span>
      </header>
      <MoneyStrip fields={[{label:discount?"صافي الفاتورة":"إجمالي الفاتورة",amount:summary.net},{label:"إجمالي المسدّد",amount:summary.paid,green:true},{label:summary.balance<0?"زيادة التسديد":"المتبقي",amount:Math.abs(summary.balance)}]}/>
      {discount>0&&<p className="text-xs text-slate-500">إجمالي الفاتورة <bdi>{money(gross)}</bdi> · الخصم <bdi>{money(discount)}</bdi></p>}
      {priorCredit>0&&<p className="text-xs text-slate-500">يشمل المسدّد رصيداً سابقاً مخصصاً بقيمة <bdi>{money(priorCredit)}</bdi></p>}
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-600">
        <span>عدد التسديدات: <bdi>{rows.length}</bdi></span><span>نسبة السداد <bdi>{Math.round(ratio)}%</bdi></span>
      </div>
      <div role="progressbar" aria-label="نسبة السداد" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio)} className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-emerald-500" style={{width:ratio+"%"}}/>
      </div>
      <button type="button" disabled={disabled||summary.balance<=0} onClick={onAdd}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2.5 font-bold text-white disabled:opacity-50"><Plus size={18}/>إضافة تسديد</button>
    </article>
    {rows.length?rows.map(row=><div key={row.p.id}><PaymentCard row={row} disabled={disabled} onAction={onAction} onNote={onNote} onFiles={onFiles}/></div>)
      :<p className="rounded-xl border border-dashed border-slate-200 bg-white p-3 text-center text-sm text-slate-500">لا توجد تسديدات مسجّلة لهذه الفاتورة.</p>}
  </section>;
}
