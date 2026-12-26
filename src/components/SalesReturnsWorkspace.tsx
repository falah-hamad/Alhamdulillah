import type {Stamp} from "../lib/pos";
import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,Check,FileText,RotateCcw,Search,PackageCheck,Wallet} from "lucide-react";
import {collection,onSnapshot} from "firebase/firestore";
import {useAuth} from "../contexts/AuthContext";
import {db} from "../lib/firebase";
import type {Invoice,SystemSettings} from "../types";
import {availableReturnQuantity,availableStockReturnQuantity,availableCredit,canApplyCredit,customerReturnCredit,previewSalesReturn,returnedQuantity,returnGoods,returnUnavailable,returnVersion,type ReturnDisposition,type ReturnLineInput,type SalesReturnRecord,type SalesReturnRequest,type ReturnCreditRequest,type ReturnCreditSettlement} from "../lib/salesReturns";
import {captureKind,type InvoicePrintSnapshot} from "../studio/invoiceDesign";
import {salesReturnDocument,templateDocuments,type SalesPrintRecord} from "../lib/templatePrintData";
import BoundDocument from "../studio/BoundDocument";
import {exportElementToPDF,printElement} from "../utils/printUtils";

const labels:Record<ReturnDisposition,string>={restock:"سليمة · إعادة للمخزون",damaged:"تالفة · استلام وإتلاف", "credit-only":"تعويض دون استلام","legacy-untracked":"مرتجع قديم · دون تعديل المخزون"};
const panel="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3";
const field="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm";
const btn="rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-40";
type ReturnDraft={id:string;invoiceId:string;reason:string;values:Record<string,{quantity:string;disposition:ReturnDisposition}>;noteAmount:string;refundMode:"credit"|"full"|"split";refundInput:string;method:string;at:string};
type Legacy=SalesPrintRecord & {invoiceId?:string;printSnapshot?:InvoicePrintSnapshot|null};
export default function SalesReturnsWorkspace({invoices,settings,initialInvoiceId,commit,settleCredit,openInvoice,openPos,financialOnly=false,posContext}:{key?:string;financialOnly?:boolean;posContext?:{stamp:()=>Stamp;walkInIds:string[]};invoices:Invoice[];settings:SystemSettings;initialInvoiceId?:string;commit:(invoiceId:string,request:SalesReturnRequest)=>Promise<SalesReturnRecord>;settleCredit:(id:string,request:ReturnCreditRequest)=>Promise<ReturnCreditSettlement>;openInvoice:(customerId:string,invoiceId:string)=>void;openPos:()=>void}){
 const {currentUser}=useAuth();const uid=currentUser?.uid;
 const [id,setId]=useState(initialInvoiceId||"");
 const [query,setQuery]=useState("");
 const [values,setValues]=useState<Record<string,{quantity:string;disposition:ReturnDisposition}>>({});
 const [reason,setReason]=useState("");
 const [noteAmount,setNoteAmount]=useState("");
 const [refundMode,setRefundMode]=useState<"credit"|"full"|"split">("credit");
 const [refundInput,setRefundInput]=useState("");
 const [method,setMethod]=useState("نقدي");
 const [review,setReview]=useState<SalesReturnRequest|null>(null);
 const [detail,setDetail]=useState<SalesReturnRecord|null>(null);
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);const locked=useRef(false);
 const draftKey="master-return-draft-"+(uid||"guest")+"-"+(posContext?"pos":financialOnly?"credit":"sales");
 const [draft,setDraft]=useState<ReturnDraft|null>(null);
 const [draftId,setDraftId]=useState("");
 useEffect(()=>{try{setDraft(JSON.parse(localStorage.getItem(draftKey)||"null"));}catch{setDraft(null)}},[draftKey]);
 const [legacy,setLegacy]=useState<Legacy[]>([]);
 const [creditMode,setCreditMode]=useState<"apply"|"refund">("apply");
 const [creditTarget,setCreditTarget]=useState("");
 const [creditValue,setCreditValue]=useState("");
 const [creditMethod,setCreditMethod]=useState("نقدي");
 const [creditReview,setCreditReview]=useState<ReturnCreditRequest|null>(null);
 const [legacyDetail,setLegacyDetail]=useState<Legacy|null>(null);
 const [listQuery,setListQuery]=useState("");
 const [from,setFrom]=useState("");const [to,setTo]=useState("");
 const invoice=invoices.find(i=>i.id===id);
 const walkIn=!!invoice&&!!posContext?.walkInIds.includes(invoice.customerId);
 const design=useMemo(()=>captureKind(settings,"salesReturns"),[settings]);
 useEffect(()=>{
   const key="master-sales-records-"+(uid||"guest");
   try{setLegacy((JSON.parse(localStorage.getItem(key)||"[]") as Legacy[]).filter(r=>r.kind==="return"));}catch{setLegacy([])}
   if(!uid)return;
   return onSnapshot(collection(db,"users",uid,"salesOperations"),snap=>{if(!snap.metadata.hasPendingWrites)setLegacy(snap.docs.map(d=>d.data() as Legacy).filter(r=>r.kind==="return"));},()=>{});
 },[uid]);
 const lines:ReturnLineInput[]=(Object.entries(values) as [string,{quantity:string;disposition:ReturnDisposition}][]).filter(([,v])=>v.quantity.trim()!==""&&Number(v.quantity)!==0).map(([lineId,v])=>({lineId,quantity:Number(v.quantity),disposition:v.disposition}));
 let preview:ReturnType<typeof previewSalesReturn>|undefined,problem="";
 if(invoice&&(financialOnly?noteAmount.trim()!=="":lines.length)){try{preview=previewSalesReturn(invoice,financialOnly?[]:lines,financialOnly?Number(noteAmount):undefined,!!posContext)}catch(e){problem=e instanceof Error?e.message:"راجع الكميات."}}
 const refund=walkIn?preview?.entitlement||0:refundMode==="full"?preview?.entitlement||0:refundMode==="split"?Number(refundInput):0;
 const validRefund=!!preview&&Number.isFinite(refund)&&refund>=0&&refund<=preview.entitlement&&Math.round(refund*100)/100===refund;
 const fmt=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2})+" "+settings.currency;
 const records=invoices.flatMap(i=>i.salesReturns||[]).sort((a,b)=>b.at.localeCompare(a.at));
 const viewRecords=records.filter(r=>!!invoices.find(i=>i.id===r.invoiceId)?.pos===!!posContext).filter(r=>financialOnly?r.kind==="credit-note":r.kind!=="credit-note");
 const history=viewRecords.filter(r=>(!from||r.at.slice(0,10)>=from)&&(!to||r.at.slice(0,10)<=to)&&(r.customerName+" "+r.invoiceNumber+" "+r.id+" "+r.reason).toLowerCase().includes(listQuery.toLowerCase().trim()));
 const choose=(next:string)=>{setDraftId("");setId(next);setValues({});setReason("");setNoteAmount("");setReview(null);setMessage("");setRefundMode("credit");setRefundInput("")};
 const saveDraft=()=>{
   if(!invoice||busy)return;
   const next:ReturnDraft={id:draftId||(financialOnly?"CN-":"RET-")+crypto.randomUUID(),invoiceId:invoice.id,reason,values,noteAmount,refundMode,refundInput,method,at:new Date().toISOString()};
   try{localStorage.setItem(draftKey,JSON.stringify(next));setDraft(next);setDraftId(next.id);setMessage("حُفظت المسودة على هذا الجهاز فقط؛ لا أثر محاسبياً أو مخزنياً حتى الاعتماد.");}catch{setMessage("تعذر حفظ المسودة على الجهاز.")}
 };
 const openDraft=()=>{
   if(!draft)return;
   const already=invoices.flatMap(i=>i.salesReturns||[]).find(r=>r.id===draft.id);
   if(already){setDetail(already);localStorage.removeItem(draftKey);setDraft(null);return;}
   setDraftId(draft.id);setId(draft.invoiceId);setReason(draft.reason);setValues(draft.values);setNoteAmount(draft.noteAmount||"");setRefundMode(draft.refundMode);setRefundInput(draft.refundInput);setMethod(draft.method);setReview(null);setMessage("راجع البيانات الحالية قبل الاعتماد.");
 };
 const startReview=()=>{
   if(!invoice||!preview||!validRefund||!reason.trim())return;
   const opId=draftId||(financialOnly?"CN-":"RET-")+crypto.randomUUID(),at=new Date().toISOString();
   const next:ReturnDraft={id:opId,invoiceId:invoice.id,reason,values,noteAmount,refundMode,refundInput,method,at};
   try{localStorage.setItem(draftKey,JSON.stringify(next));setDraft(next);setDraftId(opId);}catch{setMessage("تعذر حفظ مسودة المراجعة؛ حرّر مساحة على الجهاز ثم حاول ثانية.");return;}
   setReview({id:opId,at,reason,lines:financialOnly?[]:lines,...(financialOnly?{creditOnlyAmount:Number(noteAmount)}:{}),refundAmount:refund,method:refund?method:"",expected:returnVersion(invoice),printSnapshot:design,...(posContext?{posStamp:posContext.stamp()}: {})});
 };
 const approve=async()=>{
   if(!invoice||!review||locked.current)return;
   locked.current=true;setBusy(true);setMessage("");
   try {if(review.posStamp&&posContext&&posContext.stamp().session!==review.posStamp.session)throw Error("تغيرت جلسة نقطة البيع. أعد المراجعة.");const result=await commit(invoice.id,review);setDetail(result);if(draft?.id===review.id){try{localStorage.removeItem(draftKey);setDraft(null)}catch{}}setDraftId("");setReview(null);setValues({});setReason("");setNoteAmount("");setRefundMode("credit");setRefundInput("");}
   catch(e){setMessage(e instanceof Error?e.message:"تعذر اعتماد المرتجع. لم يُؤكد الحفظ؛ راجع الاتصال وحاول بنفس العملية.");}
   finally{setBusy(false);locked.current=false}
 };
 const metric=(title:string,value:number,color="text-slate-900")=><div className="min-w-0 rounded-xl bg-white/80 p-2"><span className="block text-xs text-slate-600">{title}</span><b className={"block break-words text-base "+color}>{fmt(value)}</b></div>;
 const opened=detail||legacyDetail;
 if(opened){
   const currentRecord=records.find(r=>r.id===detail?.id);
   const r=currentRecord&&(currentRecord.creditSettlements?.length||0)>=(detail?.creditSettlements?.length||0)?currentRecord:detail,old=legacyDetail;
   const source=r&&invoices.find(i=>i.id===r.invoiceId);
   const targets=source?invoices.filter(i=>canApplyCredit(source,i)):[];
   const outstanding=r?availableCredit(r):0;
   async function approveCredit(){
     if(!r||!creditReview||locked.current)return;
     locked.current=true;setBusy(true);setMessage("");
     try{
       if(creditReview.posStamp&&posContext&&posContext.stamp().session!==creditReview.posStamp.session)throw Error("تغيرت جلسة نقطة البيع. أعد المراجعة.");
       const event=await settleCredit(r.invoiceId,creditReview);
       setDetail({...r,creditSettlements:[...(r.creditSettlements||[]).filter(e=>e.id!==event.id),event]});
       setCreditReview(null);setCreditValue("");setCreditTarget("");
     }catch(e){setMessage(e instanceof Error?e.message:"تعذر تأكيد التسوية. راجع الاتصال وحاول مجدداً بنفس العملية.")}
     finally{locked.current=false;setBusy(false)}
   }
   const doc=r?salesReturnDocument(r):templateDocuments("salesReturns",{records:old?[old]:[],invoices:[],customers:[],products:[],suppliers:[],receipts:[],entries:[],accounts:[],appointments:[]})[0];
   const snapshot=r?r.printSnapshot:old?.printSnapshot;
   return <main dir="rtl" className="mx-auto max-w-5xl space-y-4 text-slate-800">
     <button className="flex items-center gap-2 font-bold text-blue-700" onClick={()=>{setDetail(null);setLegacyDetail(null);setCreditReview(null);setCreditValue("");setCreditTarget("");setMessage("")}}><ArrowRight size={18}/> {financialOnly?"العودة إلى الإشعارات الدائنة":"العودة إلى المرتجعات"}</button>
     <section id="master-return-print" className={panel}>
       <div className="flex flex-wrap items-center justify-between gap-2"><div><h1 className="text-xl font-extrabold text-slate-900">{r?.kind==="credit-note"?"إشعار دائن":"فاتورة مرتجعة"}</h1><p className="text-sm text-slate-500">{settings.companyName||""}</p></div><span className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">معتمد</span></div>
       <div className="grid grid-cols-2 gap-3 text-sm"><div>العميل <b className="block">{doc.party}</b></div><div>التاريخ <b className="block">{doc.date?.slice(0,10)}</b></div><div>الفاتورة الأصلية <b className="block" dir="ltr">{r?.invoiceNumber||old?.invoiceId||"—"}</b></div><div>رقم المرتجع <b className="block break-all" dir="ltr">{opened.id}</b></div></div>
       <div className="overflow-x-auto"><table className="w-full text-xs sm:text-sm"><thead className="bg-slate-100">{<tr>{doc.headers.map(h=><th key={h} className="p-1 text-right break-words">{h}</th>)}</tr>}</thead><tbody>{doc.rows.map((row,i)=><tr key={i} className="border-b">{row.map((c,j)=><td key={j} className="p-1 break-words">{typeof c==="number"?c.toLocaleString("en-US",{maximumFractionDigits:2}):c}</td>)}</tr>)}</tbody></table></div>
       {r&&<div className="grid grid-cols-2 gap-2 rounded-xl bg-blue-50 p-2 sm:grid-cols-3">{metric("قيمة المرتجع",r.amount)}{metric("خُصم من الدين",r.debtApplied)}{metric("المتبقي بعد المرتجع",r.after)}{metric("المبلغ المردود فعلياً",r.refundAmount)}{metric("رصيد دائن ناشئ",r.creditAmount,"text-emerald-700")}{metric("الخصم المسترجع",r.discount)}</div>}
       {!r&&doc.totals?.map(([t,n])=><p key={t}>{t}: {n}</p>)}
       {r?.installmentAllocations?.length?<div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1"><b>تسوية الأقساط دون تغيير مبالغها الأصلية</b>{r.installmentAllocations.map(a=><p key={a.installmentId}>قسط {((source?.installments||[]).findIndex(i=>i.id===a.installmentId)+1)||a.installmentId}: {fmt(a.amount)}</p>)}</div>:null}
       <p className="text-sm">{doc.note}</p>{r?.refundAmount? <p className="text-sm">طريقة رد المبلغ: {r.method}</p>:null}
       {r&&<p className="text-xs text-slate-500">مستند مستقل مرتبط بمرجع الفاتورة. التسديدات السابقة محفوظة.</p>}
     </section>
     {snapshot?<BoundDocument snapshot={snapshot} doc={doc} settings={settings}/>:<div className="flex flex-wrap gap-2"><button className={btn} onClick={()=>void printElement("master-return-print",{title:opened.id}).catch(e=>setMessage(String(e)))}>طباعة</button><button className="rounded-xl border p-3 font-bold" onClick={()=>void exportElementToPDF("master-return-print",{filename:opened.id}).catch(e=>setMessage(String(e)))}>تنزيل PDF</button></div>}
     {r&&source?.salesReturnBase&&<details className={panel}><summary className="cursor-pointer font-extrabold text-blue-900">بيانات الفاتورة قبل أول مرتجع موثّق بالنظام الجديد</summary><p className="text-xs text-slate-500">نسخة محفوظة عند أول عملية وفق البيانات التي كانت موجودة آنذاك.</p><div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2">{metric("قيمة الفاتورة قبل المرتجع",source.salesReturnBase.total)}{metric("المسدد قبل المرتجع",source.salesReturnBase.paid)}</div>{source.salesReturnBase.items.filter(i=>!i.isPaymentRow&&!i.isSeparator&&!i.isRemainingRow).map(i=><p key={i.id} className="flex justify-between gap-2 border-b pb-1 text-sm"><span>{i.details} · {i.quantity}</span><b>{fmt(i.total)}</b></p>)}</details>}
     {r&&r.creditAmount>0&&<section className={panel}><h2 className="font-extrabold text-emerald-800">إدارة الرصيد الدائن</h2><div className="grid grid-cols-2 gap-2 rounded-xl bg-emerald-50 p-3">{metric("الرصيد الأصلي",r.creditAmount)}{metric("الرصيد المتاح",outstanding,"text-emerald-700")}</div>
       {(r.creditSettlements||[]).map(e=><div key={e.id} className="rounded-xl border p-3 text-sm"><b>{e.kind==="apply"?"تخصيص للفاتورة "+e.targetInvoiceNumber:"رد مبلغ · "+e.method}</b><p>{fmt(e.amount)} · {e.at.slice(0,10)}</p></div>)}
       {outstanding>0&&source&&<div className="space-y-2">
         <label className="block text-sm font-bold">إجراء التسوية<select aria-label="إجراء التسوية" className={field} value={creditMode} disabled={!!creditReview||busy} onChange={e=>{setCreditMode(e.target.value as typeof creditMode);setCreditTarget("");setCreditValue("")}}><option value="apply">تسديد فاتورة أخرى من الرصيد</option><option value="refund">رد المبلغ للعميل</option></select></label>
         {creditMode==="apply"?<label className="block text-sm font-bold">الفاتورة المستفيدة<select aria-label="الفاتورة المستفيدة" className={field} value={creditTarget} disabled={!!creditReview||busy} onChange={e=>setCreditTarget(e.target.value)}><option value="">اختر فاتورة غير مسددة للعميل نفسه</option>{targets.map(t=><option key={t.id} value={t.id}>{t.invoiceNumber}</option>)}</select></label>:<label className="block text-sm font-bold">طريقة الرد الفعلي<select aria-label="طريقة الرد الفعلي" className={field} value={creditMethod} disabled={!!creditReview||busy} onChange={e=>setCreditMethod(e.target.value)}>{["نقدي","تحويل بنكي","بطاقة","شيك","أخرى"].map(m=><option key={m}>{m}</option>)}</select></label>}
         <label className="block text-sm font-bold">المبلغ<input aria-label="المبلغ" className={field} type="number" min=".01" max={outstanding} step=".01" value={creditValue} disabled={!!creditReview||busy} onChange={e=>setCreditValue(e.target.value)}/></label>
         {!creditReview?<button className={btn} disabled={!Number.isFinite(Number(creditValue))||Number(creditValue)<=0||Number(creditValue)>outstanding||(creditMode==="apply"&&!targets.some(t=>t.id===creditTarget))} onClick={()=>setCreditReview({id:"RC-"+crypto.randomUUID(),at:new Date().toISOString(),returnId:r.id,kind:creditMode,amount:Number(creditValue),...(creditMode==="apply"?{targetInvoiceId:creditTarget}:{method:creditMethod,...(posContext?{posStamp:posContext.stamp()}: {})})})}>مراجعة التسوية</button>:<div className="rounded-xl bg-blue-50 p-3"><p className="text-sm">{creditReview.kind==="refund"?"أكد فقط إذا رددت المبلغ فعلياً للعميل.":"سيتم تخصيص الرصيد للفاتورة المختارة دون تسجيل قبض نقدي."}</p><div className="flex gap-2 mt-2"><button className={btn} disabled={busy} onClick={()=>void approveCredit()}>تأكيد {fmt(creditReview.amount)}</button><button className="rounded-xl border bg-white p-3" disabled={busy} onClick={()=>setCreditReview(null)}>إلغاء</button></div></div>}
       </div>}
     </section>}
     {r&&invoices.some(i=>i.id===r.invoiceId)&&<button className="rounded-xl border p-3 font-bold text-blue-800" onClick={()=>openInvoice(r.customerId,r.invoiceId)}>فتح حساب الفاتورة</button>}
     {message&&<p role="alert" className="rounded-lg bg-amber-50 p-3">{message}</p>}
   </main>
 }
 return <main dir="rtl" className="mx-auto max-w-5xl space-y-4 text-slate-800">
   <header className="flex items-center justify-between gap-2"><div><h1 className="text-xl font-extrabold">{financialOnly?"الإشعارات الدائنة":"الفواتير المرتجعة"}</h1><p className="text-xs text-slate-500">{financialOnly?"تسويات مالية وخصومات دون حركة مخزون":"إرجاع البضاعة وتسوية حساب العميل من مكان واحد"}</p></div><RotateCcw className="text-blue-700" size={25}/></header>
   <section className="grid grid-cols-2 gap-2 rounded-2xl bg-blue-50 p-3 sm:grid-cols-4"><div className="rounded-xl bg-white/80 p-2"><span className="block text-xs text-slate-600">{financialOnly?"الإشعارات المعتمدة":"المرتجعات المعتمدة"}</span><b>{viewRecords.length}</b></div>{metric(financialOnly?"قيمة الإشعارات":"صافي المرتجعات",viewRecords.reduce((n,r)=>n+r.amount,0))}{metric("المبالغ المردودة",viewRecords.reduce((n,r)=>n+r.refundAmount+(r.creditSettlements||[]).filter(e=>e.kind==="refund").reduce((s,e)=>s+e.amount,0),0))}{metric("الأرصدة الدائنة المتاحة",viewRecords.reduce((n,r)=>n+availableCredit(r),0),"text-emerald-700")}</section>
   {!financialOnly&&!posContext&&<button className="rounded-xl border border-slate-200 bg-white p-3 font-bold text-blue-800" onClick={openPos}>مرتجعات واستبدال نقاط البيع</button>}
   {draft&&<section className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2"><b className="text-sm">مسودة محلية محفوظة · {draft.at.slice(0,10)}</b><p className="text-xs">لم تُعتمد ولم تؤثر على الرصيد أو المخزون.</p><div className="flex gap-2"><button className="rounded-lg bg-white border px-3 py-2 text-sm font-bold" disabled={busy||!!review} onClick={openDraft}>متابعة المسودة</button><button className="rounded-lg bg-white border p-2 text-xs" disabled={busy||!!review} onClick={()=>{localStorage.removeItem(draftKey);setDraft(null);setDraftId("")}}>حذف المسودة</button></div></section>}
   <section className={panel}>
     <h2 className="font-extrabold text-blue-900">١. اختيار الفاتورة الأصلية</h2>
     <label className="block text-sm font-bold">بحث بالعميل أو رقم الفاتورة<input className={field} placeholder="اسم العميل / رقم الفاتورة" value={query} onChange={e=>setQuery(e.target.value)} disabled={busy||!!review}/></label>
     <label className="block text-sm font-bold">فاتورة البيع<select aria-label="فاتورة البيع" className={field} value={id} onChange={e=>choose(e.target.value)} disabled={busy||!!review}><option value="">اختر فاتورة</option>{invoices.filter(i=>!i.isDeleted&&!!i.pos===!!posContext&&(i.id===id||((i.customerName+" "+i.invoiceNumber).toLowerCase().includes(query.toLowerCase().trim())&&(financialOnly?i.items.length>0:!!(i.embeddedSheetId||i.invoiceExtras)||i.items.some(l=>l.productId))))).map(i=><option key={i.id} value={i.id}>{i.customerName} · {i.invoiceNumber}</option>)}</select></label>
     {invoice&&<div className="rounded-xl bg-slate-50 p-3 text-sm"><b>{invoice.customerName}</b><p>رقم الفاتورة: {invoice.invoiceNumber}{invoice.embeddedSheetId?" · من الدفتر":""}</p><p>الرصيد الدائن المتاح من المرتجعات الجديدة: {fmt(customerReturnCredit(invoices,invoice.customerId))}</p></div>}
     {invoice&&returnUnavailable(invoice,financialOnly,!!posContext)&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{returnUnavailable(invoice,financialOnly,!!posContext)}</p>}
   </section>
   {invoice&&!returnUnavailable(invoice,financialOnly,!!posContext)&&<>
   {financialOnly?<section className={panel}><h2 className="font-extrabold">٢. مبلغ الإشعار الدائن</h2><label className="block text-sm font-bold">المبلغ<input aria-label="مبلغ الإشعار الدائن" className={field} type="number" min=".01" step=".01" value={noteAmount} disabled={busy||!!review} onChange={e=>setNoteAmount(e.target.value)}/></label><p className="text-xs text-slate-500">تسوية مالية فقط، لا يترتب عليها استلام أو صرف بضاعة.</p>{problem&&<p role="alert" className="text-rose-700 text-sm">{problem}</p>}</section>:<section className={panel}><h2 className="flex items-center gap-2 font-extrabold"><PackageCheck size={19} className="text-blue-700"/>٢. تحديد الأصناف المرتجعة</h2>{invoice.embeddedSheetId&&<p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">البضاعة القديمة بلا حركة صرف مثبتة يمكن تسوية قيمتها دون زيادة المخزون؛ تعاد للمخزون فقط الكميات التي صُرفت فعلياً في النظام الجديد.</p>}
     {returnGoods(invoice).map(l=>{const available=availableReturnQuantity(invoice,l),stock=availableStockReturnQuantity(invoice,l);const v=values[l.id]||{quantity:"",disposition:((invoice.embeddedSheetId||invoice.invoiceExtras)&&stock<=0?"legacy-untracked":"restock") as ReturnDisposition};return <article key={l.id} className="rounded-xl border border-slate-200 p-3 space-y-2"><div className="flex justify-between gap-2"><b>{l.details}</b><span className="text-xs text-slate-500">{fmt(l.unitPrice)} / وحدة</span></div><div className="flex flex-wrap gap-2 text-xs text-slate-600"><span>المتاح للإرجاع: <b>{available}</b></span><span>مرتجع موثق سابقاً: <b>{returnedQuantity(invoice,l.id)}</b></span>{invoice.embeddedSheetId&&<span className={stock?"text-emerald-700":"text-amber-700"}>صرف مخزني مثبت: <b>{stock}</b> · قديم غير مثبت: {Math.max(0,available-stock)}</span>}</div><div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2"><label className="text-xs font-bold">كمية الإرجاع<input aria-label={"كمية الإرجاع "+l.details} className={field} type="number" min="0" max={available} step="any" inputMode="decimal" value={v.quantity} disabled={busy||!!review} onChange={e=>setValues(p=>({...p,[l.id]:{...v,quantity:e.target.value}}))}/></label><label className="text-xs font-bold">حالة البضاعة<select className={field} value={v.disposition} disabled={busy||!!review} onChange={e=>setValues(p=>({...p,[l.id]:{...v,disposition:e.target.value as ReturnDisposition}}))}>{Object.entries(labels).filter(([key])=>key==="credit-only"||key==="legacy-untracked"?key==="credit-only"||!!(invoice.embeddedSheetId||invoice.invoiceExtras)&&available>stock:stock>0).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div></article>})}
     {problem&&<p role="alert" className="text-sm font-bold text-rose-700">{problem}</p>}
   </section>}
   <section className={panel}><h2 className="flex items-center gap-2 font-extrabold"><Wallet size={19} className="text-blue-700"/>٣. التسوية المالية</h2>
     {preview?<><div className="grid grid-cols-2 gap-2 rounded-xl bg-blue-50 p-2 sm:grid-cols-3">{metric("الدين قبل المرتجع",preview.before)}{metric("قيمة المرتجع بعد الخصم",preview.amount)}{metric("يخصم من الدين",preview.debtApplied)}{metric("الدين بعد المرتجع",preview.after)}{metric("الخصم المسترجع",preview.discount)}{metric("حق العميل",preview.entitlement,"text-emerald-700")}</div>
     {preview.entitlement>0&&<div className="space-y-2 rounded-xl bg-emerald-50 p-3"><b className="text-sm text-emerald-900">التصرف بالمبلغ المستحق للعميل</b><select aria-label="طريقة تسوية حق العميل" className={field} value={walkIn?"full":refundMode} disabled={busy||!!review||walkIn} onChange={e=>setRefundMode(e.target.value as typeof refundMode)}><option value="credit">الاحتفاظ برصيد دائن</option><option value="full">رد كامل حق العميل</option><option value="split">رد جزء والاحتفاظ بالباقي</option></select>{!walkIn&&refundMode==="split"&&<label className="text-sm font-bold">مبلغ الرد<input className={field} type="number" min="0" max={preview.entitlement} step=".01" value={refundInput} onChange={e=>setRefundInput(e.target.value)} disabled={busy||!!review}/></label>}{refund>0&&<label className="block text-sm font-bold">طريقة رد المبلغ الفعلي<select className={field} value={method} disabled={busy||!!review} onChange={e=>setMethod(e.target.value)}>{["نقدي","تحويل بنكي","بطاقة","شيك","أخرى"].map(m=><option key={m}>{m}</option>)}</select></label>}<p className="text-sm">رد المبلغ: <b>{fmt(refund||0)}</b> · الرصيد الدائن: <b>{fmt(Math.max(0,preview.entitlement-(refund||0)))}</b></p>{walkIn&&<p className="text-xs font-bold">الزبون العابر: رد كامل المبلغ المستحق، أو اربط البيع بحساب عميل مستقل قبل منح رصيد.</p>}<p className="text-xs">سجّل الرد فقط بعد تسليم المبلغ فعلياً. هذه العملية لا ترسل حوالة ولا تتصل بمزوّد دفع.</p></div>}
     </>:<p className="text-sm text-slate-500">{financialOnly?"أدخل مبلغ الإشعار لاحتساب التسوية.":"أدخل كمية صنف واحد على الأقل لاحتساب المرتجع."}</p>}
     <label className="block text-sm font-bold">سبب المرتجع / ملاحظات<textarea aria-label="سبب المرتجع / ملاحظات" className={field} value={reason} disabled={busy||!!review} onChange={e=>setReason(e.target.value)} placeholder="سبب الإرجاع"/></label>
     {!review?<div className="flex flex-wrap gap-2"><button className={btn} disabled={!preview||!validRefund||!reason.trim()||busy} onClick={startReview}>مراجعة قبل الاعتماد</button><button type="button" className="rounded-xl border px-4 py-3 font-bold text-blue-800" disabled={busy} onClick={saveDraft}>حفظ مسودة</button></div>:<div className="rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-2"><b className="text-blue-900">{financialOnly?"تأكيد تسجيل الإشعار الدائن":"تأكيد تسجيل المرتجع"}</b><p className="text-sm">سيُحفظ مستند مستقل ويُحدّث الرصيد والمخزون وفق الخيارات المحددة. لن يتكرر الحفظ عند إعادة نفس العملية.</p>{refund>0&&<p className="text-sm font-bold text-amber-900">هل رددت فعلياً {fmt(refund)} للعميل؟</p>}<div className="flex gap-2"><button className={btn} disabled={busy} onClick={()=>void approve()}><Check className="inline ml-1" size={16}/>{busy?"جارٍ الاعتماد…":financialOnly?"اعتماد الإشعار":"اعتماد المرتجع"}</button><button className="rounded-xl border bg-white px-4 py-3" disabled={busy} onClick={()=>setReview(null)}>رجوع للتعديل</button></div></div>}
     {message&&<p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}
   </section></>}
   <section className={panel}><h2 className="flex items-center gap-2 font-extrabold"><FileText size={19}/> {financialOnly?"سجل الإشعارات الدائنة":"سجل المرتجعات"}</h2><label className="relative block"><Search size={16} className="absolute top-4 right-3 text-slate-400"/><input aria-label="بحث في المرتجعات" className={field+" pr-9"} placeholder="ابحث بالعميل أو رقم الفاتورة" value={listQuery} onChange={e=>setListQuery(e.target.value)}/></label>
     <div className="grid grid-cols-2 gap-2"><label className="text-xs font-bold">من تاريخ<input className={field} type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-xs font-bold">إلى تاريخ<input className={field} type="date" min={from} value={to} onChange={e=>setTo(e.target.value)}/></label></div><p className="text-xs text-slate-600">المستندات المطابقة: {history.length} · القيمة {fmt(history.reduce((n,r)=>n+r.amount,0))}</p>
     {history.map(r=><article key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm"><div><b>{r.customerName}</b><p className="text-xs text-slate-500">{r.invoiceNumber} · {r.at.slice(0,10)}</p><p>{r.reason}</p></div><b className="text-blue-800">{fmt(r.amount)}</b><button className="rounded-lg bg-blue-50 px-3 py-2 font-bold text-blue-800" onClick={()=>setDetail(r)}>عرض</button></article>)}
     {!financialOnly&&!posContext&&legacy.filter(r=>(!from||r.createdAt.slice(0,10)>=from)&&(!to||r.createdAt.slice(0,10)<=to)&&(r.customerName+" "+r.invoiceId+" "+(r.note||"")).toLowerCase().includes(listQuery.toLowerCase())).map(r=><article key={r.id} className="flex flex-wrap items-center justify-between rounded-xl border p-3 text-sm"><div><b>{r.customerName}</b><p className="text-xs text-slate-500">{r.createdAt.slice(0,10)} · سجل سابق</p></div><b>{fmt(r.amount)}</b><button className="rounded-lg bg-slate-100 px-3 py-2 font-bold" onClick={()=>setLegacyDetail(r)}>عرض</button></article>)}
     {financialOnly&&invoices.flatMap(i=>i.items.filter(r=>r.creditNoteAt&&!r.salesReturnId).map(r=><article key={r.id} className="rounded-xl border p-3 text-sm"><b>{i.customerName} · {i.invoiceNumber}</b><p>{r.details} · {fmt(-r.total)}</p><small className="text-slate-500">إشعار سابق · {String(r.creditNoteAt).slice(0,10)}</small></article>))}
     {!viewRecords.length&&(!financialOnly&&!legacy.length||financialOnly&&!invoices.some(i=>i.items.some(r=>r.creditNoteAt&&!r.salesReturnId)))&&<p className="text-sm text-slate-500">لا توجد مرتجعات مسجلة بعد.</p>}
   </section>
 </main>
}
