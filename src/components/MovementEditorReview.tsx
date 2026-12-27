import {useMemo,useState} from "react";
import type {AccountingSheetRow,AccountingInvoiceExtras,Invoice,Product,SystemSettings} from "../types";
import {deriveEditorMovements,type EditorMovementOptions} from "../lib/movementEditorDiff";
import {applyInvoiceMovements,type MovementBatch,type MovementRequest} from "../lib/invoiceMovements";
import {captureKind} from "../studio/invoiceDesign";
const labels={add:"إضافة بضاعة",increase:"زيادة كمية",return:"ترجيع بضاعة",price:"تعديل السعر والخصم"} as const;
const fmt=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
export type MovementEditorSession={invoice:Invoice;id:string;at:string;expected:string};
export default function MovementEditorReview({session,rows,extras,products,settings,commit,close,done}:{session:MovementEditorSession;rows:AccountingSheetRow[];extras:AccountingInvoiceExtras;products:Product[];settings:SystemSettings;commit:(invoiceId:string,req:MovementRequest)=>Promise<MovementBatch>;close:()=>void;done:(batch:MovementBatch,invoice:Invoice)=>void}){
 const [origin,setOrigin]=useState<"correction"|"customer"|null>(null);
 const [dispositions,setDispositions]=useState<NonNullable<EditorMovementOptions["dispositions"]>>({});
 const [reason,setReason]=useState(""),[date,setDate]=useState(session.invoice.installments?.at(-1)?.dueDate||session.at.slice(0,10)),[receipt,setReceipt]=useState(false),[creditSale,setCreditSale]=useState(false),[refund,setRefund]=useState("0"),[method,setMethod]=useState("نقدي"),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const result=useMemo(()=>{try{return {data:deriveEditorMovements(session.invoice,rows,extras,products,{...session,origin:origin||"customer",dispositions,reason,installmentDate:date,allowCreditSale:creditSale,refundAmount:Number(refund||0),refundMethod:method,printSnapshot:captureKind(settings,"invoiceMovements")}),error:""}}catch(e){return {data:undefined,error:e instanceof Error?e.message:String(e)}}},[session,rows,extras,products,settings,origin,dispositions,reason,date,creditSale,refund,method]);
 const batch=result.data?.preview.batch;
 const cash=!!batch&&session.invoice.invoiceExtras?.settlementMode==="cash"&&batch.remaining>0;
 const needReceipt=origin==="customer"&&!!batch&&batch.steps.some(s=>s.stockIn||s.stockOut||s.kind==="return");
 const refundValid=!!batch&&Number.isFinite(Number(refund))&&Number(refund)>=0&&Number(refund)<=batch.credit&&Math.round(Number(refund)*100)/100===Number(refund);
 async function approve(){if(!origin||!result.data||!batch||busy||needReceipt&&!receipt||cash&&!creditSale||!refundValid)return;setBusy(true);setError("");try{const confirmed=applyInvoiceMovements(session.invoice,products,result.data.request);const r=await commit(session.invoice.id,result.data.request);done(r,confirmed.invoice)}catch(e){setError(e instanceof Error?e.message:"تعذر حفظ الحركات.");setBusy(false)}}
 return <section dir="rtl" id="invoice-movement-editor-review" className="no-print rounded-2xl border border-blue-200 bg-blue-50 p-3 shadow-sm space-y-3">
  <div className="flex items-center justify-between"><div><h3 className="font-extrabold text-blue-950">سبب تعديل الفاتورة</h3><p className="text-xs text-slate-600">اختر سبب التغيير. لم يُحفظ أي تعديل بعد.</p></div><button type="button" disabled={busy} onClick={close} className="rounded-lg bg-white border px-3 py-2 text-xs text-blue-800 font-bold">رجوع للتعديل</button></div>
  <div className="grid grid-cols-2 gap-2">{([["correction","تصحيح خطأ","خطأ في تسجيل الكمية أو السعر أو الصنف"],["customer","حركة فعلية من العميل","إضافة أو ترجيع أو استبدال أو تغيير سعر"]] as const).map(([id,label,description])=><button key={id} type="button" disabled={busy} onClick={()=>{setOrigin(id);setReceipt(false);setDispositions({});}} aria-pressed={origin===id} className={"rounded-xl border text-right p-3 "+(origin===id?"border-blue-600 bg-white ring-2 ring-blue-200":"bg-white border-slate-200")}><b className="text-sm">{label}</b><p className="text-xs text-slate-500 mt-1">{description}</p></button>)}</div>
  {origin&&result.error&&<p role="alert" className="rounded-xl bg-white p-3 text-sm text-rose-700">{result.error}</p>}
  {origin&&batch&&<>
   {batch.steps.map((s,index)=><article key={s.id} className="rounded-xl bg-white border border-blue-100 p-3 text-sm space-y-2">
    <div className="flex justify-between gap-2"><b>{index+1}. {origin==="correction"?({add:"تصحيح بند مفقود",increase:"تصحيح زيادة الكمية",return:"تصحيح نقص الكمية",price:"تصحيح السعر والخصم"}[s.kind]):labels[s.kind]}</b><b className={s.delta<0?"text-rose-700":"text-emerald-700"}>{s.delta>0?"+":""}{fmt(s.delta)} {settings.currency}</b></div>
    <p>{s.name} <span className="text-slate-500"> · الكمية {fmt(s.quantityBefore)} ← {fmt(s.quantityAfter)} · السعر {fmt(s.unitPriceBefore)} ← {fmt(s.unitPriceAfter)}</span></p>
    {s.kind==="return"&&origin==="customer"&&(s.condition==="legacy-untracked"?<p className="text-xs text-amber-800">بند غير مخزني أو قديم بلا صرف مثبت: لا زيادة تلقائية للمخزون.</p>:<label className="block text-xs font-bold">حالة البضاعة المستلمة<select disabled={busy} className="mt-1 w-full rounded-lg border bg-white p-2" value={s.condition||"restock"} onChange={e=>{setReceipt(false);setDispositions(d=>({...d,[s.lineId]:e.target.value as "restock"|"damaged"}))}}><option value="restock">سليمة · تعاد للمخزون</option><option value="damaged">تالفة · استلام وإتلاف</option></select></label>)}
    {s.stockOut>0&&<p className="text-xs text-slate-600">{origin==="correction"?"تصحيح كمية المخزون بالطرح:":"خروج من المخزون:"} {fmt(s.stockOut)}</p>}
    {origin==="correction"&&s.stockIn>0&&<p className="text-xs text-slate-600">تصحيح المخزون بإعادة الكمية المصروفة خطأ: {fmt(s.stockIn)}</p>}
    {s.kind==="add"&&!s.stockOut&&<p className="text-xs text-slate-600">بند يدوي غير مرتبط بالمخزون.</p>}
   </article>)}
   <div className="grid grid-cols-2 gap-2">{[["مبلغ الفاتورة قبل",batch.before],["فرق الحركات",batch.after-batch.before],["مبلغ الفاتورة بعد",batch.after],["المسدد السابق",batch.paid],["المتبقي بعد",batch.remaining],["حق العميل",batch.credit]].map(([label,val])=><div key={label} className="rounded-xl bg-white p-3"><p className="text-xs text-slate-500">{label}</p><b>{fmt(Number(val))}</b></div>)}</div>
   {session.invoice.installments?.length>0&&<label className="text-xs block font-bold">استحقاق فرق الأقساط عند زيادة الدين<input disabled={busy} type="date" className="mt-1 w-full p-2 border rounded-lg bg-white" value={date} onChange={e=>setDate(e.target.value)}/></label>}
   {cash&&<label className="flex items-center gap-2 text-xs font-bold"><input disabled={busy} type="checkbox" checked={creditSale} onChange={e=>setCreditSale(e.target.checked)}/>أوافق على تسجيل فرق الفاتورة النقدية مستحقاً آجلاً؛ يُقبض من تبويب تسديد.</label>}
   {batch.credit>0&&<div className="grid grid-cols-2 gap-2"><label className="text-xs font-bold">رد مبلغ فعلي (0 = رصيد للعميل)<input disabled={busy} type="number" min="0" max={batch.credit} step=".01" className="mt-1 w-full p-2 border rounded-lg bg-white" value={refund} onChange={e=>setRefund(e.target.value)}/></label><label className="text-xs font-bold">طريقة الرد<select disabled={busy} value={method} onChange={e=>setMethod(e.target.value)} className="mt-1 w-full p-2 border rounded-lg bg-white"><option>نقدي</option><option>تحويل</option><option>بطاقة</option></select></label></div>}
   {needReceipt&&<label className="flex items-start gap-2 rounded-lg bg-white p-3 text-sm"><input disabled={busy} className="mt-1" type="checkbox" checked={receipt} onChange={e=>setReceipt(e.target.checked)}/>أؤكد الاستلام الفعلي للبضاعة المرتجعة وتسليم البضاعة المضافة وفق الحالات المذكورة.</label>}
   <label className="block text-xs font-bold">ملاحظات التعديل<input disabled={busy} className="mt-1 w-full rounded-lg border p-2 bg-white" value={reason} onChange={e=>setReason(e.target.value)} placeholder="اختياري"/></label>
   <button type="button" onClick={()=>void approve()} disabled={!origin||busy||needReceipt&&!receipt||cash&&!creditSale||!refundValid} className="rounded-xl bg-blue-700 px-4 py-3 text-sm text-white font-bold disabled:opacity-40">{busy?"جارٍ الحفظ":"حفظ تعديل الفاتورة"}</button>
   </>}
  {error&&<p className="rounded-xl bg-rose-50 text-rose-800 text-sm p-2" role="alert">{error}</p>}
 </section>
}
