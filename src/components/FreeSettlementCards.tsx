import { useEffect, useState } from "react";
import { Columns3, MoreVertical, Paperclip, Plus, Receipt, Wallet, CalendarDays, Clock, UserRound, StickyNote, FileText } from "lucide-react";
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
};

export function freeSettlementRows(payments: Payment[], cancelled: Payment[], opening: number, priorCredit=0) {
  // Share chronological numbering and balance calculation with the receipt register.
  return receiptRows([...payments,...cancelled], (Math.round(opening*100)-Math.round(priorCredit*100))/100)
    .filter(({p})=>!p.cancelledAt);
}

function MoneyStrip({fields,detail=false}:{fields:{label:string;amount:number;green?:boolean}[];detail?:boolean}) {
  return <dl data-payment-money-strip="true" className="grid grid-cols-[repeat(3,minmax(0,1fr))] rounded-xl bg-[#e8f2ff] py-2.5 text-center">
    {fields.map(({label,amount,green},index)=><div key={label} className={"min-w-0 px-1.5 sm:px-3 "+(index?"border-r border-blue-200":"")}>
      <dt className={detail?"text-xs font-bold leading-relaxed text-slate-700 sm:text-sm":"text-[11px] leading-relaxed text-slate-600 sm:text-sm"}>{label}</dt>
      <dd className={"mt-1 break-words font-extrabold tabular-nums sm:text-lg "+(detail?"text-base ":"text-sm ")+(green?"text-emerald-700":"text-blue-950")}><bdi>{money(amount)}</bdi></dd>
    </div>)}
  </dl>;
}

