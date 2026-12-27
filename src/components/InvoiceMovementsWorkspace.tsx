import {useLegacyReturns} from "../hooks/useLegacyReturns";
import {invoiceHistory,currentSheet,originalInvoice,type InvoiceHistoryEntry} from "../lib/invoiceViews";
import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,ClipboardList,FileText,Plus,Minus,ArrowUp,Tag,Check,Trash2,Pencil,History,Save} from "lucide-react";
import type {Customer,Invoice,Product,SystemSettings} from "../types";
import {useAuth} from "../contexts/AuthContext";
import {applyInvoiceMovements,liveMovementRows,movementWorkingInvoice,movementVersion,type MovementBatch,type MovementRequest,type MovementStep,type MovementResult} from "../lib/invoiceMovements";
import {availableReturnQuantity,availableStockReturnQuantity,returnGoods,type ReturnDisposition} from "../lib/salesReturns";
import {getInvoiceLedgerTotals} from "../lib/debtLedgerSources";
import {invoicePaper} from "../lib/invoicePaper";
import {captureKind,invoicePrintSettings} from "../studio/invoiceDesign";
import {invoiceMovementDocument,movementHistoryGroups,movementHistoryRows} from "../lib/templatePrintData";
import {sheetDoc,preset,column,type Doc} from "../studio/model";
import {output} from "../studio/paint";
import InvoicePaper from "../studio/InvoicePaper";
const title:Record<MovementStep["kind"]|"credit",string>={credit:"إشعار دائن",add:"إضافة بضاعة",increase:"زيادة كمية",return:"ترجيع بضاعة",price:"تعديل السعر والخصم"};
const condition:Record<ReturnDisposition,string>={restock:"سليمة · استلمت في المخزن",damaged:"تالفة · استلمت وأتلفت","legacy-untracked":"بضاعة قديمة بدون إثبات صرف","credit-only":"تعويض مالي"};
const panel="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm space-y-3";
const field="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm";
const primary="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40";
const neutral="rounded-xl border border-slate-200 bg-white p-2.5 text-sm font-bold text-slate-700 disabled:opacity-40";
const number=(v:number)=>v.toLocaleString("en-US",{maximumFractionDigits:2});
const signed=(v:number)=>(v>0?"+":"")+number(v);
const color=(v:number)=>v<0?"text-rose-700":v>0?"text-emerald-700":"text-slate-600";
type Draft={id:string;at:string;expected:string;steps:MovementStep[];reason:string;installmentDate:string;allowCreditSale:boolean;refundAmount:string;refundMethod:string};
const fresh=(i:Invoice):Draft=>({id:"MOV-"+crypto.randomUUID(),at:new Date().toISOString(),expected:movementVersion(i),steps:[],reason:"",installmentDate:i.installments?.at(-1)?.dueDate||new Date().toISOString().slice(0,10),allowCreditSale:false,refundAmount:"0",refundMethod:"نقدي"});
type Props={key?:string;invoice:Invoice;customers:Customer[];products:Product[];settings:SystemSettings;commit:(id:string,r:MovementRequest)=>Promise<MovementBatch>;openReturns:(recordId?:string)=>void};
export default function InvoiceMovementsWorkspace({invoice,customers,products,settings,commit,openReturns}:Props){
 const {currentUser}=useAuth();
 const key="master-invoice-movement-draft:"+JSON.stringify([currentUser?.uid||"guest",invoice.id]);
 const [draft,setDraft]=useState<Draft>(()=>fresh(invoice)),[screen,setScreen]=useState<"history"|"create"|"detail">("history");
 const [mode,setMode]=useState<MovementStep["kind"]|null>(null),[rowId,setRowId]=useState(""),[productId,setProductId]=useState(""),[q,setQ]=useState("1"),[price,setPrice]=useState(""),[discount,setDiscount]=useState("0"),[disposition,setDisposition]=useState<ReturnDisposition>("restock"),[query,setQuery]=useState(""),[edit,setEdit]=useState<number|null>(null);
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[review,setReview]=useState(false),[detail,setDetail]=useState<{batch:MovementBatch;step?:MovementResult}|null>(null),[filter,setFilter]=useState<"all"|"credit"|MovementStep["kind"]>("all"),[group,setGroup]=useState(false);
 const [saved,setSaved]=useState<Draft|null>(()=>{try{return JSON.parse(localStorage.getItem(key)||"null")}catch{return null}});
 const [showOriginal,setShowOriginal]=useState(false);
 const [showCancelled,setShowCancelled]=useState(false),[selected,setSelected]=useState<string[]>([]),[cancelPanel,setCancelPanel]=useState(false),[cancelReason,setCancelReason]=useState(""),[cancelId,setCancelId]=useState(""),[cancelExpected,setCancelExpected]=useState("");
 const [cancelReview,setCancelReview]=useState(false),[cancelAt,setCancelAt]=useState("");
 const [list,setList]=useState(false);
 const formRef=useRef<HTMLDivElement>(null);
 const customer=customers.find(c=>c.id===invoice.customerId)||{id:invoice.customerId,name:invoice.customerName,phone:invoice.customerPhone,address:invoice.customerAddress,createdAt:invoice.createdAt};
 const snapshot=useMemo(()=>{try{return captureKind(settings,"sales")??invoice.printSnapshot}catch{return invoice.printSnapshot}},[settings,invoice.printSnapshot]);
 const movementTemplate=useMemo(()=>{try{return captureKind(settings,"invoiceMovements")}catch{return null}},[settings]);
 const design=snapshot?.design?.blocks?.length?snapshot.design:preset("sales");
 const printSettings=snapshot?invoicePrintSettings(snapshot,settings):settings;
 const toRequest=(steps=draft.steps,refund=0):MovementRequest=>({id:draft.id,at:draft.at,expected:draft.expected,steps,reason:draft.reason.trim()||"حركة بطلب العميل",installmentDate:draft.installmentDate,allowCreditSale:true,refundAmount:refund,refundMethod:draft.refundMethod,printSnapshot:movementTemplate});
 const calculate=(steps:MovementStep[],refund=0)=>{try{return {result:steps.length?applyInvoiceMovements(invoice,products,toRequest(steps,refund)):undefined,error:""}}catch(e){return {result:undefined,error:e instanceof Error?e.message:String(e)}}};
 const preview=calculate(draft.steps),formPreview=edit===null?preview:calculate(draft.steps.slice(0,edit));
 const working=useMemo(()=>{try{return movementWorkingInvoice(invoice)}catch{return invoice}},[invoice]);
 const effective=formPreview.result?.invoice||(screen==="create"?working:invoice),live=liveMovementRows(effective),line=live.find(r=>r.id===rowId);
 const effectiveProducts=products.map(p=>formPreview.result?.products.find(x=>x.id===p.id)||p);
 const chosenProduct=effectiveProducts.find(p=>p.id===productId);
 const base=getInvoiceLedgerTotals(invoice),final=preview.result?getInvoiceLedgerTotals(preview.result.invoice):base;
 const credit=Math.max(0,Math.round((final.paid-final.sales)*100)/100),netRefund=Number(draft.refundAmount||0);
 const cashNeedsChoice=invoice.invoiceExtras?.settlementMode==="cash"&&final.remaining>0;
 const display=showOriginal?originalInvoice(invoice)??effective:effective;
 const doc=useMemo(()=>{
   const sheet=invoicePaper(display);
   const d=sheetDoc(customer,showOriginal?sheet:currentSheet(sheet));
   const t=showOriginal&&invoice.salesReturnBase?{sales:invoice.salesReturnBase.total,paid:invoice.salesReturnBase.paid,remaining:Math.max(0,invoice.salesReturnBase.total-invoice.salesReturnBase.paid)}:getInvoiceLedgerTotals(display);
   d.totals=[["الإجمالي",t.sales],["المسدّد",t.paid],["المتبقي",t.remaining]];
   return d;
 },[display,showOriginal,customer,invoice.salesReturnBase]);
 const resetForm=()=>{setMode(null);setRowId("");setProductId("");setEdit(null);setQ("1");setPrice("");setDiscount("0");setQuery("")};
 const saveDraft=()=>{try{localStorage.setItem(key,JSON.stringify(draft));setSaved(draft);setMessage("حُفظت المسودة على هذا الجهاز؛ دون أثر مالي أو مخزني.");return true}catch{setMessage("تعذر حفظ المسودة على الجهاز.");return false}};
 const clear=()=>{try{localStorage.removeItem(key)}catch{}setSaved(null);setDraft(fresh(invoice));resetForm();setReview(false);setScreen("history")};
 useEffect(()=>{
   if(screen!=="create"||!draft.steps.length)return;
   window.dispatchEvent(new CustomEvent("ledger-unsaved-change",{detail:{source:"invoice-movements",dirty:true,label:"مسودة حركات الفاتورة",save:saveDraft,cancel:clear}}));
   return ()=>window.dispatchEvent(new CustomEvent("ledger-unsaved-change",{detail:{source:"invoice-movements",dirty:false}}));
 },[draft,screen]);
 const selectMode=(m:MovementStep["kind"])=>{resetForm();setMode(m);setShowOriginal(false);setMessage("");if(m==="add")setTimeout(()=>formRef.current?.scrollIntoView({block:"nearest"}),80)};
 const selectRow=(id:string)=>{const r=live.find(r=>r.id===id);if(!r)return;setRowId(id);setProductId(r.productId||"");setPrice(String(r.unitPrice));setDiscount("0");setQ("1");const raw=effective.items.find(x=>x.id===id);setDisposition(raw&&availableStockReturnQuantity(effective,raw)>0?"restock":"legacy-untracked");setTimeout(()=>formRef.current?.scrollIntoView({block:"nearest"}),80)};
 const stage=()=>{
   if(!mode)return;
   const id=edit===null?crypto.randomUUID():draft.steps[edit].id;
   let st:MovementStep;
   if(mode==="add"||mode==="increase")st={id,kind:mode,productId, ...(mode==="increase"?{lineId:rowId}:{}),quantity:Number(q),unitPrice:Number(price),discount:Number(discount)};
   else if(mode==="return")st={id,kind:mode,lineId:rowId,quantity:Number(q),disposition};
   else st={id,kind:"price",lineId:rowId,unitPrice:Number(price),discount:Number(discount)};
   const next=edit===null?[...draft.steps,st]:draft.steps.map((s,i)=>i===edit?st:s);
   const result=calculate(next);if(result.error){setMessage(result.error);return;}
   setDraft(d=>({...d,steps:next,refundAmount:"0"}));setMessage("أُضيفت الخطوة للمسودة. لم تُعتمد بعد.");resetForm();
 };
 const editStep=(index:number)=>{const s=draft.steps[index];setEdit(index);setMode(s.kind);setRowId("lineId" in s?s.lineId||"":"");setProductId("productId" in s?s.productId||"":"");setQ("quantity" in s?String(s.quantity):"1");setPrice("unitPrice" in s?String(s.unitPrice):"");setDiscount("discount" in s?String(s.discount):"0");setDisposition(s.kind==="return"?s.disposition:"restock");setShowOriginal(false);setReview(false);setTimeout(()=>formRef.current?.scrollIntoView({block:"nearest"}),80)};
 const approve=async()=>{if(busy||preview.error||mode||!draft.steps.length||cashNeedsChoice&&!draft.allowCreditSale||!Number.isFinite(netRefund)||netRefund<0||netRefund>credit)return;setBusy(true);setMessage("");try{
  const r=await commit(invoice.id,{...toRequest(draft.steps,netRefund),allowCreditSale:draft.allowCreditSale,reason:draft.reason.trim()||"حركة بطلب العميل"});
  try{localStorage.removeItem(key)}catch{}setSaved(null);setDraft(fresh(invoice));setDetail({batch:r});setScreen("detail");setReview(false);resetForm();setMessage("اعتُمدت الحركات وحُفظت تفاصيلها.");
 }catch(e){setMessage(e instanceof Error?e.message:"تعذر الاعتماد.");setReview(false)}finally{setBusy(false)}};
 const legacy=useLegacyReturns(currentUser?.uid);
 const records=invoiceHistory(invoice,legacy);
 const order=new Map<string,number>(),counts=new Map<string,number>();
 for(const r of records){const n=(counts.get(r.kind)||0)+1;counts.set(r.kind,n);order.set(r.id,n)}
 const filtered=records.filter(r=>!!r.cancelled===showCancelled&&(filter==="all"||r.kind===filter));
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
  await commit(invoice.id,cancelRequest);endCancel();setScreen("history");setMessage("أُلغي المحدد وحُفظت التسوية المالية والمخزنية وسجل الإلغاء.");
 }catch(e){setMessage(e instanceof Error?e.message:"تعذر الإلغاء.");setCancelReview(false)}finally{setBusy(false)}};
 if(group)filtered.sort((a,b)=>title[a.kind].localeCompare(title[b.kind],"ar"));
 const print=async(rows:{batch:MovementBatch;step:MovementResult}[],kind:"print"|"pdf",single=false)=>{
   if(!single&&(!filtered.length||showCancelled))return;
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
 const printCancellation=async(r:InvoiceHistoryEntry,kind:"print"|"pdf")=>{
  const c=r.cancelled;if(!c)return;
  const lines=r.lines?.length?r.lines.map(l=>[l.name,l.quantity??"—",l.delta]):[[r.name,r.detail?.step?Math.abs(r.detail.step.quantityAfter-r.detail.step.quantityBefore):"—",r.delta]];
  const d:Doc={id:c.id+"-"+r.id,title:"إثبات إلغاء حركة",label:invoice.customerName+" · "+title[r.kind],reference:r.id,party:invoice.customerName,date:c.at,headers:["الصنف / البيان","الكمية","قيمة الحركة الأصلية"],rows:lines,
   totals:[["فرق الإلغاء",c.delta],...(c.before!=null?[["قيمة الفاتورة قبل الإلغاء",c.before],["قيمتها بعد الإلغاء",c.after!],["المسدّد الفعلي",c.paid!],["المتبقي بعد الإلغاء",c.remaining!]] as [string,number][]:[])],
   fields:{"رقم الفاتورة الأصلية":invoice.invoiceNumber,"رقم الحركة":r.id,"سبب الحركة":c.reason,"نوع الحركة":"ملغاة · "+title[r.kind]},
   note:"الحركة الأصلية مسجلة بتاريخ "+r.at.slice(0,10)+" · السبب: "+c.reason+" · المخزون: "+(c.stock.map(x=>x.name+" "+signed(x.quantity)).join("، ")||"لا تغيير")};
  try{await output(movementTemplate?.design??preset("statement"),d,movementTemplate?invoicePrintSettings(movementTemplate,settings):settings,kind)}catch(e){setMessage(String(e))}
 };
 const printable=filtered.flatMap(r=>r.detail?[r.detail]:[]);
 const selectedSet=new Set(rowId?[rowId]:[]);
 const tones=new Map<string,"green"|"red"|"purple">();
 for(const r of (preview.result?.batch.steps||[])){tones.set(r.lineId,r.kind==="return"?"red":r.kind==="price"?"purple":"green");if(r.kind==="price")tones.set(r.id+"-repriced","purple");}
 const eligible=new Set(live.filter(r=>mode==="increase"?!!r.productId:!!mode&&mode!=="add").map(r=>r.id));
 const liveRaw=effective.items.find(r=>r.id===rowId);
 const maxStock=liveRaw?availableStockReturnQuantity(effective,liveRaw):0;
 const currentRows=preview.result?.batch.steps||[];
 return <div dir="rtl" className="mx-auto max-w-5xl min-w-0 space-y-3 p-2 sm:p-4">
  {message&&<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">{message}</p>}
  {screen==="history"&&<>
   <section className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-blue-200 bg-blue-50 p-3">{[["قيمة الفاتورة الحالية",base.sales],["المسدّد",base.paid],["المتبقي",base.remaining],["رصيد لصالح العميل",Math.max(0,base.paid-base.sales)]].map(([label,value])=><div key={label} className="rounded-xl bg-white p-3"><p className="text-xs text-slate-500">{label}</p><b>{number(Number(value))}</b></div>)}</section>
   {saved&&<button className={neutral} onClick={()=>{if(saved.expected!==movementVersion(invoice)){setMessage("تغيرت الفاتورة. ابدأ مسودة جديدة بعد مراجعة الحركات السابقة.");return}setDraft(saved);setScreen("create");resetForm()}}>استعادة المسودة</button>}
   {invoice.salesReturnBase&&<p className="text-sm text-slate-600">قبل أول حركة · {number(invoice.salesReturnBase.total)} {settings.currency}</p>}
   <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold"><History className="inline ml-1" size={17}/>سجل الحركات</h3><div className="flex gap-1"><button className={neutral} disabled={!filtered.length||showCancelled} onClick={()=>void print(printable,"print")}>طباعة الكشف</button><button className={neutral} disabled={!filtered.length||showCancelled} onClick={()=>void print(printable,"pdf")}>PDF</button></div></div>
   <div className="flex rounded-xl border bg-slate-50 p-1 gap-1">
   <button className={"flex-1 rounded-lg p-2 text-sm font-bold "+(!showCancelled?"bg-white text-blue-800 shadow-sm":"text-slate-600")} disabled={busy} onClick={()=>{setShowCancelled(false);endCancel()}}>الحركات المعتمدة</button>
   <button className={"flex-1 rounded-lg p-2 text-sm font-bold "+(showCancelled?"bg-white text-blue-800 shadow-sm":"text-slate-600")} disabled={busy} onClick={()=>{setShowCancelled(true);endCancel()}}>الحركات الملغاة ({records.filter(r=>r.cancelled).length})</button></div>
   <div className="flex flex-wrap gap-2"><select className={field+" max-w-52"} value={filter} disabled={cancelPanel||busy} onChange={e=>{setFilter(e.target.value as typeof filter);setSelected([])}}><option value="all">جميع الأنواع</option>{Object.entries(title).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button className={neutral} onClick={()=>setGroup(!group)}>{group?"حسب النوع":"حسب التاريخ"}</button></div>
   {!showCancelled&&selectable.length>0&&<div className="flex items-center justify-between flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 text-sm"><label className="flex items-center gap-2 font-bold"><input aria-label="تحديد كل الحركات المعروضة" type="checkbox" checked={selectable.every(r=>selected.includes(r.id))} disabled={cancelPanel||busy} onChange={e=>setSelected(e.target.checked?selectable.map(r=>r.id):[])}/> تحديد الكل</label><span className="text-xs text-slate-500">المحدد {selected.length} من {selectable.length}</span><button disabled={!selected.length||cancelPanel||busy} className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-rose-700 font-bold disabled:opacity-40" onClick={beginCancel}>إلغاء المحدد</button></div>}
   {cancelPanel&&<div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 space-y-3" role="region" aria-label="مراجعة إلغاء الحركات">
    <h3 className="font-bold text-amber-950">مراجعة إلغاء {selected.length} حركة</h3>
    <ul className="text-sm bg-white rounded-xl p-2 space-y-1">{records.filter(r=>selected.includes(r.id)).map(r=><li key={r.id}>{title[r.kind]} {order.get(r.id)} · {r.name} · {signed(r.delta)}</li>)}</ul>
    <p className="text-xs text-amber-900">الإلغاء خاص بخطأ التسجيل، وليس ترجيعاً جديداً من العميل. تأكد أن التسديدات الفعلية وحركة البضاعة صحيحة.</p>
    {cancelPreview?.error?<p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">{cancelPreview.error}</p>:cancelBalance&&<><div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">{[["قيمة الفاتورة قبل",base.sales],["بعد الإلغاء",cancelBalance.sales],["المسدد (ثابت)",cancelBalance.paid],["المتبقي قبل",base.remaining],["المتبقي بعد",cancelBalance.remaining],["رصيد العميل بعد",Math.max(0,cancelBalance.paid-cancelBalance.sales)]].map(([label,value])=><div className="rounded-xl bg-white p-2" key={label}><p className="text-xs text-slate-500">{label}</p><b>{number(Number(value))}</b></div>)}</div><div className="bg-white rounded-xl p-2 text-xs"><b>تغيّر المخزون</b>{cancelPreview?.result?.products.length?cancelPreview.result.products.map(p=><p key={p.id}>{p.name}: {signed(p.quantity-(products.find(x=>x.id===p.id)?.quantity||0))}</p>):<p>لا تغيير في الكمية المخزنية.</p>}</div></>}
    <label className="block text-xs font-bold">سبب الإلغاء<input className={field} value={cancelReason} disabled={busy||cancelReview} onChange={e=>setCancelReason(e.target.value)} placeholder="مثلاً: تسجيل مكرر بالخطأ"/></label>
    {cancelReview&&<p className="text-xs font-bold text-rose-800">سيتم إلغاء الحركات المحددة فقط وتوثيق الإلغاء. راجعت أن العملية سُجّلت بالخطأ.</p>}
    <div className="flex flex-wrap gap-2"><button className={neutral} disabled={busy} onClick={endCancel}>رجوع</button>{cancelReview?<button className="rounded-xl bg-rose-700 px-4 py-2 text-white font-bold disabled:opacity-40" disabled={busy||!cancelPreview?.result} onClick={()=>void executeCancel()}>{busy?"جارٍ الحفظ":"تأكيد الإلغاء"}</button>:<button className={primary} disabled={!cancelPreview?.result||!cancelReason.trim()||busy} onClick={()=>setCancelReview(true)}>مراجعة وتأكيد</button>}</div>
   </div>}
   <div className="divide-y">{filtered.map(r=>
     <article key={r.id} className="py-3 text-sm">
       <div className="flex justify-between gap-2">
         <div className="flex items-center gap-2">{!showCancelled&&r.canCancel&&<input type="checkbox" aria-label={"تحديد "+title[r.kind]+" "+r.name} disabled={cancelPanel||busy} checked={selected.includes(r.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,r.id]:s.filter(id=>id!==r.id))}/>}<b>{title[r.kind]} {order.get(r.id)}</b>{r.cancelled&&<span className="rounded-full bg-rose-100 px-2 text-xs text-rose-800">ملغاة</span>}</div><b dir="ltr" className={color(r.delta)}>{signed(r.delta)}</b>
       </div>
       {r.lines?.length?<ul className="my-1 divide-y divide-slate-100 rounded-lg bg-slate-50 px-2">{r.lines.map((l,i)=><li key={i} className="flex items-center justify-between gap-2 py-1.5"><span className="min-w-0 break-words">{l.name}{l.quantity!=null?" × "+l.quantity:""}</span><span className="shrink-0 text-xs" dir="ltr">{signed(l.delta)}</span></li>)}</ul>:<p className="my-1 break-words">{r.name}</p>}
       {r.reason&&<p className="mt-1 text-xs text-slate-600 break-words">{r.reason}</p>}
       {r.cancelled&&<div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-900">أُلغي في {r.cancelled.at.slice(0,10)} · السبب: {r.cancelled.reason}<br/>فرق الإلغاء: {signed(r.cancelled.delta)}<div className="mt-2 flex gap-2"><button className={neutral} onClick={()=>void printCancellation(r,"print")}>طباعة إثبات الإلغاء</button><button className={neutral} onClick={()=>void printCancellation(r,"pdf")}>PDF</button></div></div>}
       <div className="flex justify-between items-center gap-2 text-xs text-slate-500">
         <time>{r.at.slice(0,10)}</time>
         {r.detail?<button className="p-2 text-blue-700 font-bold" onClick={()=>{setDetail(r.detail!);setScreen("detail");setMessage("")}}>عرض التفاصيل</button>:
           !r.cancelled?<button className="p-2 text-blue-700 font-bold" onClick={()=>openReturns(r.id)}>عرض المستند</button>:<span>محفوظ في سجل الإلغاء</span> }
       </div>
     </article>)}
     {!filtered.length&&<p className="p-6 text-center text-sm text-slate-500">لا توجد حركات مطابقة.</p>}
   </div></section>
  </>}
  {screen==="create"&&<>
   <section className={panel}><div className="flex items-center justify-between"><h3 className="font-bold text-blue-950"><FileText className="inline ml-1" size={17}/>العمل على الفاتورة نفسها</h3><span className="rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-800">مسودة</span></div>
   <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{([["add",Plus],["increase",ArrowUp],["return",Minus],["price",Tag]] as const).map(([k,Icon])=><button type="button" key={k} disabled={busy||review} className={"rounded-xl border p-2 text-xs sm:text-sm font-bold flex items-center gap-2 "+(mode===k?"border-blue-500 bg-blue-50 text-blue-800":"bg-white text-slate-700")} onClick={()=>selectMode(k)}><Icon size={17}/>{title[k]}</button>)}</div>
   <div className="flex items-center gap-2"><button className={neutral} onClick={()=>{setShowOriginal(v=>!v);setList(false)}}>{showOriginal?"العودة للوضع الحالي":"عرض النسخة الأصلية"}</button>{!!mode&&mode!=="add"&&!showOriginal&&<button className={neutral} onClick={()=>setList(!list)}>{list?"إخفاء قائمة البنود":"اختيار من قائمة البنود"}</button>}</div>
   {!showOriginal&&(Number(invoice.invoiceExtras?.discountValue)>0||invoice.items.some(r=>r.isDiscountRow&&r.total!==0))&&<p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">يُوزَّع الخصم العام الأصلي على الأصناف بقيمها الصافية عند الاعتماد، مع حفظ الورقة الأصلية.</p>}{mode&&mode!=="add"&&!showOriginal&&<p className="text-xs text-blue-800">حدد السطر من الفاتورة نفسها لإجراء {title[mode]}.</p>}
   <InvoicePaper design={design} doc={doc} settings={printSettings} editing={false} rows={[]} selected={-1} select={()=>{}} change={()=>{}} add={()=>{}} returnSelection={!showOriginal?{eligible,selected:selectedSet,toggle:selectRow,label:"تحديد للحركة",tones}:undefined}/>
   {list&&mode&&mode!=="add"&&!showOriginal&&<div className="grid gap-1">{live.filter(r=>eligible.has(r.id)).map(r=><button key={r.id} onClick={()=>selectRow(r.id)} className={"text-right rounded-lg border p-2 text-sm "+(rowId===r.id?"bg-blue-50 border-blue-500":"bg-white")}>{r.details} · {number(r.quantity)} × {number(r.unitPrice)}</button>)}</div>}
   </section>
   {mode&&<div className={panel} ref={formRef}><div className="flex items-center justify-between"><h3 className="text-sm font-bold text-blue-950">{edit===null?title[mode]:"تعديل خطوة · "+title[mode]}</h3><button className={neutral} onClick={resetForm}>إلغاء الخطوة</button></div>
    {mode==="add"?<><input value={query} onChange={e=>setQuery(e.target.value)} className={field} placeholder="ابحث عن صنف في المخزن"/><div className="max-h-44 overflow-y-auto space-y-1">{effectiveProducts.filter(p=>!p.isDeleted&&(p.name+" "+(p.barcode||"")).includes(query)).slice(0,100).map(p=><button key={p.id} className={"w-full text-right rounded-lg border p-2 text-sm "+(productId===p.id?"border-blue-500 bg-blue-50":"bg-white")} onClick={()=>{setProductId(p.id);setPrice(String(p.salePrice));setDiscount("0")}}>{p.name} <span className="text-xs text-slate-500">متاح {number(p.quantity)} · {number(p.salePrice)}</span></button>)}</div></>:line?<div className="rounded-xl bg-slate-50 p-3 text-sm"><b>{line.details}</b> · الكمية الحالية {number(line.quantity)} · سعر {number(line.unitPrice)}</div>:<p className="text-sm text-slate-500">حدد صنفاً من الورقة أعلاه أولاً.</p>}
    {(mode==="add"?!!chosenProduct:!!line)&&<div className="grid grid-cols-2 gap-2">
     {mode!=="price"&&<label className="text-xs font-bold">الكمية {mode==="increase"?"الإضافية":mode==="return"?"المرتجعة":""}<input type="number" min="0" step="any" className={field} value={q} onChange={e=>setQ(e.target.value)}/></label>}
     {mode!=="return"?<><label className="text-xs font-bold">سعر المفرد<input type="number" min="0" step=".01" className={field} value={price} onChange={e=>setPrice(e.target.value)}/></label><label className="text-xs font-bold">خصم المفرد<input type="number" min="0" step=".01" className={field} value={discount} onChange={e=>setDiscount(e.target.value)}/></label></>:<label className="text-xs font-bold">حالة البضاعة<select value={disposition} className={field} onChange={e=>setDisposition(e.target.value as ReturnDisposition)}>{maxStock>0&&<><option value="restock">{condition.restock}</option><option value="damaged">{condition.damaged}</option></>}{line&&line.quantity-maxStock>1e-8&&<option value="legacy-untracked">{condition["legacy-untracked"]}</option>}</select></label>}
     </div>}
    <button className={primary} disabled={mode==="add"?!chosenProduct:!line} onClick={stage}>{edit===null?"إضافة الخطوة":"حفظ تعديل الخطوة"}</button>
   </div>}
   <section className={panel}><h3 className="font-bold">الخطوات قبل الاعتماد · {draft.steps.length}</h3>{draft.steps.map((s,index)=>{const r=currentRows[index];return <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border p-2 text-sm"><div><b>{index+1}. {title[s.kind]}</b><p className="text-xs text-slate-500">{r?.name||"productId" in s&&products.find(p=>p.id===s.productId)?.name||s.id}</p></div>{r&&<b className={color(r.delta)}>{signed(r.delta)}</b>}<div className="flex gap-1"><button aria-label={"تعديل خطوة "+(index+1)} className={neutral} disabled={review} onClick={()=>editStep(index)}><Pencil size={15}/></button><button aria-label={"إزالة خطوة "+(index+1)} className={neutral} disabled={review} onClick={()=>{setDraft(d=>({...d,steps:d.steps.filter(x=>x.id!==s.id),refundAmount:"0"}));resetForm()}}><Trash2 size={15}/></button></div></div>})}{!draft.steps.length&&<p className="text-sm text-slate-500">أضف أول خطوة من الشريط أعلى الفاتورة.</p>}{preview.error&&<p role="alert" className="text-sm text-rose-700">{preview.error}</p>}</section>
   <section className="rounded-2xl border border-blue-200 bg-blue-50 p-3 space-y-3"><h3 className="font-extrabold text-blue-950">التسوية المالية</h3><div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{[["القيمة قبل",base.sales],["فرق الحركات",final.sales-base.sales],["القيمة بعد",final.sales],["المسدّد السابق",base.paid],["المتبقي الجديد",final.remaining],["رصيد لصالح العميل",credit]].map(([label,v])=><div key={label} className="rounded-xl bg-white p-3"><p className="text-xs text-slate-500">{label}</p><b>{number(Number(v))}</b></div>)}</div>
   {invoice.installments?.length>0&&<label className="block text-xs font-bold">تاريخ استحقاق فرق الأقساط عند زيادة الدين<input className={field} type="date" disabled={review||busy} value={draft.installmentDate} onChange={e=>setDraft(d=>({...d,installmentDate:e.target.value}))}/></label>}
   {cashNeedsChoice&&<label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" disabled={review||busy} checked={draft.allowCreditSale} onChange={e=>setDraft(d=>({...d,allowCreditSale:e.target.checked}))}/>تسجيل الفرق المستحق كآجل؛ يتم قبضه من تبويب تسديد.</label>}
   {credit>0&&<div className="grid grid-cols-2 gap-2"><label className="text-xs font-bold">رد مبلغ فعلي للعميل (صفر = رصيد)<input className={field} type="number" min={0} max={credit} disabled={review||busy} value={draft.refundAmount} onChange={e=>setDraft(d=>({...d,refundAmount:e.target.value}))}/></label><label className="text-xs font-bold">طريقة رد المبلغ<select className={field} disabled={review||busy} value={draft.refundMethod} onChange={e=>setDraft(d=>({...d,refundMethod:e.target.value}))}><option>نقدي</option><option>تحويل</option><option>بطاقة</option></select></label></div>}
   <h4 className="text-xs font-bold text-blue-900">حركات المخزون المترتبة</h4>{currentRows.filter(r=>r.stockIn||r.stockOut).map(r=><p key={r.id} className="rounded-lg bg-white p-2 text-xs">{r.name} · {r.stockOut?"خروج "+number(r.stockOut):"استلام "+number(r.stockIn)+(r.condition==="damaged"?" وإتلاف":"")}</p>)}
   <label className="block text-xs font-bold">ملاحظات الحركة<input className={field} disabled={review||busy} value={draft.reason} onChange={e=>setDraft(d=>({...d,reason:e.target.value}))} placeholder="اختياري · حركة بطلب العميل"/></label>
   <div className="flex flex-wrap gap-2"><button className={neutral} disabled={busy} onClick={clear}>إلغاء</button><button className={neutral} disabled={!draft.steps.length||!!mode} onClick={saveDraft}><Save className="inline ml-1" size={15}/>حفظ مسودة</button><button className={primary} disabled={!draft.steps.length||!!preview.error||!!mode||cashNeedsChoice&&!draft.allowCreditSale||!Number.isFinite(netRefund)||netRefund<0||netRefund>credit||busy} onClick={()=>setReview(true)}>مراجعة واعتماد الحركات</button></div>
   {review&&<div className="rounded-xl border border-amber-300 bg-white p-3 space-y-2"><b>هل اعتمدت استلام وتسليم البضاعة والتسوية المعروضة؟</b><p className="text-xs text-slate-600">سيُحفظ كل بند كسجل مستقل في عملية واحدة.</p><button className={primary} disabled={busy} onClick={()=>void approve()}><Check className="inline ml-1" size={16}/> {busy?"جارٍ الحفظ":"تأكيد الاعتماد"}</button> <button className={neutral} onClick={()=>setReview(false)} disabled={busy}>رجوع</button></div>}
   </section>
  </>}
  {screen==="detail"&&detail&&<section className={panel}><button className={neutral} onClick={()=>{setScreen("history");setDetail(null)}}>رجوع للسجل</button><h3 className="text-lg font-bold">{detail.step?title[detail.step.kind]:detail.batch.steps.length>1?"مجموعة حركات":"حركة الفاتورة"}</h3><p className="text-xs text-slate-500">{detail.step?.id||detail.batch.id} · {detail.batch.at.slice(0,10)} · {detail.batch.reason}</p>{(detail.step?[detail.step]:detail.batch.steps).map(r=><div className="rounded-xl border p-3 space-y-2" key={r.id}><b>{title[r.kind]} · {r.name}{r.cancelled?" · ملغاة":""}</b>{r.cancelled&&<p className="rounded-lg bg-rose-50 p-2 text-xs">سبب الإلغاء: {r.cancelled.reason} · {r.cancelled.at.slice(0,10)}</p>}<div className="grid grid-cols-2 gap-2 text-sm"><p>الكمية قبل: {number(r.quantityBefore)}</p><p>الكمية بعد: {number(r.quantityAfter)}</p><p>السعر قبل: {number(r.unitPriceBefore)}</p><p>السعر بعد: {number(r.unitPriceAfter)}</p><p>قيمة الفاتورة قبل: {number(r.before)}</p><p>بعد: {number(r.after)}</p><p>فرق المبلغ: {signed(r.delta)}</p><p>المسدد: {number(r.paid)}</p><p>دخول المخزون: {number(r.stockIn)}</p><p>خروج المخزون: {number(r.stockOut)}</p></div>{r.returnId&&!r.cancelled&&<button className={neutral} onClick={()=>openReturns(r.returnId)}>المستند المرتبط</button>} <button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"print",true)}>طباعة المستند</button> <button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"pdf",true)}>تنزيل PDF</button></div>)}<p className="text-sm">القيمة بعد المجموعة {number(detail.batch.after)} · المتبقي {number(detail.batch.remaining)} · الرصيد {number(detail.batch.credit)}</p></section>}
 </div>
}
