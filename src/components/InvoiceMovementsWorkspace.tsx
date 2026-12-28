import InvoiceEdition from "./InvoiceEdition";
import {editions} from "../lib/invoiceEditions";
import {originalInvoice} from "../lib/invoiceViews";
import {useLegacyReturns} from "../hooks/useLegacyReturns";
import {invoiceHistory,type InvoiceHistoryEntry} from "../lib/invoiceViews";
import {useMemo,useState} from "react";
import {History} from "lucide-react";
import type {Customer,Invoice,Product,SystemSettings} from "../types";
import {useAuth} from "../contexts/AuthContext";
import {applyInvoiceMovements,movementVersion,type MovementBatch,type MovementRequest,type MovementStep,type MovementResult} from "../lib/invoiceMovements";
import {getInvoiceLedgerTotals} from "../lib/debtLedgerSources";
import {captureKind,invoicePrintSettings} from "../studio/invoiceDesign";
import {invoiceMovementDocument,movementHistoryGroups,movementHistoryRows} from "../lib/templatePrintData";
import {preset,column,type Doc} from "../studio/model";
import {output} from "../studio/paint";
const title:Record<MovementStep["kind"]|"credit",string>={credit:"إشعار دائن",add:"إضافة بضاعة",increase:"زيادة كمية",return:"ترجيع بضاعة",price:"تعديل السعر والخصم"};
const entryTitle=(r:InvoiceHistoryEntry)=>r.kind==="price"&&r.detail?.step?.discount?
 (r.origin==="correction"?"تصحيح الخصم":"تعديل الخصم") :r.origin==="correction"?({add:"تصحيح بند مفقود",increase:"تصحيح زيادة كمية",return:"تصحيح نقص كمية",price:"تصحيح سعر أو خصم",credit:"تصحيح مبلغ"}[r.kind]):title[r.kind];