export function FreeSettlementPaymentCard({row,disabled,onAction,onNote,onFiles}:{
  row:Row;disabled:boolean;onAction?:Props["onAction"];onNote:(id:string,note:string)=>void;onFiles:(id:string,files:File[])=>Promise<void>;
}) {
  const {p,number,before,after}=row;
  const [error,setError]=useState("");
  const [uploading,setUploading]=useState(false);
  const [note,setNote]=useState(p.notes||"");
  useEffect(()=>setNote(p.notes||""),[p.id,p.notes]);
  const [showFiles,setShowFiles]=useState(true);
  const attachments=p.attachments||[];
  const details=[
    {label:"تاريخ السداد",value:p.date,Icon:CalendarDays,tint:"bg-blue-50 border-blue-100",icon:"text-blue-700"},
    {label:"وقت السداد",value:p.time,Icon:Clock,tint:"bg-blue-50 border-blue-100",icon:"text-blue-700"},
    {label:"طريقة السداد",value:p.method,Icon:Wallet,tint:"bg-emerald-50 border-emerald-100",icon:"text-emerald-700"},
    {label:"المستلم",value:p.receivedBy,Icon:UserRound,tint:"bg-indigo-50 border-indigo-100",icon:"text-indigo-700"},
  ];
  async function attach(files:File[]) {
    if(!files.length||disabled||uploading)return;
    setError("");
    if(files.some(f=>f.size>10*1024*1024)){setError("الحد الأعلى لكل ملف 10 MB.");return}
    setUploading(true);
    try{await onFiles(p.id,files);setShowFiles(true)}
    catch{setError("تعذر رفع المرفق. تحقق من تسجيل الدخول والاتصال.")}
    finally{setUploading(false)}
  }
  const card="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
  const heading="flex items-center gap-2 text-base font-extrabold text-slate-900";
  return <article aria-label={"تسديد "+number} className="min-w-0 space-y-3">
    <section aria-label="ملخص التسديد" className={card}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={heading}><Wallet size={19} className="text-blue-700"/>ملخص التسديد</h3>
        {onAction&&<button type="button" aria-label={"إجراءات تسديد "+number} onClick={()=>onAction({id:p.id,section:"actions"})}
          className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600"><MoreVertical size={19}/></button>}
      </header>
      <MoneyStrip detail fields={[{label:"المتبقي قبل التسديد",amount:before},{label:"المسدّد",amount:p.amount,green:true},{label:"المتبقي بعد التسديد",amount:after}]}/>
      {p.cancelledAt&&<p className="rounded-lg bg-rose-50 p-2 text-xs font-bold text-rose-700">تسديد ملغى، لا يدخل في حساب المتبقي.</p>}
    </section>
    <section aria-label="بيانات التسديد" className={card}>
      <h3 className={heading}><Receipt size={19} className="text-blue-700"/>بيانات التسديد</h3>
      <dl className="grid grid-cols-2 gap-2.5">
        {details.map(({label,value,Icon,tint,icon})=><div className={"min-w-0 rounded-xl border p-3 "+tint} key={label}>
          <dt className="flex items-center gap-1.5 text-base font-extrabold text-slate-900"><Icon size={17} className={"shrink-0 "+icon}/>{label}</dt>
          <dd className="mt-2 break-words text-sm font-normal leading-relaxed text-slate-700"><bdi>{value||"—"}</bdi></dd>
        </div>)}
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
          <dt className="flex items-center gap-1.5 text-base font-extrabold text-slate-900"><FileText size={17} className="text-blue-700"/>رقم الوصل</dt>
          <dd className="min-w-0 break-all text-sm font-normal text-slate-700"><bdi>{receiptNumber(p)}</bdi></dd>
        </div>
      </dl>
    </section>
    <section aria-label="ملاحظات ومرفقات التسديد" className="space-y-3">
      <div className={card}>
        <h3 className={heading}><StickyNote size={18} className="text-blue-700"/>ملاحظات التسديد</h3>
        <textarea aria-label={"ملاحظات تسديد "+number} rows={2} className="min-h-16 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900"
          disabled={disabled} value={note} onChange={e=>setNote(e.target.value)}
          onBlur={()=>{if(!disabled&&note!==(p.notes||""))onNote(p.id,note)}} placeholder="أضف ملاحظة (اختياري)"/>
        {!disabled&&<p className="text-xs text-slate-500">بعد الرجوع للجدول اضغط حفظ التغييرات لتثبيت الملاحظة.</p>}
      </div>
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={()=>setShowFiles(v=>!v)} aria-expanded={showFiles} className={heading}><Paperclip size={18} className="text-blue-700"/>مرفقات التسديد ({attachments.length})</button>
          <label className={"inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 "+(disabled||uploading?"opacity-50":"cursor-pointer")}>
            <Plus size={15}/>{uploading?"جارٍ الرفع…":"إرفاق"}
            <input type="file" aria-label={"إرفاق ملف لتسديد "+number} multiple disabled={disabled||uploading} className="sr-only"
              onChange={e=>{const files=Array.from(e.target.files||[]) as File[];e.target.value="";void attach(files)}}/>
          </label>
        </div>
        {showFiles&&<div className="space-y-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs">
          {attachments.length?attachments.map(f=><div key={f.id} className="min-w-0 break-words">{safeDocumentUrl(f.url)?<a href={f.url} target="_blank" rel="noreferrer" className="font-bold text-blue-700 underline">{f.name}</a>:f.name}</div>):<span className="text-slate-500">لا توجد مرفقات.</span>}
        </div>}
        {error&&<p role="alert" className="text-xs text-rose-700">{error}</p>}
      </div>
    </section>
  </article>;
}

// This preference belongs to the compact active-payment table only, not the
// comprehensive historical register. Store columns, never receipt data.
export const freeReceiptColumns=[
  {key:"before",label:"المتبقي قبل التسديد"},
  {key:"paid",label:"المسدّد"},
  {key:"after",label:"المتبقي بعد التسديد"},
  {key:"method",label:"طريقة التسديد"},
  {key:"date",label:"تاريخ التسديد"},
  {key:"time",label:"وقت التسديد"},
  {key:"receiver",label:"المستلم"},
  {key:"receipt",label:"رقم الوصل"},
  {key:"attachments",label:"المرفقات"},
  {key:"notes",label:"الملاحظات"},
] as const;
type Column=(typeof freeReceiptColumns)[number]["key"];
const columnKey="master.freeReceiptTable.columns.v1";
const defaultColumns:Column[]=freeReceiptColumns.filter(c=>!["attachments","notes"].includes(c.key)).map(c=>c.key);
export function normalizeFreeReceiptColumns(raw:unknown):Column[]{
 if(!Array.isArray(raw))return [...defaultColumns];
 const selected=freeReceiptColumns.filter(c=>raw.includes(c.key)).map(c=>c.key);
 return selected.length?selected:[...defaultColumns];
}
function readColumns(){
 try{return normalizeFreeReceiptColumns(JSON.parse(localStorage.getItem(columnKey)||"null"))}
 catch{return [...defaultColumns]}
}
function columnValue(row:Row,key:Column){
 const {p,before,after}=row;
 switch(key){
  case "before":return before.toLocaleString("en-US",{maximumFractionDigits:2});
  case "paid":return p.amount.toLocaleString("en-US",{maximumFractionDigits:2});
  case "after":return after.toLocaleString("en-US",{maximumFractionDigits:2});
  case "method":return p.method;
  case "date":return p.date;
  case "time":return p.time;
  case "receiver":return p.receivedBy;
  case "receipt":return receiptNumber(p);
  case "attachments":return String(p.attachments?.length||0);
  case "notes":return p.notes;
 }
}
export function FreeSettlementCards({summary,gross,discount,priorCredit,payments,cancelled,disabled,onAdd,onAction}:Props) {
 const [shown,setShown]=useState(readColumns);
 const [customize,setCustomize]=useState(false);
 const columns=freeReceiptColumns.filter(c=>shown.includes(c.key));
 function saveColumns(next:Column[]){
  if(!next.length)return;
  setShown(next);
  try{localStorage.setItem(columnKey,JSON.stringify(next))}catch{}
 }
  const rows=freeSettlementRows(payments,cancelled,summary.net,priorCredit);
  // Keep the sequence, all three money columns and the action button visible
  // on a typical mobile width. Widen cells for long values rather than clipping.
  const baseWidths:Record<Column,number>={before:77,paid:70,after:77,method:90,date:102,time:68,receiver:104,receipt:140,attachments:70,notes:145};
  const moneyKeys:Column[]=["before","paid","after"];
  const widths=columns.map(c=>Math.max(baseWidths[c.key],moneyKeys.includes(c.key)?Math.max(0,...rows.map(r=>(columnValue(r,c.key)||"").length*8+8)):0));
  const seqWidth=52,actionWidth=44;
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
    <section aria-label="جدول تسديدات الفاتورة" className="min-w-0 space-y-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-extrabold text-slate-900">جدول التسديدات</h4>
        <button type="button" aria-label="تخصيص أعمدة التسديد" aria-expanded={customize} onClick={()=>setCustomize(v=>!v)}
          className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-700"><Columns3 size={16}/>تخصيص الأعمدة</button>
      </header>
      {customize&&<fieldset className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <legend className="px-1 text-xs font-bold">الأعمدة الظاهرة</legend>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          {freeReceiptColumns.map(c=><label key={c.key} className="flex min-w-0 items-center gap-2">
            <input type="checkbox" checked={shown.includes(c.key)} disabled={shown.length===1&&shown.includes(c.key)}
              onChange={e=>saveColumns(e.target.checked?[...shown,c.key]:shown.filter(k=>k!==c.key))}/>{c.label}
          </label>)}
        </div>
        <button type="button" className="text-xs font-bold text-blue-700" onClick={()=>saveColumns([...defaultColumns])}>استعادة الأعمدة الافتراضية</button>
      </fieldset>}
      <div className="max-w-full overflow-x-auto rounded-lg border border-slate-200">
        <table aria-label="جدول التسديدات" className="w-full table-fixed border-collapse text-center text-xs sm:text-sm" style={{minWidth:seqWidth+actionWidth+widths.reduce((n,w)=>n+w,0)}}>
          <colgroup><col style={{width:seqWidth}}/>{columns.map((c,i)=><col key={c.key} style={{width:widths[i]}}/>)}<col style={{width:actionWidth}}/></colgroup>
          <thead className="bg-slate-100 text-slate-700"><tr>
            <th scope="col" className="px-1 py-2 leading-4 whitespace-normal" aria-label="تسلسل التسديد"><span className="block">تسلسل</span><span className="block">التسديد</span></th>
            {columns.map(c=><th scope="col" key={c.key} aria-label={c.label} className="px-1 py-2 leading-4 whitespace-normal break-words">{c.key==="before"||c.key==="after"?<><span className="block whitespace-normal">{c.key==="before"?"المتبقي قبل":"المتبقي بعد"}</span><span className="block">التسديد</span></>:<span className="block whitespace-normal break-words">{c.label}</span>}</th>)}
            <th scope="col" className="sticky left-0 z-10 bg-slate-100 px-0.5 py-2 text-[10px]">إجراءات</th>
          </tr></thead>
          <tbody>
            {rows.map(row=><tr key={row.p.id} className="border-t border-slate-100 hover:bg-blue-50">
              <th scope="row" className="px-1 py-2 font-bold text-blue-900">تسديد {row.number}</th>
              {columns.map(c=><td key={c.key} className={"px-1 py-2.5 "+(["before","paid","after","date","time"].includes(c.key)?"whitespace-nowrap tabular-nums ":"break-words ")+(c.key==="paid"?"font-bold text-emerald-700":c.key==="receipt"||c.key==="notes"?"max-w-[180px] break-all":"")}>
                <bdi>{columnValue(row,c.key)||"—"}</bdi>
              </td>)}
              <td className="sticky left-0 z-10 bg-white px-0.5 py-1">
                <button type="button" aria-haspopup="dialog" aria-label={"إجراءات تسديد "+row.number}
                  onClick={()=>onAction({id:row.p.id,section:"actions"})}
                  className="inline-flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100"><MoreVertical size={20}/></button>
              </td>
            </tr>)}
            {!rows.length&&<tr><td colSpan={columns.length+2} className="p-4 text-slate-500">لا توجد تسديدات مسجّلة لهذه الفاتورة.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">المبالغ بالدينار العراقي. مرّر الجدول أفقياً لباقي المعلومات أو اضغط (⋮) للإجراءات.</p>
    </section>
  </section>;
}
