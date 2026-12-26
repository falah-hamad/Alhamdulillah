import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowRight,ClipboardList,FileText,Plus,Minus,ArrowUp,Tag,Check,Trash2,Pencil,History,Save} from "lucide-react";
import type {Customer,Invoice,Product,SystemSettings} from "../types";
import {useAuth} from "../contexts/AuthContext";
import {applyInvoiceMovements,liveMovementRows,movementUnavailable,movementWorkingInvoice,movementVersion,type MovementBatch,type MovementRequest,type MovementStep,type MovementResult} from "../lib/invoiceMovements";
import {availableReturnQuantity,availableStockReturnQuantity,returnGoods,type ReturnDisposition} from "../lib/salesReturns";
import {getInvoiceLedgerTotals} from "../lib/debtLedgerSources";
import {invoicePaper} from "../lib/invoicePaper";
import {captureKind,invoicePrintSettings} from "../studio/invoiceDesign";
import {invoiceMovementDocument} from "../lib/templatePrintData";
import {sheetDoc,preset,type Doc} from "../studio/model";
import {output} from "../studio/paint";
import InvoicePaper from "../studio/InvoicePaper";
const title:Record<MovementStep["kind"],string>={add:"إضافة بضاعة",increase:"زيادة كمية",return:"ترجيع بضاعة",price:"تعديل السعر والخصم"};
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
type Props={key?:string;invoice:Invoice;customers:Customer[];products:Product[];settings:SystemSettings;commit:(id:string,r:MovementRequest)=>Promise<MovementBatch>;back:()=>void;startMovement?:()=>void;openReturns:()=>void};
export default function InvoiceMovementsWorkspace({invoice,customers,products,settings,commit,back,startMovement,openReturns}:Props){
 const {currentUser}=useAuth();
 const key="master-invoice-movement-draft:"+JSON.stringify([currentUser?.uid||"guest",invoice.id]);
 const [draft,setDraft]=useState<Draft>(()=>fresh(invoice)),[screen,setScreen]=useState<"history"|"create"|"detail">("history");
 const [mode,setMode]=useState<MovementStep["kind"]|null>(null),[rowId,setRowId]=useState(""),[productId,setProductId]=useState(""),[q,setQ]=useState("1"),[price,setPrice]=useState(""),[discount,setDiscount]=useState("0"),[disposition,setDisposition]=useState<ReturnDisposition>("restock"),[query,setQuery]=useState(""),[edit,setEdit]=useState<number|null>(null);
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[review,setReview]=useState(false),[detail,setDetail]=useState<{batch:MovementBatch;step?:MovementResult}|null>(null),[filter,setFilter]=useState<"all"|MovementStep["kind"]>("all"),[group,setGroup]=useState(false);
 const [saved,setSaved]=useState<Draft|null>(()=>{try{return JSON.parse(localStorage.getItem(key)||"null")}catch{return null}});
 const [showOriginal,setShowOriginal]=useState(false);
 const [list,setList]=useState(false),[historyPaper,setHistoryPaper]=useState(false);
 const formRef=useRef<HTMLDivElement>(null);
 const blocked=movementUnavailable(invoice);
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
 const display=showOriginal?(invoice.salesReturnBase?{...invoice,items:invoice.salesReturnBase.items,invoiceExtras:invoice.salesReturnBase.invoiceExtras?{...invoice.invoiceExtras,...invoice.salesReturnBase.invoiceExtras}:invoice.invoiceExtras,grandTotal:invoice.salesReturnBase.total,paidAmount:invoice.salesReturnBase.paid,remainingAmount:Math.max(0,invoice.salesReturnBase.total-invoice.salesReturnBase.paid)}:invoice):effective;
 const doc=useMemo(()=>{
   const sheet=invoicePaper(display);
   if(!showOriginal){
     // Current goods rather than the old historical gross quantities plus adjustment rows.
     const current=liveMovementRows(display);
     const ordinaryIds=new Set(returnGoods(display).map(r=>r.id));
     sheet.rows=sheet.rows.flatMap(r=>ordinaryIds.has(r.id)?current.filter(x=>x.id===r.id).map(x=>({...x,unit:x.unit||""})):r.isSalesReturnAdjustment||(r.quantity>0&&r.productId&&display.items.some(x=>x.id===r.id)&&availableReturnQuantity(display,display.items.find(x=>x.id===r.id)!)<=0)?[]:[r]);
   }
   const d=sheetDoc(customer,sheet),t=showOriginal&&invoice.salesReturnBase?{sales:invoice.salesReturnBase.total,paid:invoice.salesReturnBase.paid,remaining:Math.max(0,invoice.salesReturnBase.total-invoice.salesReturnBase.paid)}:getInvoiceLedgerTotals(display);
   d.totals=[["الإجمالي",t.sales],["المسدّد",t.paid],["المتبقي",t.remaining]];d.fields={...d.fields,"الصافي":t.sales,"قبل الخصم":t.sales};return d;
 },[display,showOriginal,customer,invoice.salesReturnBase]);
 const resetForm=()=>{setMode(null);setRowId("");setProductId("");setEdit(null);setQ("1");setPrice("");setDiscount("0");setQuery("")};
 const saveDraft=()=>{try{localStorage.setItem(key,JSON.stringify(draft));setSaved(draft);setMessage("حُفظت المسودة على هذا الجهاز؛ دون أثر مالي أو مخزني.");return true}catch{setMessage("تعذر حفظ المسودة على الجهاز.");return false}};
 const clear=()=>{try{localStorage.removeItem(key)}catch{}setSaved(null);setDraft(fresh(invoice));resetForm();setReview(false);setScreen("history")};
 useEffect(()=>{
   if(screen!=="create"||!draft.steps.length)return;
   window.dispatchEvent(new CustomEvent("ledger-unsaved-change",{detail:{source:"invoice-movements",dirty:true,label:"مسودة حركات الفاتورة",save:saveDraft,cancel:clear}}));
   return ()=>window.dispatchEvent(new CustomEvent("ledger-unsaved-change",{detail:{source:"invoice-movements",dirty:false}}));
 },[draft,screen]);
 const start=()=>{if(startMovement){startMovement();return;}setDraft(fresh(invoice));setShowOriginal(false);resetForm();setScreen("create");setMessage("");setReview(false)};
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
 const records=(invoice.invoiceMovements||[]).flatMap(batch=>batch.steps.map(step=>({batch,step})));
 const filtered=records.filter(r=>filter==="all"||r.step.kind===filter).sort((a,b)=>group?title[a.step.kind].localeCompare(title[b.step.kind],"ar")||a.batch.at.localeCompare(b.batch.at):a.batch.at.localeCompare(b.batch.at));
 const print=async(rows:typeof records,kind:"print"|"pdf",single=false)=>{
   if(!rows.length)return;
   const d:Doc=invoiceMovementDocument(invoice,rows,single,base);
   const template=single?rows[0].batch.printSnapshot??movementTemplate:movementTemplate;
   try{await output(template?.design??preset("statement"),d,template?invoicePrintSettings(template,settings):settings,kind)}catch(e){setMessage(String(e))}
 };
 const selectedSet=new Set(rowId?[rowId]:[]);
 const tones=new Map<string,"green"|"red"|"purple">();
 for(const r of (preview.result?.batch.steps||[])){tones.set(r.lineId,r.kind==="return"?"red":r.kind==="price"?"purple":"green");if(r.kind==="price")tones.set(r.id+"-repriced","purple");}
 const eligible=new Set(live.filter(r=>mode==="increase"?!!r.productId:!!mode&&mode!=="add").map(r=>r.id));
 const liveRaw=effective.items.find(r=>r.id===rowId);
 const maxStock=liveRaw?availableStockReturnQuantity(effective,liveRaw):0;
 const currentRows=preview.result?.batch.steps||[];
 return <div dir="rtl" className="mx-auto max-w-5xl min-w-0 space-y-3 p-2 sm:p-4">
  <header className="flex items-center justify-between gap-2 rounded-2xl border bg-white p-3 shadow-sm"><div><h2 className="text-lg font-extrabold text-slate-900">حركات الفاتورة</h2><p className="text-xs text-slate-500">{invoice.customerName} · {invoice.invoiceNumber}</p></div><button onClick={back} className={neutral}><ArrowRight className="inline ml-1" size={15}/>الفاتورة</button></header>
  {message&&<p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">{message}</p>}
  {screen==="history"&&<>
   <section className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-blue-200 bg-blue-50 p-3">{[["قيمة الفاتورة الحالية",base.sales],["المسدّد",base.paid],["المتبقي",base.remaining],["رصيد لصالح العميل",Math.max(0,base.paid-base.sales)]].map(([label,value])=><div key={label} className="rounded-xl bg-white p-3"><p className="text-xs text-slate-500">{label}</p><b>{number(Number(value))}</b></div>)}</section>
   <div className="flex flex-wrap gap-2"><button className={primary} disabled={!!blocked} onClick={start}><Plus className="inline ml-1" size={16}/>تسجيل حركة جديدة</button><button className={neutral} onClick={openReturns}>المرتجعات والإشعارات السابقة</button>{saved&&<button className={neutral} onClick={()=>{if(saved.expected!==movementVersion(invoice)){setMessage("تغيرت الفاتورة. ابدأ مسودة جديدة بعد مراجعة الحركات السابقة.");return}setDraft(saved);setScreen("create");resetForm()}}>استعادة المسودة</button>}</div>
   {blocked&&<p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{blocked}</p>}
   <button className={neutral} onClick={()=>{setHistoryPaper(v=>!v);setShowOriginal(false)}}>{historyPaper?"إخفاء ورقة الفاتورة":"عرض ورقة الفاتورة الحالية"}</button>
   {historyPaper&&<section className={panel}><button className={neutral} onClick={()=>setShowOriginal(v=>!v)}>{showOriginal?"عرض الحالة الحالية":"عرض النسخة الأصلية"}</button><InvoicePaper design={design} doc={doc} settings={printSettings} editing={false} rows={[]} selected={-1} select={()=>{}} change={()=>{}} add={()=>{}}/></section>}
   <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold"><History className="inline ml-1" size={17}/>سجل الحركات</h3><div className="flex gap-1"><button className={neutral} disabled={!filtered.length} onClick={()=>void print(filtered,"print")}>طباعة الكشف</button><button className={neutral} disabled={!filtered.length} onClick={()=>void print(filtered,"pdf")}>PDF</button></div></div>
   <div className="flex flex-wrap gap-2"><select className={field+" max-w-52"} value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">جميع الأنواع</option>{Object.entries(title).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button className={neutral} onClick={()=>setGroup(!group)}>{group?"حسب النوع":"حسب التاريخ"}</button></div>
   <div className="overflow-x-auto"><table className="w-full text-right text-xs sm:text-sm"><thead className="bg-slate-100"><tr>{["التاريخ","الحركة","البضاعة","الفرق","الإجراءات"].map(h=><th className="p-2 whitespace-nowrap" key={h}>{h}</th>)}</tr></thead><tbody>{filtered.map(({batch,step})=><tr key={step.id} className="border-b"><td className="p-2 whitespace-nowrap">{batch.at.slice(0,10)}</td><td className="p-2 font-bold">{title[step.kind]}</td><td className="p-2">{step.name}</td><td className={"p-2 font-bold whitespace-nowrap "+color(step.delta)}>{signed(step.delta)}</td><td><button className="text-blue-700 p-2 font-bold" onClick={()=>{setDetail({batch,step});setScreen("detail");setMessage("")}}>عرض</button></td></tr>)}</tbody></table>{!filtered.length&&<p className="p-6 text-center text-sm text-slate-500">لا توجد حركات معتمدة بعد.</p>}</div></section>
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
  {screen==="detail"&&detail&&<section className={panel}><button className={neutral} onClick={()=>{setScreen("history");setDetail(null)}}>رجوع للسجل</button><h3 className="text-lg font-bold">{detail.step?title[detail.step.kind]:detail.batch.steps.length>1?"مجموعة حركات":"حركة الفاتورة"}</h3><p className="text-xs text-slate-500">{detail.step?.id||detail.batch.id} · {detail.batch.at.slice(0,10)} · {detail.batch.reason}</p>{(detail.step?[detail.step]:detail.batch.steps).map(r=><div className="rounded-xl border p-3 space-y-2" key={r.id}><b>{title[r.kind]} · {r.name}</b><div className="grid grid-cols-2 gap-2 text-sm"><p>الكمية قبل: {number(r.quantityBefore)}</p><p>الكمية بعد: {number(r.quantityAfter)}</p><p>السعر قبل: {number(r.unitPriceBefore)}</p><p>السعر بعد: {number(r.unitPriceAfter)}</p><p>قيمة الفاتورة قبل: {number(r.before)}</p><p>بعد: {number(r.after)}</p><p>فرق المبلغ: {signed(r.delta)}</p><p>المسدد: {number(r.paid)}</p><p>دخول المخزون: {number(r.stockIn)}</p><p>خروج المخزون: {number(r.stockOut)}</p></div><button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"print",true)}>طباعة المستند</button> <button className={neutral} onClick={()=>void print([{batch:detail.batch,step:r}],"pdf",true)}>تنزيل PDF</button></div>)}<p className="text-sm">القيمة بعد المجموعة {number(detail.batch.after)} · المتبقي {number(detail.batch.remaining)} · الرصيد {number(detail.batch.credit)}</p></section>}
 </div>
}
