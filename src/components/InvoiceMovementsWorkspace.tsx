import InvoiceEdition from "./InvoiceEdition";
import {editions} from "../lib/invoiceEditions";
import {originalInvoice} from "../lib/invoiceViews";
import {useLegacyReturns} from "../hooks/useLegacyReturns";
import {invoiceHistory,type InvoiceHistoryEntry} from "../lib/invoiceViews";
import {useMemo,useState} from "react";
import {FileText,MoreVertical,Printer,Search,SlidersHorizontal,X} from "lucide-react";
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
 (r.origin==="correction"?"تصحيح الخصم":"تعديل الخصم") :r.origin==="correction"?({add:"تصحيح بند مفقود",increase:"تصحيح الكمية",return:"تصحيح الكمية",price:"تصحيح سعر أو خصم",credit:"تصحيح مبلغ"}[r.kind]):title[r.kind];
const panel="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm space-y-3";
const field="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm";
const primary="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40";
const neutral="rounded-xl border border-slate-200 bg-white p-2.5 text-sm font-bold text-slate-700 disabled:opacity-40";
const number=(v:number)=>v.toLocaleString("en-US",{maximumFractionDigits:2});
const quantityNumber=(v:number)=>v.toLocaleString("en-US",{maximumFractionDigits:8});
const signed=(v:number)=>(v>0?"+":"")+number(v);
const color=(v:number)=>v<0?"text-rose-700":v>0?"text-emerald-700":"text-slate-600";
const control="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 sm:px-3";
const menuItem="block w-full rounded-lg px-3 py-2 text-right text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const formatMoment=(at:string)=>{
 const d=new Date(at);
 if(!Number.isFinite(d.getTime()))return {date:at.slice(0,10),time:""};
 const date=[String(d.getDate()).padStart(2,"0"),String(d.getMonth()+1).padStart(2,"0"),d.getFullYear()].join("-");
 const time=new Intl.DateTimeFormat("ar-IQ-u-nu-latn",{hour:"numeric",minute:"2-digit",hour12:true}).format(d);
 return {date,time};
};
type Props={key?:string;invoice:Invoice;customers:Customer[];products:Product[];settings:SystemSettings;commit:(id:string,r:MovementRequest)=>Promise<MovementBatch>;openReturns:(recordId?:string)=>void};
export default function InvoiceMovementsWorkspace({invoice,customers,products,settings,commit,openReturns}:Props){
 const {currentUser}=useAuth();
 const [screen,setScreen]=useState<"history"|"detail">("history");
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[detail,setDetail]=useState<{batch:MovementBatch;step?:MovementResult}|null>(null),[filter,setFilter]=useState<"all"|"credit"|MovementStep["kind"]>("all"),[group,setGroup]=useState(false);
 const [selecting,setSelecting]=useState(false),[originFilter,setOriginFilter]=useState<"all"|"correction"|"customer">("customer"),[selected,setSelected]=useState<string[]>([]),[cancelPanel,setCancelPanel]=useState(false),[cancelReason,setCancelReason]=useState(""),[cancelId,setCancelId]=useState(""),[cancelExpected,setCancelExpected]=useState("");
 const [cancelReview,setCancelReview]=useState(false),[cancelAt,setCancelAt]=useState("");
 const movementTemplate=useMemo(()=>{try{return captureKind(settings,"invoiceMovements")}catch{return null}},[settings]);
 const base=getInvoiceLedgerTotals(invoice);
 const legacy=useLegacyReturns(currentUser?.uid);
 const records=invoiceHistory(invoice,legacy);
 const order=new Map<string,number>(),counts=new Map<string,number>();
 for(const r of records.filter(r=>!r.cancelled)){const k=entryTitle(r);const n=(counts.get(k)||0)+1;counts.set(k,n);order.set(r.id,n)}
 const [search,setSearch]=useState(""),[day,setDay]=useState(""),[actor,setActor]=useState("");
 const [searchOpen,setSearchOpen]=useState(false),[filtersOpen,setFiltersOpen]=useState(false),[menu,setMenu]=useState<string|null>(null);
 const active=records.filter(r=>!r.cancelled);
 const countsByOrigin={customer:active.filter(r=>r.origin!=="correction").length,correction:active.filter(r=>r.origin==="correction").length,all:active.length};
 const resetSelection=()=>{setSelected([]);setSelecting(false);setMenu(null)};
 const locked=cancelPanel||busy;
 const chooseOrigin=(next:typeof originFilter)=>{setOriginFilter(next);resetSelection()};
 const showDetail=(r:InvoiceHistoryEntry)=>{setMenu(null);if(r.detail){setDetail(r.detail);setScreen("detail");setMessage("")}else openReturns(r.id)};
 const selectOne=(r:InvoiceHistoryEntry)=>{setMenu(null);setSelecting(true);setSelected([r.id])};
 const versions=editions(invoice);
 const original=originalInvoice(invoice);
 const initial=versions[0];
 const historical=!!initial&&(initial.reversal||invoice.invoiceMovements?.[0]?.id!==initial.id||records.some(r=>!r.detail&&r.at<initial.at&&!r.cancelled));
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
 filtered.reverse(); // newest first; reverse stable ordering for steps in the same batch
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
 const printable=filtered.flatMap(r=>r.detail?[r.detail]:[]);
 return <div dir="rtl" style={{fontFamily:'"Noto Sans Arabic", sans-serif'}} className="mx-auto max-w-5xl min-w-0 space-y-3 p-2 sm:p-4" onKeyDown={e=>{if(e.key==="Escape")setMenu(null)}}>
  {message&&<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">{message}</p>}
  {screen==="history"&&<>
   <section className="grid grid-cols-3 gap-1 rounded-xl border border-blue-200 bg-blue-50 p-2 text-center">{[["قيمة الفاتورة الحالية",base.sales],["المسدّد",base.paid],["المتبقي",base.remaining],...(base.paid>base.sales?[["رصيد لصالح العميل",base.paid-base.sales]]:[])].map(([label,value])=><div key={label} className="min-w-0 p-1"><p className="text-[11px] text-slate-600">{label}</p><b className="text-sm">{number(Number(value))}</b></div>)}</section>

   <section aria-label="سجل الحركات" className="space-y-3">
   <div role="group" aria-label="نوع السجل" className="flex flex-nowrap items-stretch gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
    {([{id:"customer",label:"الحركات"},{id:"correction",label:"التصحيحات"},{id:"all",label:"الجميع"}] as const).map(({id,label})=><button type="button" key={id} aria-pressed={originFilter===id} disabled={locked} onClick={()=>chooseOrigin(id)} className={"min-w-0 flex-1 whitespace-nowrap rounded-lg px-1 py-2.5 text-center text-xs font-semibold sm:text-sm "+(originFilter===id?"bg-blue-600 text-white":"text-slate-600 hover:bg-white")}>{label} ({number(countsByOrigin[id])})</button>)}
   </div>
   <div className="relative rounded-xl border border-slate-200 bg-white px-1">
    <div role="toolbar" aria-label="أدوات السجل" className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] items-center gap-0 sm:flex sm:justify-start sm:gap-2">
     <button type="button" className={control} aria-expanded={searchOpen} disabled={locked} onClick={()=>{setSearchOpen(!searchOpen);setMenu(null)}}><Search size={15} aria-hidden="true"/>بحث{search&&<span className="h-1.5 w-1.5 rounded-full bg-slate-500"/>}</button>
     <button type="button" className={control} aria-expanded={filtersOpen} disabled={locked} onClick={()=>{setFiltersOpen(!filtersOpen);setMenu(null)}}><SlidersHorizontal size={15} aria-hidden="true"/>تصفية{(filter!=="all"||day||actor||group)&&<span className="h-1.5 w-1.5 rounded-full bg-slate-500"/>}</button>
     <button type="button" className={control} disabled={!filtered.length} onClick={()=>void print(printable,"print")}><Printer size={15} aria-hidden="true"/>طباعة</button>
     <button type="button" className={control} disabled={!filtered.length} onClick={()=>void print(printable,"pdf")}><FileText size={15} aria-hidden="true"/><span dir="ltr">PDF</span></button>
     <div className="relative"><button type="button" className={control+" !px-2"} aria-label="المزيد من أدوات السجل" aria-expanded={menu==="toolbar"} onClick={()=>setMenu(menu==="toolbar"?null:"toolbar")}><MoreVertical size={19}/></button>
     {menu==="toolbar"&&<div className="absolute left-0 top-full z-20 min-w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
      <button type="button" className={menuItem} disabled={!selectable.length||locked||selecting} onClick={()=>{setMenu(null);setSelecting(true)}}>تحديد للإلغاء</button>
      <button type="button" className={menuItem} disabled={locked} onClick={()=>{setSearch("");setDay("");setActor("");setFilter("all");setGroup(false);resetSelection()}}>مسح البحث والتصفية</button>
     </div>}</div>
    </div>
    {searchOpen&&<div className="flex items-center gap-2 border-t border-slate-100 px-2 pb-2"><input aria-label="البحث في السجل" type="search" placeholder="البضاعة أو رقم الإصدار" className={field} value={search} disabled={locked} onChange={e=>{setSearch(e.target.value);resetSelection()}}/><button className={control} aria-label="مسح البحث" disabled={locked} onClick={()=>{setSearch("");resetSelection();setSearchOpen(false)}}><X size={16}/></button></div>}
    {filtersOpen&&<div className="grid grid-cols-2 gap-2 border-t border-slate-100 p-2 sm:grid-cols-4">
     <label className="min-w-0 text-xs text-slate-600">التاريخ<input type="date" aria-label="تاريخ الحركة" value={day} disabled={locked} onChange={e=>{setDay(e.target.value);resetSelection()}} className="mt-1 w-full min-w-0 rounded-lg border border-slate-200 bg-white p-2 text-xs"/></label>
     <label className="min-w-0 text-xs text-slate-600">المستخدم<select className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs" aria-label="منفذ العملية" value={actor} disabled={locked} onChange={e=>{setActor(e.target.value);resetSelection()}}><option value="">جميع المستخدمين</option>{[...new Set(versions.map(e=>e.actor))].map(name=><option key={name}>{name}</option>)}</select></label>
     <label className="min-w-0 text-xs text-slate-600">نوع العملية<select aria-label="نوع العملية" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs" value={filter} disabled={locked} onChange={e=>{setFilter(e.target.value as typeof filter);resetSelection()}}><option value="all">جميع الأنواع</option>{Object.entries(title).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
     <label className="min-w-0 text-xs text-slate-600">الترتيب<select aria-label="ترتيب السجل" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs" value={group?"type":"date"} disabled={locked} onChange={e=>{setGroup(e.target.value==="type");resetSelection()}}><option value="date">الأحدث أولاً</option><option value="type">حسب النوع</option></select></label>
    </div>}
   </div>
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
   <div className="space-y-2">
    {filtered.map(r=>{
     const version=r.detail?.batch.editions?.find(e=>!e.reversal);
     const {date,time}=formatMoment(r.at);
     const lines:NonNullable<InvoiceHistoryEntry["lines"]>=r.lines?.length?r.lines:[{name:r.name,delta:r.delta,quantityBefore:r.detail?.step.invoiceQuantityBefore??r.detail?.step.quantityBefore,quantityAfter:r.detail?.step.invoiceQuantityAfter??r.detail?.step.quantityAfter}];
     return <article key={r.id} aria-label={entryTitle(r)+" · "+r.name} className="rounded-xl border border-slate-200 bg-white p-3 text-sm sm:p-4">
      <div className="flex items-center justify-between gap-2">
       <div className="flex min-w-0 items-center gap-2">
        {selecting&&r.canCancel&&<input type="checkbox" aria-label={"تحديد "+title[r.kind]+" "+r.name} disabled={locked} checked={selected.includes(r.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,r.id]:s.filter(id=>id!==r.id))}/>}
        <h4 className="font-semibold text-slate-900">{entryTitle(r)}</h4>
        {originFilter==="all"&&<span className="text-[10px] text-slate-500">{r.origin==="correction"?"تصحيح":"حركة"}</span>}
       </div>
       <div className="relative shrink-0"><button type="button" className="rounded-lg p-1 text-slate-500 hover:bg-slate-50" aria-label={"إجراءات "+entryTitle(r)+" "+r.name} aria-expanded={menu===r.id} onClick={()=>setMenu(menu===r.id?null:r.id)}><MoreVertical size={19}/></button>
        {menu===r.id&&<div className="absolute left-0 top-full z-20 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
         <button type="button" className={menuItem} onClick={()=>showDetail(r)}>{r.detail?"عرض التفاصيل":"عرض المستند"}</button>
         {r.detail&&<><button type="button" className={menuItem} onClick={()=>{setMenu(null);void print([r.detail!],"print",true)}}>طباعة المستند</button><button type="button" className={menuItem} onClick={()=>{setMenu(null);void print([r.detail!],"pdf",true)}}>تنزيل PDF</button></>}
         {r.canCancel&&<button type="button" disabled={locked} className={menuItem+" text-rose-700"} onClick={()=>selectOne(r)}>تحديد هذه الحركة للإلغاء</button>}
        </div>}</div>
      </div>
      <div className="mt-2 space-y-1.5">
       {lines.map((l,i)=><div key={i} className={i?"border-t border-slate-100 pt-1.5":""}>
        <div className="flex justify-between gap-2"><p className="min-w-0 break-words font-medium text-slate-700">{l.name}</p>{lines.length>1&&<span dir="ltr" className={"shrink-0 text-xs "+color(l.delta)}>{signed(l.delta)}</span>}</div>
        {r.kind==="price"&&r.detail?<p className="mt-1 text-xs text-slate-500">السعر السابق <bdi>{number(r.detail.step.unitPriceBefore)}</bdi> <span aria-hidden="true">←</span> الحالي <bdi>{number(r.detail.step.unitPriceAfter)}</bdi></p>:
         l.quantityBefore!=null&&l.quantityAfter!=null&&!l.financialOnly?<p className="mt-1 text-xs text-slate-500">الكمية السابقة <bdi>{quantityNumber(l.quantityBefore)}</bdi> <span aria-hidden="true">←</span> الحالية <bdi>{quantityNumber(l.quantityAfter)}</bdi></p>:
         l.quantity!=null?<p className="mt-1 text-xs text-slate-500">{l.financialOnly?"الكمية المرجعية":"الكمية المرتجعة"} <bdi>{quantityNumber(l.quantity)}</bdi></p>:null}
       </div>)}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
       <p className={"font-bold tabular-nums "+color(r.delta)}><bdi>{signed(r.delta)}</bdi> <span className="text-xs font-medium">{settings.currency}</span></p>
       <time dateTime={r.at} className="text-[11px] text-slate-500"><bdi>{date}</bdi>{time&&<> · <bdi>{time}</bdi></>}</time>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-1">
       <button className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={()=>showDetail(r)}>{r.detail?"عرض التفاصيل":"عرض المستند"}</button>
       {version&&<InvoiceEdition compact entry={version} invoice={invoice} settings={settings}/>}
      </div>
     </article>
    })}
    {!filtered.length&&<p className="rounded-xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-500">{active.length?"لا توجد حركات مطابقة.":"لا توجد حركات مسجلة لهذه الفاتورة."}</p>}
    {(versions.some(v=>v.reversal)||records.some(r=>r.cancelled))&&<details className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
     <summary className="cursor-pointer text-xs font-semibold text-slate-600">الحركات الملغاة والإصدارات المرتبطة ({number(records.filter(r=>r.cancelled).length)})</summary>
     {versions.filter(v=>v.reversal).reverse().map(v=><div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs" key={v.id}><div><b>إلغاء حركة · <bdi>{formatMoment(v.at).date}</bdi></b><p className="text-slate-600">{v.reason} · <bdi>{signed(v.after-v.before)}</bdi></p></div><InvoiceEdition compact entry={v} invoice={invoice} settings={settings}/></div>)}
     {records.filter(r=>r.cancelled).slice().reverse().map(r=><div key={r.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs"><span>{entryTitle(r)} · {r.name} · {r.cancelled?.reason}</span>{r.detail?.batch.editions?.[0]&&!r.detail.batch.editions[0].reversal&&<InvoiceEdition compact entry={r.detail.batch.editions[0]} invoice={invoice} settings={settings}/>}</div>)}
    </details>}
    {(original||initial)&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
     <b>{original?"الإصدار 1 · "+number(getInvoiceLedgerTotals(original).sales):"أقدم نسخة متاحة"}</b>
     <InvoiceEdition baseline original={original} entry={historical&&original?undefined:initial} invoice={invoice} settings={settings}/></div>}
   </div></section>
  </>}
  {screen==="detail"&&detail&&<section className={panel}><button className={neutral} onClick={()=>{setScreen("history");setDetail(null)}}>رجوع للسجل</button><h3 className="text-lg font-bold">{detail.step?entryTitle({kind:detail.step.kind,origin:detail.batch.origin} as InvoiceHistoryEntry):detail.batch.steps.length>1?"مجموعة حركات":"حركة الفاتورة"}</h3><p className="text-xs text-slate-500">{detail.step?.id||detail.batch.id} · {detail.batch.at.slice(0,10)} · {detail.batch.reason}</p>{(detail.step?[detail.step]:detail.batch.steps).map(r=><div className="rounded-xl border p-3 space-y-2" key={r.id}><b>{entryTitle({kind:r.kind,origin:detail.batch.origin} as InvoiceHistoryEntry)} · {r.name}{r.cancelled?" · ملغاة":""}</b>{r.cancelled&&<p className="rounded-lg bg-rose-50 p-2 text-xs">سبب الإلغاء: {r.cancelled.reason} · {r.cancelled.at.slice(0,10)}</p>}<div className="grid grid-cols-2 gap-2 text-sm"><p>الكمية قبل: {quantityNumber(r.invoiceQuantityBefore??r.quantityBefore)}</p><p>الكمية بعد: {quantityNumber(r.invoiceQuantityAfter??r.quantityAfter)}</p><p>السعر قبل: {number(r.unitPriceBefore)}</p><p>السعر بعد: {number(r.unitPriceAfter)}</p><p>قيمة الفاتورة قبل: {number(r.before)}</p><p>بعد: {number(r.after)}</p><p>فرق المبلغ: {signed(r.delta)}</p><p>المسدد: {number(r.paid)}</p><p>دخول المخزون: {number(r.stockIn)}</p><p>خروج المخزون: {number(r.stockOut)}</p></div>{r.invoiceQuantityBefore!==undefined&&<p className="text-xs text-slate-500">الكمية أعلاه تخص البند الموحّد؛ الجزء المتأثر بالحركة: {quantityNumber(r.quantityBefore)} ← {quantityNumber(r.quantityAfter)}</p>}{r.returnId&&!r.cancelled&&detail.batch.origin!=="correction"&&<button className={neutral} onClick={()=>openReturns(r.returnId)}>المستند المرتبط</button>} <button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"print",true)}>طباعة المستند</button> <button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"pdf",true)}>تنزيل PDF</button></div>)}<p className="text-sm">القيمة بعد المجموعة {number(detail.batch.after)} · المتبقي {number(detail.batch.remaining)} · الرصيد {number(detail.batch.credit)}</p></section>}
 </div>
}