const panel="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm space-y-3";
const field="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm";
const primary="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40";
const neutral="rounded-xl border border-slate-200 bg-white p-2.5 text-sm font-bold text-slate-700 disabled:opacity-40";
const number=(v:number)=>v.toLocaleString("en-US",{maximumFractionDigits:2});
const signed=(v:number)=>(v>0?"+":"")+number(v);
const color=(v:number)=>v<0?"text-rose-700":v>0?"text-emerald-700":"text-slate-600";
type Props={key?:string;invoice:Invoice;customers:Customer[];products:Product[];settings:SystemSettings;commit:(id:string,r:MovementRequest)=>Promise<MovementBatch>;openReturns:(recordId?:string)=>void};
export default function InvoiceMovementsWorkspace({invoice,customers,products,settings,commit,openReturns}:Props){
 const {currentUser}=useAuth();
 const [screen,setScreen]=useState<"history"|"detail">("history");
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[detail,setDetail]=useState<{batch:MovementBatch;step?:MovementResult}|null>(null),[filter,setFilter]=useState<"all"|"credit"|MovementStep["kind"]>("all"),[group,setGroup]=useState(false);
 const [selecting,setSelecting]=useState(false),[originFilter,setOriginFilter]=useState<"all"|"correction"|"customer">("all"),[selected,setSelected]=useState<string[]>([]),[cancelPanel,setCancelPanel]=useState(false),[cancelReason,setCancelReason]=useState(""),[cancelId,setCancelId]=useState(""),[cancelExpected,setCancelExpected]=useState("");
 const [cancelReview,setCancelReview]=useState(false),[cancelAt,setCancelAt]=useState("");
 const movementTemplate=useMemo(()=>{try{return captureKind(settings,"invoiceMovements")}catch{return null}},[settings]);
 const base=getInvoiceLedgerTotals(invoice);
 const legacy=useLegacyReturns(currentUser?.uid);
 const records=invoiceHistory(invoice,legacy);
 const order=new Map<string,number>(),counts=new Map<string,number>();
 for(const r of records.filter(r=>!r.cancelled)){const k=entryTitle(r);const n=(counts.get(k)||0)+1;counts.set(k,n);order.set(r.id,n)}
 const [search,setSearch]=useState(""),[day,setDay]=useState(""),[actor,setActor]=useState("");
 const versions=editions(invoice);
 const original=originalInvoice(invoice);
 const initial=versions[0];
 const historical=!!initial&&(initial.reversal||invoice.invoiceMovements?.[0]?.id!==initial.id||records.some(r=>!r.detail&&r.at<initial.at&&!r.cancelled));
 const latest=versions.at(-1);
 const filtered=records.filter(r=>!r.cancelled&&(!actor||r.detail?.batch.editions?.some(e=>e.actor===actor&&!e.reversal))&&(!day||r.at.startsWith(day))&&(!search.trim()||[r.name,r.reason,entryTitle(r),r.detail?.batch.editions?.[0]?.number,...(r.lines||[]).map(l=>l.name)].join(" ").includes(search.trim()))&&(filter==="all"||r.kind===filter)&&(originFilter==="all"||(r.origin||"customer")===originFilter));
 const selectable=filtered.filter(r=>r.canCancel&&!r.cancelled);
 const cancelRequest:MovementRequest={id:cancelId,at:cancelAt,reason:cancelReason.trim()||"إلغاء حركة مسجلة بالخطأ",expected:cancelExpected,steps:[],cancelIds:selected};
 const cancelPreview=useMemo(()=>{
  if(!cancelPanel||!selected.length)return undefined;
  try{return {result:applyInvoiceMovements(invoice,products,cancelRequest),error:""}}
  catch(e){return {result:undefined,error:e instanceof Error?e.message:"تعذر معاينة الإلغاء."}}
 },[cancelPanel,selected,invoice,products,cancelReason,cancelId,cancelExpected,cancelAt]);
 const cancelBalance=cancelPreview?.result?getInvoiceLedgerTotals(cancelPreview.result.invoice):undefined;
 const beginCancel=()=>{setCancelId("CANCEL-"+crypto.randomUUID());setCancelAt(new Date().toISOString());setCancelExpected(movementVersion(invoice));setCancelReview(false);setCancelReason("");setCancelPanel(true);setMessage("");};
 const endCancel=()=>{setCancelPanel(false);setCancelReview(false);setSelected([])};
 const executeCancel=async()=>{if(busy||!cancelPreview?.result||!cancelReason.trim()||!cancelReview)return;setBusy(true);try{
  await commit(invoice.id,cancelRequest);endCancel();setScreen("history");setSelecting(false);setMessage("تم إلغاء الحركات المحددة وتحديث الفاتورة والمخزون والحساب.");
 }catch(e){setMessage(e instanceof Error?e.message:"تعذر الإلغاء.");setCancelReview(false)}finally{setBusy(false)}};
 if(group)filtered.sort((a,b)=>entryTitle(a).localeCompare(entryTitle(b),"ar"));
 const print=async(rows:{batch:MovementBatch;step:MovementResult}[],kind:"print"|"pdf",single=false)=>{
   if(!single&&(!filtered.length))return;
   const d:Doc=invoiceMovementDocument(invoice,rows,single,base);
   if(!single){
     d.rows=movementHistoryRows(filtered);
     d.tableGroups=movementHistoryGroups(filtered);
     d.date=filtered[0].at;
     d.totals![0]=["صافي الحركات",Math.round(filtered.reduce((sum,r)=>sum+r.delta,0)*100)/100];
   }
   const template=single?rows[0].batch.printSnapshot??movementTemplate:movementTemplate;
   const design=template?.design??preset("statement");
   // Preserve explicitly chosen column widths. Default movement report gives
   // descriptive names more breathing room than the numeric columns.
   const reportDesign={...design,blocks:design.blocks.map(b=>single&&b.type==="table"&&!Object.keys(b.columns).length?{...b,columns:{"2":{...column(),width:2.2,align:"right"},"1":{...column(),width:1.3},"0":{...column(),width:1.2}}}:b)};
   try{await output(reportDesign,d,template?invoicePrintSettings(template,settings):settings,kind)}catch(e){setMessage(String(e))}
 };
 const cards=new Map<string,InvoiceHistoryEntry[]>();
 for(const r of [...filtered].reverse()){
   const key=r.detail?.batch.id||r.id;
   cards.set(key,[...(cards.get(key)||[]),r]);
 }
 const printable=filtered.flatMap(r=>r.detail?[r.detail]:[]);
 return <div dir="rtl" className="mx-auto max-w-5xl min-w-0 space-y-3 p-2 sm:p-4">
  {message&&<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">{message}</p>}
  {screen==="history"&&<>
   <section className="grid grid-cols-3 gap-1 rounded-xl border border-blue-200 bg-blue-50 p-2 text-center">{[["قيمة الفاتورة الحالية",base.sales],["المسدّد",base.paid],["المتبقي",base.remaining],...(base.paid>base.sales?[["رصيد لصالح العميل",base.paid-base.sales]]:[])].map(([label,value])=><div key={label} className="min-w-0 p-1"><p className="text-[11px] text-slate-600">{label}</p><b className="text-sm">{number(Number(value))}</b></div>)}</section>

   <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold"><History className="inline ml-1" size={17}/>سجل الحركات</h3><div className="flex gap-1"><button className={neutral} disabled={!filtered.length} onClick={()=>void print(printable,"print")}>طباعة الكشف</button><button className={neutral} disabled={!filtered.length} onClick={()=>void print(printable,"pdf")}>PDF</button></div></div>
   <details><summary className="cursor-pointer text-sm font-bold text-blue-800">بحث وتصفية</summary>
   <div className="flex flex-wrap gap-2 py-2"><input type="search" placeholder="البضاعة أو رقم الإصدار" className={field} value={search} onChange={e=>setSearch(e.target.value)}/>
   <input type="date" aria-label="تاريخ الحركة" value={day} onChange={e=>setDay(e.target.value)} className={neutral}/>
   <select className={neutral} aria-label="منفذ العملية" value={actor} onChange={e=>setActor(e.target.value)}><option value="">جميع المستخدمين</option>{[...new Set(versions.map(e=>e.actor))].map(name=><option key={name}>{name}</option>)}</select></div>
   <div className="flex flex-wrap gap-2"><select aria-label="سبب التغيير" className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs" value={originFilter} disabled={cancelPanel||busy} onChange={e=>{setOriginFilter(e.target.value as typeof originFilter);setSelected([])}}><option value="all">كل التغييرات</option><option value="correction">تصحيح خطأ</option><option value="customer">حركة العميل</option></select><select className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs" value={filter} disabled={cancelPanel||busy} onChange={e=>{setFilter(e.target.value as typeof filter);setSelected([])}}><option value="all">جميع الأنواع</option>{Object.entries(title).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button className={neutral} onClick={()=>setGroup(!group)}>{group?"حسب النوع":"حسب التاريخ"}</button></div>
   </details>
   {selectable.length>0&&!selecting&&<button className={neutral} onClick={()=>setSelecting(true)}>تحديد للإلغاء</button>}
   {selecting&&selectable.length>0&&<div className="flex items-center justify-between flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 text-sm"><label className="flex items-center gap-2 font-bold"><input aria-label="تحديد كل الحركات المعروضة" type="checkbox" checked={selectable.every(r=>selected.includes(r.id))} disabled={cancelPanel||busy} onChange={e=>setSelected(e.target.checked?selectable.map(r=>r.id):[])}/> تحديد الكل</label><span className="text-xs text-slate-500">المحدد {selected.length} من {selectable.length}</span><button disabled={!selected.length||cancelPanel||busy} className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-rose-700 font-bold disabled:opacity-40" onClick={beginCancel}>إلغاء المحدد</button><button className={neutral} disabled={cancelPanel||busy} onClick={()=>{setSelecting(false);setSelected([])}}>إلغاء التحديد</button></div>}
   {cancelPanel&&<div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 space-y-3" role="region" aria-label="مراجعة إلغاء الحركات">
    <h3 className="font-bold text-amber-950">مراجعة إلغاء {selected.length} حركة</h3>
    <ul className="text-sm bg-white rounded-xl p-2 space-y-1">{records.filter(r=>selected.includes(r.id)).map(r=><li key={r.id}>{entryTitle(r)} {order.get(r.id)} · {r.name} · {signed(r.delta)}</li>)}</ul>
    <p className="text-xs text-amber-900">الإلغاء يعكس أثر الحركة ويحفظ توثيقها. الحركات الأخرى والتسديدات الفعلية تبقى محفوظة.</p>
    {cancelPreview?.error?<p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">{cancelPreview.error}</p>:cancelBalance&&<><div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">{[["قيمة الفاتورة قبل",base.sales],["بعد الإلغاء",cancelBalance.sales],["المسدد (ثابت)",cancelBalance.paid],["المتبقي قبل",base.remaining],["المتبقي بعد",cancelBalance.remaining],["رصيد العميل بعد",Math.max(0,cancelBalance.paid-cancelBalance.sales)]].map(([label,value])=><div className="rounded-xl bg-white p-2" key={label}><p className="text-xs text-slate-500">{label}</p><b>{number(Number(value))}</b></div>)}</div><div className="bg-white rounded-xl p-2 text-xs"><b>تغيّر المخزون</b>{cancelPreview?.result?.products.length?cancelPreview.result.products.map(p=><p key={p.id}>{p.name}: {signed(p.quantity-(products.find(x=>x.id===p.id)?.quantity||0))}</p>):<p>لا تغيير في الكمية المخزنية.</p>}</div></>}
    <label className="block text-xs font-bold">سبب الإلغاء<input className={field} value={cancelReason} disabled={busy||cancelReview} onChange={e=>setCancelReason(e.target.value)} placeholder="مثلاً: تسجيل مكرر بالخطأ"/></label>
    {cancelReview&&<p className="text-xs font-bold text-rose-800">تُحفظ نسخة جديدة بعد عكس الأثر مع الاحتفاظ بالإصدارات السابقة.</p>}
    <div className="flex flex-wrap gap-2"><button className={neutral} disabled={busy} onClick={endCancel}>رجوع</button>{cancelReview?<button className="rounded-xl bg-rose-700 px-4 py-2 text-white font-bold disabled:opacity-40" disabled={busy||!cancelPreview?.result} onClick={()=>void executeCancel()}>{busy?"جارٍ الحفظ":"تأكيد الإلغاء"}</button>:<button className={primary} disabled={!cancelPreview?.result||!cancelReason.trim()||busy} onClick={()=>setCancelReview(true)}>مراجعة وتأكيد</button>}</div>
   </div>}
   {versions.filter(v=>v.reversal).reverse().map(v=><article className="space-y-2 rounded-xl border border-amber-200 p-3 text-sm" key={v.id}>
    <b>إلغاء حركة · {v.at.slice(0,10)}</b><p>{v.reason} · {signed(v.after-v.before)}</p>
    <InvoiceEdition entry={v} invoice={invoice} settings={settings}/></article>)}
   <div className="space-y-3">{Array.from(cards,([key,rows])=>{
    const batch=rows[0].detail?.batch;
    const version=batch?.editions?.find(e=>!e.reversal);
    return <section key={key} className="rounded-2xl border border-blue-100 bg-white p-3 shadow-sm">
    {rows.length>1&&<b className="text-sm">حركات متعددة ({rows.length})</b>}
    {rows.map(r=>
     <article key={r.id} className="py-3 text-sm">
       <div className="flex justify-between gap-2">
         <div className="flex items-center gap-2">{selecting&&r.canCancel&&<input type="checkbox" aria-label={"تحديد "+title[r.kind]+" "+r.name} disabled={cancelPanel||busy} checked={selected.includes(r.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,r.id]:s.filter(id=>id!==r.id))}/>}<div><b>{entryTitle(r)} {order.get(r.id)}</b><span className={"block text-[11px] mt-0.5 "+(r.origin==="correction"?"text-amber-700":"text-blue-700")}>{r.origin==="correction"?"تصحيح خطأ":"حركة العميل"}</span></div></div><b dir="ltr" className={color(r.delta)}>{signed(r.delta)}</b>
       </div>
       {r.lines?.length?<ul className="my-1 divide-y divide-slate-100 rounded-lg bg-slate-50 px-2">{r.lines.map((l,i)=><li key={i} className="flex items-center justify-between gap-2 py-1.5"><span className="min-w-0 break-words">{l.name}{l.quantity!=null?" × "+l.quantity:""}</span>{r.lines!.length>1&&<span className="shrink-0 text-xs" dir="ltr">{signed(l.delta)}</span>}</li>)}</ul>:<p className="my-1 break-words">{r.name}</p>}

       <div className="flex justify-between items-center gap-2 text-xs text-slate-500">
         <time>{r.at.slice(0,10)}</time>
         {r.detail?<button className="p-2 text-blue-700 font-bold" onClick={()=>{setDetail(r.detail!);setScreen("detail");setMessage("")}}>عرض التفاصيل</button>:
           <button className="p-2 text-blue-700 font-bold" onClick={()=>openReturns(r.id)}>عرض المستند</button> }
       </div>
     </article>)}
     {version&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 p-2 text-xs">
     <div>{version.id===latest?.id&&<span className="block font-bold text-emerald-700">أحدث إصدار محفوظ</span>}<b>المجموع بعد الحفظ {number(version.after)} {settings.currency}</b><p>{version.actor} · {new Date(version.at).toLocaleString("ar-IQ-u-nu-latn")}</p></div>
     <InvoiceEdition entry={version} invoice={invoice} settings={settings}/></div>}
     </section>})}
     {records.some(r=>r.cancelled)&&<details className="rounded-xl border p-3"><summary>الحركات الملغاة</summary>{records.filter(r=>r.cancelled).map(r=><div key={r.id} className="space-y-1 border-b py-2 text-sm">{entryTitle(r)} · {r.name} · {r.cancelled?.reason}
     {r.detail?.batch.editions?.[0]&&!r.detail.batch.editions[0].reversal&&<InvoiceEdition entry={r.detail.batch.editions[0]} invoice={invoice} settings={settings}/>}</div>)}</details>}
     {(original||initial)&&<section className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-slate-50 p-3 text-sm">
     <b>{original?"الإصدار 1 · "+number(getInvoiceLedgerTotals(original).sales):"أقدم نسخة متاحة"}</b>
     <InvoiceEdition baseline original={original} entry={historical&&original?undefined:initial} invoice={invoice} settings={settings}/></section>}
     {!filtered.length&&records.some(r=>!r.cancelled)&&<p className="p-6 text-center text-sm text-slate-500">لا توجد حركات مطابقة.</p>}
   </div></section>
  </>}
  {screen==="detail"&&detail&&<section className={panel}><button className={neutral} onClick={()=>{setScreen("history");setDetail(null)}}>رجوع للسجل</button><h3 className="text-lg font-bold">{detail.step?entryTitle({kind:detail.step.kind,origin:detail.batch.origin} as InvoiceHistoryEntry):detail.batch.steps.length>1?"مجموعة حركات":"حركة الفاتورة"}</h3><p className="text-xs text-slate-500">{detail.step?.id||detail.batch.id} · {detail.batch.at.slice(0,10)} · {detail.batch.reason}</p>{(detail.step?[detail.step]:detail.batch.steps).map(r=><div className="rounded-xl border p-3 space-y-2" key={r.id}><b>{entryTitle({kind:r.kind,origin:detail.batch.origin} as InvoiceHistoryEntry)} · {r.name}{r.cancelled?" · ملغاة":""}</b>{r.cancelled&&<p className="rounded-lg bg-rose-50 p-2 text-xs">سبب الإلغاء: {r.cancelled.reason} · {r.cancelled.at.slice(0,10)}</p>}<div className="grid grid-cols-2 gap-2 text-sm"><p>الكمية قبل: {number(r.quantityBefore)}</p><p>الكمية بعد: {number(r.quantityAfter)}</p><p>السعر قبل: {number(r.unitPriceBefore)}</p><p>السعر بعد: {number(r.unitPriceAfter)}</p><p>قيمة الفاتورة قبل: {number(r.before)}</p><p>بعد: {number(r.after)}</p><p>فرق المبلغ: {signed(r.delta)}</p><p>المسدد: {number(r.paid)}</p><p>دخول المخزون: {number(r.stockIn)}</p><p>خروج المخزون: {number(r.stockOut)}</p></div>{r.returnId&&!r.cancelled&&detail.batch.origin!=="correction"&&<button className={neutral} onClick={()=>openReturns(r.returnId)}>المستند المرتبط</button>} <button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"print",true)}>طباعة المستند</button> <button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"pdf",true)}>تنزيل PDF</button></div>)}<p className="text-sm">القيمة بعد المجموعة {number(detail.batch.after)} · المتبقي {number(detail.batch.remaining)} · الرصيد {number(detail.batch.credit)}</p></section>}
 </div>
}
