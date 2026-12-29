import SalesReturnsWorkspace from "./SalesReturnsWorkspace";
import type {SalesReturnRequest,SalesReturnRecord,ReturnCreditRequest,ReturnCreditSettlement} from "../lib/salesReturns";
import BoundDocument from "../studio/BoundDocument";
import {captureKind,resolvedInvoicePrint} from "../studio/invoiceDesign";
import type {Adjustment} from "../lib/pos";
import type {Doc} from "../studio/model";
import Preview from "../studio/Preview";
import { sale } from "../studio/model";
import { output } from "../studio/paint";
import { invoicePrintSettings } from "../studio/invoiceDesign";
import React,{useState,useEffect,useRef} from "react";
import type {Customer,Invoice,Product,SystemSettings} from "../types";
import {activities,adjustSale,availableHolds,checkSale,day,defaultRules,drawer,now,ownerRights,posPages,round,totals,uid,
  type Hold,type Move,type PosPage,type PosRecord,type Rights,type Rules,type Session,type Shift,type Staff,type Stamp,type Terminal} from "../lib/pos";
import {usePosRecords} from "../lib/usePosRecords";
import {canCreateCreditSale} from "../lib/operationalModules";
import {methods} from "../lib/salesBranches";
import {exportElementToPDF, printElement} from "../utils/printUtils";
import SalesOperationsView from "./SalesOperationsView";

type Props={
  key?:string; account?:string; owner:string; page:PosPage; navigate:(page:string)=>void;
  invoices:Invoice[]; returnInvoices?:Invoice[]; customers:Customer[]; products:Product[]; settings:SystemSettings;
  addInvoice:(invoice:Omit<Invoice,"id"|"createdAt">)=>Invoice;
  updateInvoice:(invoice:Invoice)=>Promise<void>;
  commitReturn:(id:string,request:SalesReturnRequest)=>Promise<SalesReturnRecord>;
  settleReturnCredit:(id:string,request:ReturnCreditRequest)=>Promise<ReturnCreditSettlement>;
  addCustomer:(c:Omit<Customer,"id"|"createdAt">)=>Customer;
  updateProduct:(product:Product)=>void; openInvoice:(c:string,i:string)=>void;
};
const panel="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const field="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-normal";
const btn="rounded-xl bg-[#08245c] px-4 py-3 font-bold text-white disabled:opacity-40";
const link="rounded-xl border border-blue-200 bg-white px-3 py-2 font-bold text-blue-800 disabled:opacity-40";
const grid="grid grid-cols-2 gap-3 sm:grid-cols-3";
const permissions:Record<keyof Rights,string>={sell:"البيع",credit:"الآجل والأقساط",discount:"الخصم",returns:"المرتجعات والاستبدال",drawer:"إيداع وسحب",reports:"التقارير والأرباح"};
const dateTime=(d:string)=>new Date(d).toLocaleString("ar-IQ-u-nu-latn",{dateStyle:"short",timeStyle:"short"});
const read=(f:FormData,k:string)=>String(f.get(k)||"").trim();
function number(f:FormData,k:string){
  const v=read(f,k);
  if(!v || !Number.isFinite(+v) || +v<0)throw Error("تحقق من المبلغ.");
  return round(+v);
}
function Form({save,children,label,disabled=false}:{key?:string;save:(data:FormData)=>void|Promise<void>;children?:React.ReactNode;label:string;disabled?:boolean}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  return <form className={panel} onSubmit={async e=>{
    e.preventDefault();if(busy||disabled)return;
    const form=e.currentTarget;
    setError("");setBusy(true);
    try{await save(new FormData(form));}
    catch(err){setError(err instanceof Error?err.message:"تعذّر الحفظ.");}
    finally{setBusy(false);}
  }}>{children}{error && <p role="alert" className="text-rose-700">{error}</p>}
    <button disabled={busy||disabled} className={btn}>{busy?"جارٍ الحفظ…":label}</button></form>;
}
function Amount({name,label}:{name:string;label:string}){
  return <label className="block">{label}<input className={field} name={name} type="number" min="0" step=".01" required inputMode="decimal"/></label>;
}
export default function PosWorkspace({account,owner,page,navigate,invoices,returnInvoices,customers,products,settings,addInvoice,updateInvoice,addCustomer,updateProduct,openInvoice,commitReturn,settleReturnCredit}:Props){
  const {records,device,ready,error,put}=usePosRecords(account);
  const [message,say]=useState("");
  const [resume,setResume]=useState("");
  const [version,bump]=useState(0);
  const [receipt,show]=useState<Invoice|null>(null);
  const [staffId,choose]=useState("");
  const [invoiceId,pick]=useState("");
  const [line,setLine]=useState("");
  const [qty,setQty]=useState("1");
  const [swap,setSwap]=useState("");
  const [returnMode,setReturnMode]=useState<"common"|"legacy">("common");
  const [units,setUnits]=useState("1");
  const [method,setMethod]=useState("نقدي");
  const [filters,filter]=useState({from:"",to:"",operator:"",terminal:"",shift:"",method:"",session:"",q:""});
  const receiptPrint=React.useMemo(()=>resolvedInvoicePrint(receipt??undefined,settings),[receipt,settings]);
  const autoPrint=useRef(false);
  const print=(id:string,title:string)=>printElement(id,{title}).catch(()=>say("تعذّرت الطباعة. أعد المحاولة من سجل البيع."));
  async function exportReceipt(invoice: Invoice, mode: "print" | "pdf") {
    try {
      const snap = resolvedInvoicePrint(invoice,settings);
      if (snap) await output(snap.design, sale(invoice, customers.find(c => c.id === invoice.customerId), products), invoicePrintSettings(snap, settings), mode);
      else if (mode === "pdf") await exportElementToPDF("pos-receipt", { filename: invoice.invoiceNumber });
      else await printElement("pos-receipt", { title: invoice.invoiceNumber });
    } catch { say(mode === "pdf" ? "تعذّر تنزيل ملف PDF." : "تعذّرت الطباعة. أعد المحاولة من سجل البيع."); }
  }
  useEffect(()=>{
    if(receipt) document.getElementById("pos-top")?.scrollIntoView({block:"start"});
    if(receipt && autoPrint.current){autoPrint.current=false;void exportReceipt(receipt, "print");}
  },[receipt]);
  useEffect(()=>{say("");show(null);if(page!=="pos")setResume("");},[page]);
  const money=(n:number)=>round(n).toLocaleString("en-US",{maximumFractionDigits:2})+" "+settings.currency;
  const byKind=<T extends PosRecord,>(kind:T["kind"])=>records.filter(r=>r.kind===kind) as T[];
  const rules=byKind<Rules>("rules")[0]||defaultRules;
  const devices=byKind<Terminal>("device");
  const terminal=devices.find(d=>d.id===device) || {id:device,kind:"device" as const,at:now(),name:"جهاز "+device.slice(0,6),enabled:true};
  const staff=byKind<Staff>("staff"), shifts=byKind<Shift>("shift"), sessions=byKind<Session>("session");
  const moves=byKind<Move>("move");
  const session=sessions.find(s=>s.device===device&&!s.closed);
  const employee=staff.find(s=>s.id===session?.staff);
  const rights=employee?.rights||ownerRights;
  const operator=session?.operator||owner;
  const stamp=():Stamp=>({device,terminal:terminal.name,session:session?.id||"",staff:session?.staff||"",operator,shift:session?.shift||"",at:now(),day:day()});
  const rows=activities(invoices);
  const held=availableHolds(byKind<Hold>("hold"),invoices);
  const draft=held.find(h=>h.id===resume);
  const summary=session?drawer(session,rows,moves):null;
  const posSales=invoices.filter(i=>i.pos);
  const selected=posSales.find(i=>i.id===invoiceId);
  const replacement=products.find(p=>p.id===swap);
  const returnPrint=React.useMemo(()=>captureKind(settings,"salesReturns"),[settings]);
  function returnDoc(i:Invoice,a:Adjustment):Doc{
    return {id:a.id,reference:a.id,title:"مرتجع نقطة بيع",label:a.description,date:a.at,party:i.customerName,
      headers:["البيان","الكمية","سعر الوحدة الأصلي","الخصم","حالة البضاعة","الصافي"],rows:[[a.description,"","","","",a.returned]],
      totals:[["قيمة المرتجع",a.returned],["قيمة البديل",a.replacement],[a.change<0?"المردود للعميل":"المحصّل",Math.abs(a.change)]],note:a.method,fields:{"رقم الفاتورة الأصلية":i.invoiceNumber,"رقم المرتجع":a.id,"طريقة رد المبلغ":a.method}};
  }
  let returnDraft:Doc|undefined;
  const adjust=()=>{
    if(!selected || (swap && !replacement))throw Error("اختر الفاتورة والبديل.");
    const adjusted=adjustSale(selected,line,+qty,replacement,+units,method,stamp());
    if(returnPrint)adjusted.posAdjustments.at(-1)!.printSnapshot=returnPrint;
    return adjusted;
  };
  let preview="";
  if(page==="pos-returns" && selected && line){
    try{
      const next=adjust();
      returnDraft=returnDoc(selected,next.posAdjustments.at(-1)!);
      const change=next.posAdjustments!.at(-1)!.change;
      preview=(change<0?"إرجاع للعميل ":change>0?"تحصيل من العميل ":"فرق الدفع ")+money(Math.abs(change))+" · المتبقي "+money(next.remainingAmount);
    }catch(err){preview=err instanceof Error?err.message:"تحقّق من البيانات.";}
  }
  const save=(row:PosRecord,msg="تم الحفظ.")=>{put(row);say(msg);bump(n=>n+1);};
  const go=(dest:PosPage)=><button className={link} onClick={()=>navigate(dest)}>{posPages[dest]}</button>;
  function ensureDevice(){
    if(!devices.some(d=>d.id===device))put(terminal);
  }
  const stateError=!terminal.enabled?"هذا الجهاز معطّل.":session?.staff && !employee?.enabled?"الموظف غير مفعّل.":rules.requireSession && !session?"افتح جلسة لهذا الجهاز أولاً.":"";
  function complete(data:Omit<Invoice,"id"|"createdAt">){
    if(stateError)throw Error(stateError);
    if(resume && !draft)throw Error("الفاتورة المعلقة غير متاحة.");
    const discount=-data.items.filter(i=>i.isDiscountRow).reduce((n,i)=>n+i.total,0);
    checkSale(data.grandTotal+discount,discount,data.remainingAmount>0,rights,rules.maxDiscount);
    ensureDevice();
    if(data.customerId==="walk-in"){
      if(!rules.walkIn || data.remainingAmount>0)throw Error("اختر عميلاً مسجلاً.");
      const guest=customers.find(c=>c.posWalkIn) || addCustomer({name:"زبون عابر",phone:"",posWalkIn:true});
      data={...data,customerId:guest.id,customerName:guest.name};
    }
    const issued=addInvoice({...data,employeeName:operator,pos:{...stamp(),total:data.grandTotal,paid:data.paidAmount,
      cost:data.items.reduce((n,i)=>n+(i.unitCost||0)*i.quantity,0),method:data.initialPaymentMethod||"نقدي",discount,
      ...(draft?{heldId:draft.id}:{})}});
    // The invoice itself consumes the hold even when cleanup storage is full.
    if(draft)try{put({...draft,cancelled:true});}catch{ /* availableHolds also checks heldId */ }
    setResume("");bump(n=>n+1);autoPrint.current=rules.print;show(issued);
    say("تم إصدار الفاتورة "+issued.invoiceNumber);
    return issued;
  }
  const cards=(values:Record<string,string|number>)=><div className={grid}>{Object.entries(values).map(([k,v])=>
    <div key={k} className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-600">{k}</div>
    <b className="mt-1 block break-words text-base text-blue-950"><bdi>{v}</bdi></b></div>)}</div>;
  const stats=(list:typeof rows)=>{
    const t=totals(list);
    return cards({"عدد الفواتير":t.count,"المبيعات والبدائل":money(t.sales),"المرتجعات":money(t.returns),"صافي البيع":money(t.net),
      "صافي المقبوض":money(t.received),"نقداً":money(t.cash),"الخصومات":money(t.discount),...(rights.reports?{"إجمالي الربح":money(t.profit)}:{})});
  };
  const filtered=rows.filter(r=>(rights.reports || r.session===session?.id) && (!filters.from||r.day>=filters.from)&&(!filters.to||r.day<=filters.to)&&
    (!filters.q||[r.invoice.invoiceNumber,r.invoice.customerName,r.description].join(" ").toLowerCase().includes(filters.q.toLowerCase())) &&
    (["operator","terminal","shift","method","session"] as const).every(k=>!filters[k]||filters[k]===r[k]));
  const staffOptions=staff.filter(s=>s.enabled).map(s=><option key={s.id} value={s.id}>{s.name}</option>);
  const noSession=<div className={panel}><p>افتح جلسة لاحتساب حركة الدرج من وقت الفتح.</p>{go("pos-sessions")}</div>;
  const unavailable=(text:string)=><div role="status" className={panel}>{text}</div>;
  const denied=unavailable("هذه العملية غير متاحة لصلاحيات الموظف في الجلسة الحالية.");
  function body(){
    if(!ready)return error?null:unavailable("جارٍ تحميل نقطة البيع…");
    if(session?.staff && ["pos-staff","pos-settings","pos-shifts","pos-devices"].includes(page))return denied;
    switch(page){
      case "pos-dashboard":return <>
        <div className="flex flex-wrap gap-2">{go("pos")}{go("pos-held")}{go("pos-sessions")}</div>
        <h3 className="font-bold">عمليات اليوم · {day()}</h3>
        {rights.reports?stats(rows.filter(r=>r.day===day())):denied}
        {cards({"الجلسات المفتوحة":sessions.filter(s=>!s.closed).length,"المعلّقة":held.length,"الأجهزة المسجلة":devices.length})}
        {!session && <p className={panel}>افتح جلسة قبل أول بيع حتى تدخل المقبوضات في مطابقة الدرج.</p>}
        {session && summary && <div className={panel}>المتوقع في الدرج · {money(summary.expected)} {go("pos-cash")}</div>}
      </>;
      case "pos":return draft && draft.draft.mode!=="cash" && (!rules.credit||!rights.credit||!canCreateCreditSale(settings))?unavailable("البيع الآجل غير مفعّل لهذه الجلسة. الفاتورة ما زالت معلّقة."):stateError?unavailable(stateError):!rights.sell?denied:resume&&!draft?unavailable("هذه الفاتورة لم تعد معلّقة."):<>
        {draft && <p className={panel}>استكمال فاتورة معلّقة · {dateTime(draft.at)}</p>}
        <SalesOperationsView key={device+":"+resume+":"+version} mode="pos" products={products} invoices={invoices}
          customers={customers.filter(c=>!c.posWalkIn)} settings={settings} onAddInvoice={complete}
          onUpdateProduct={updateProduct} onUpdateInvoice={updateInvoice} onOpenInvoice={openInvoice}
          till={{draft:draft?.draft,allowCredit:rules.credit&&rights.credit,allowDiscount:rights.discount,
            walkIn:rules.walkIn,guest:()=>({id:"walk-in",name:"زبون عابر",phone:"",createdAt:now()}),
            hold:cart=>{ensureDevice();save({kind:"hold",id:resume||uid(),device,operator,at:now(),draft:cart},"عُلّقت الفاتورة دون تغيير المخزون.");setResume("");show(null);}
          }}/>
      </>;
      case "pos-held":return !held.length?unavailable("لا توجد فواتير معلّقة."):<>{held.map(h=>
        <article key={h.id} className={panel}><b>{customers.find(c=>c.id===h.draft.customerId)?.name||"بدون اسم"} · {dateTime(h.at)}</b>
          <p>{h.operator} · {money(h.draft.cart.reduce((n,i)=>n+i.total,0)-Number(h.draft.discount))}</p>
          <p>{h.draft.cart.map(i=>i.details+" × "+i.quantity).join("، ")}</p>
          {h.device!==device?<p>استكملها من الجهاز الذي علّقها.</p>:<div className="flex gap-2">
            <button className={btn} disabled={!rights.sell||!!stateError} onClick={()=>{setResume(h.id);navigate("pos");}}>استكمال البيع</button>
            <button className={link} disabled={!rights.sell} onClick={()=>{if(confirm("إلغاء الفاتورة المعلقة؟"))save({...h,cancelled:true});}}>إلغاء</button>
          </div>}
        </article>)}</>;
      case "pos-history":case "pos-reports":return !rights.reports&&page==="pos-reports"?denied:<>
        <div className={panel}>
          <input className={field} type="search" placeholder="رقم الفاتورة أو اسم العميل" value={filters.q} onChange={e=>filter({...filters,q:e.target.value})}/>
          <div className={grid}>{(["from","to"] as const).map(k=><label key={k}>{k==="from"?"من":"إلى"}<input type="date" className={field} value={filters[k]} onChange={e=>filter({...filters,[k]:e.target.value})}/></label>)}
          {(["operator","terminal","shift","method","session"] as const).map((k,j)=><label key={k}>{["الموظف","الجهاز","الوردية","طريقة الدفع","الجلسة"][j]}
            <select className={field} value={filters[k]} onChange={e=>filter({...filters,[k]:e.target.value})}><option value="">الكل</option>
            {[...new Set(rows.map(r=>r[k]).filter(Boolean))].map(v=><option key={v} value={v}>{k==="session"?v.slice(0,8):v}</option>)}</select></label>)}</div>
          <button className={link} onClick={()=>void print("pos-report",posPages[page])}>طباعة النتائج</button>
        </div>
        <div id="pos-report" className="space-y-3" dir="rtl"><h3 className="font-bold">{posPages[page]} · {settings.companyName}</h3>
          {page==="pos-reports" && stats(filtered)}
          {!filtered.length && <p>لا توجد عمليات مطابقة.</p>}
          {filtered.map(r=><article key={r.isSale?r.invoice.id:r.invoice.id+r.at} className={panel}>
            <b>{r.invoice.invoiceNumber} · {r.invoice.customerName}</b><p>{r.description} · {dateTime(r.at)}</p>
            <p>{r.terminal} · {r.operator} · {r.shift} · {r.method}</p>
            <p>صافي الحركة {money(r.sale-r.returned)} · المقبوض {money(r.received)}</p>
            <div className="no-print flex flex-wrap gap-2"><button className={link} onClick={()=>{show(r.invoice);document.getElementById("pos-top")?.scrollIntoView();}}>عرض الفاتورة</button>
              <button className={link} onClick={()=>{pick(r.invoice.id);setLine("");navigate("pos-returns");}}>إرجاع أو استبدال</button></div>
          </article>)}
        </div>
      </>;
      case "pos-returns":return !rights.returns?denied:stateError?unavailable(stateError):<>
        <div className="flex flex-wrap gap-2"><button className={returnMode==="common"?btn:link} onClick={()=>setReturnMode("common")}>مرتجع جديد</button><button className={returnMode==="legacy"?btn:link} onClick={()=>setReturnMode("legacy")}>الاستبدال والسجل السابق</button></div>
        {returnMode==="common"?<SalesReturnsWorkspace key={invoiceId||"pos-returns"} invoices={returnInvoices||invoices} customers={customers} products={products} settings={settings} initialInvoiceId={invoiceId||undefined} commit={async(id,req)=>{ensureDevice();return commitReturn(id,req)}} settleCredit={settleReturnCredit} openInvoice={openInvoice} openPos={()=>{}} posContext={{stamp,walkInIds:customers.filter(c=>c.posWalkIn).map(c=>c.id)}}/>:<>
        <Form label="اعتماد الاستبدال" disabled={!line || !swap || !!selected?.installments?.length || !!selected?.salesReturns?.length} save={async()=>{
          ensureDevice();const next=adjust();await updateInvoice(next);setLine("");setSwap("");setQty("1");setUnits("1");say("تم تحديث الفاتورة والمخزون.");show(next);
        }}>
          <label>فاتورة نقطة البيع<select className={field} required value={invoiceId} onChange={e=>{pick(e.target.value);setLine("");setSwap("");}}>
            <option value="">اختر الفاتورة</option>{posSales.map(i=><option key={i.id} value={i.id}>{i.invoiceNumber} · {i.customerName}</option>)}</select></label>
          {selected?.salesReturns?.length?<p>لهذه الفاتورة مرتجع موثّق؛ استخدم المرتجع الجديد وبيعاً مستقلاً مع تسوية الرصيد بدل تعديل المستند.</p>:selected?.installments?.length?<p>الفواتير المرتبطة بجدول تقسيط غير متاحة للاستبدال هنا.</p>:<>
          <label>البضاعة المرتجعة<select className={field} required value={line} onChange={e=>{setLine(e.target.value);setSwap("");}}>
            <option value="">اختر الصنف</option>{selected?.items.filter(i=>i.productId && !i.isPaymentRow && i.quantity>0).map(i=><option key={i.id} value={i.id}>{i.details} · {i.quantity}</option>)}</select></label>
          <label>الكمية المرتجعة<input className={field} type="number" min="0.001" step="any" required value={qty} onChange={e=>setQty(e.target.value)}/></label>
          <label>البديل<select className={field} value={swap} onChange={e=>setSwap(e.target.value)}>
            <option value="">اختر البضاعة البديلة</option>{products.filter(p=>p.quantity>0 && p.id!==selected?.items.find(i=>i.id===line)?.productId).map(p=>
              <option key={p.id} value={p.id}>{p.name} · {money(p.salePrice)}</option>)}</select></label>
          {swap && <label>كمية البديل<input type="number" className={field} min="0.001" step="any" required value={units} onChange={e=>setUnits(e.target.value)}/></label>}
          <label>طريقة دفع الفرق<select className={field} value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(m=><option key={m}>{m}</option>)}</select></label>
          <p className="font-bold text-blue-800">{preview}</p>{returnDraft&&<BoundDocument draft settings={settings} snapshot={returnPrint} doc={returnDraft}/>}</>}
        </Form>
        {rows.filter(r=>!r.isSale&&!r.invoice.salesReturns?.some(s=>s.id===(r as typeof r&{id?:string}).id||s.creditSettlements?.some(e=>e.id===(r as typeof r&{id?:string}).id))).map(r=><div className={panel} key={r.invoice.id+r.at}>{r.invoice.invoiceNumber} · {r.description} · {money(r.returned)} · {dateTime(r.at)}
          {r.invoice.posAdjustments?.filter(a=>a.at===r.at&&(returnPrint||a.printSnapshot)).map(a=><BoundDocument key={a.id} settings={settings} snapshot={returnPrint??a.printSnapshot} doc={returnDoc(r.invoice,a)}/> )}</div>)}
        </>}
      </>;
      case "pos-cash":return !session||!summary?noSession:<>
        {cards({"رصيد الفتح":money(session.opening),"صافي النقد من البيع":money(summary.cash),"صافي الإيداع والسحب":money(summary.manual),"المتوقع في الدرج":money(summary.expected)})}
        {rights.drawer && terminal.enabled && <Form key={String(version)} label="تسجيل الحركة" save={f=>{
          const amount=number(f,"amount")*(read(f,"type")==="in"?1:-1);
          const reason=read(f,"reason");
          if(!amount||!reason||summary.expected+amount<0)throw Error("تحقق من المبلغ والسبب والرصيد المتاح.");
          save({kind:"move",id:uid(),session:session.id,amount,at:now(),reason});
        }}><p className="text-sm">لحركة النقد اليدوية فقط. لا تكرر تسجيل مبالغ البيع أو المرتجعات.</p>
          <select className={field} name="type"><option value="in">إيداع</option><option value="out">سحب</option></select>
          <Amount name="amount" label="المبلغ"/><input name="reason" className={field} required placeholder="سبب الحركة"/>
        </Form>}
        {moves.filter(m=>m.session===session.id).map(m=><div className={panel} key={m.id}>{m.reason} · {money(m.amount)} · {dateTime(m.at)}</div>)}
        {go("pos-sessions")}
      </>;
      case "pos-sessions":return <>
        {session && summary?<Form key="close" label="إغلاق الجلسة" save={f=>{
          const counted=number(f,"counted");save({...session,counted,expected:summary.expected,closed:now()},"أغلقت الجلسة. الفرق "+money(counted-summary.expected));
        }}><h3>الجلسة {session.id.slice(0,8)} · {session.operator} · {session.shift}</h3>
          <p>المتوقع في الدرج {money(summary.expected)}</p><Amount name="counted" label="المبلغ الموجود فعلياً عند الإغلاق"/>
        </Form>:<Form key="open" label="فتح جلسة" disabled={!terminal.enabled} save={f=>{
          const member=staff.find(s=>s.id===staffId && s.enabled);
          if(staffId&&!member)throw Error("اختر موظفاً مفعّلاً.");
          ensureDevice();
          save({kind:"session",id:uid(),device,terminal:terminal.name,at:now(),opening:number(f,"opening"),
            staff:staffId,operator:member?.name||owner,shift:read(f,"shift")},"فُتحت الجلسة.");
        }}>
          <label>الموظف<select className={field} value={staffId} onChange={e=>choose(e.target.value)}><option value="">صاحب المحل</option>{staffOptions}</select></label>
          <label>الوردية<select className={field} name="shift"><option value="">دون وردية</option>{shifts.filter(s=>s.enabled&&s.staff===staffId).map(s=><option key={s.id} value={s.name}>{s.name} · {s.start} – {s.end}</option>)}</select></label>
          <Amount label="رصيد الدرج عند الفتح" name="opening"/>
        </Form>}
        <h3 className="font-bold">سجل الجلسات</h3>
        {sessions.map(s=><details className={panel} key={s.id}>
          <summary className="cursor-pointer">{s.id.slice(0,8)} · {s.operator} · {s.terminal} · {s.closed?"مغلقة":"مفتوحة"}</summary>
          <p>{s.shift} · {dateTime(s.at)} {s.closed && " — "+dateTime(s.closed)}</p>
          <p>الافتتاحي {money(s.opening)} · المتوقع {money(s.expected??drawer(s,rows,moves).expected)}</p>
          {s.closed && <p>الفعلي {money(s.counted!)} · {s.counted===s.expected?"متطابق":s.counted!<s.expected!?"عجز":"زيادة"} {money(Math.abs(s.counted!-s.expected!))}</p>}
          {moves.filter(m=>m.session===s.id).map(m=><p key={m.id}>{m.reason} · {money(m.amount)}</p>)}
        </details>)}
      </>;
      case "pos-shifts":return <>
        <Form key={String(version)} label="إضافة وردية" save={f=>{
          const name=read(f,"name"),start=read(f,"start"),end=read(f,"end");
          if(!name||start===end)throw Error("أدخل اسماً ووقتين مختلفين.");
          save({kind:"shift",id:uid(),at:now(),name,start,end,staff:read(f,"staff"),enabled:true});
        }}><input name="name" className={field} required placeholder="اسم الوردية"/><select className={field} name="staff"><option value="">صاحب المحل</option>{staffOptions}</select>
          <div className={grid}><label>من<input type="time" name="start" className={field} required/></label><label>إلى<input type="time" name="end" className={field} required/></label></div>
        </Form>
        {shifts.map(s=><div key={s.id} className={panel}>{s.name} · {staff.find(m=>m.id===s.staff)?.name||owner} · {s.start} – {s.end} <button className={link} onClick={()=>save({...s,enabled:!s.enabled})}>{s.enabled?"إيقاف":"تفعيل"}</button></div>)}
      </>;
      case "pos-devices":return <>
        <Form key={terminal.name} label="حفظ اسم هذا الجهاز" save={f=>{
          const name=read(f,"name");if(!name)throw Error("أدخل اسم الجهاز.");save({...terminal,name});
        }}><input className={field} name="name" required defaultValue={terminal.name}/></Form>
        {[terminal,...devices.filter(d=>d.id!==device)].map(d=><div className={panel} key={d.id}>
          <b>{d.name} {d.id===device && "· هذا الجهاز"}</b><p>{d.enabled?"مفعّل":"معطّل"} · {sessions.some(s=>s.device===d.id&&!s.closed)?"جلسة مفتوحة":"دون جلسة"}</p>
          <button className={link} onClick={()=>save({...d,enabled:!d.enabled})}>{d.enabled?"تعطيل البيع":"تفعيل البيع"}</button>
        </div>)}
      </>;
      case "pos-staff":return <>
        <p className="text-sm">حدّد صلاحيات الموظف داخل نقطة البيع ثم اختره عند فتح الجلسة. هذه الملفات لا تنشئ حسابات دخول مستقلة.</p>
        {[undefined,...staff].map((s:Staff|undefined)=><Form key={s?.id||String(version)} label={s?"حفظ الصلاحيات":"إضافة موظف"} save={f=>{
          const name=read(f,"name");if(!name||staff.some(m=>m.id!==s?.id&&m.name===name))throw Error("أدخل اسماً غير مكرّر.");
          const granted={...ownerRights};for(const k of Object.keys(granted) as (keyof Rights)[])granted[k]=f.has(k);
          save({kind:"staff",id:s?.id||uid(),at:s?.at||now(),name,enabled:f.has("enabled"),rights:granted});
        }}>
          <input name="name" required placeholder="اسم الموظف" defaultValue={s?.name} className={field}/>
          <label><input name="enabled" type="checkbox" defaultChecked={s?.enabled??true}/> مفعّل</label>
          <div className={grid}>{(Object.keys(permissions) as (keyof Rights)[]).map(k=><label key={k}><input type="checkbox" name={k} defaultChecked={s?.rights[k]??(k==="sell")}/> {permissions[k]}</label>)}</div>
        </Form>)}
      </>;
      case "pos-settings":return <Form label="حفظ إعدادات نقاط البيع" save={f=>{
        const maxDiscount=number(f,"max");if(maxDiscount>100)throw Error("الحد الأقصى 100%.");
        save({id:"rules",kind:"rules",at:now(),maxDiscount,credit:f.has("credit"),walkIn:f.has("walkIn"),requireSession:f.has("requireSession"),print:f.has("print")});
      }}>
        {(["walkIn","credit","requireSession","print"] as const).map((k,j)=><label key={k} className="block py-2"><input type="checkbox" defaultChecked={rules[k]} name={k}/> {["السماح بزبون عابر للبيع النقدي","السماح بالبيع الآجل والتقسيط","اشتراط فتح جلسة قبل البيع والإرجاع","طلب الطباعة بعد البيع"][j]}</label>)}
        {!canCreateCreditSale(settings)&&<p>البيع الآجل معطّل في إعدادات النشاط.</p>}
        <label>أقصى خصم (%)<input type="number" className={field} name="max" min="0" max="100" step=".01" defaultValue={rules.maxDiscount} required/></label>
      </Form>;
    }
  }
  return <div dir="rtl" id="pos-top" className="mx-auto max-w-6xl space-y-4 text-right text-slate-900">
    <header className="space-y-3 rounded-2xl bg-[#08245c] p-4 text-white">
      <h2 className="text-lg font-extrabold">{posPages[page]}</h2>
      <p className="text-sm">{terminal.name} · {operator} · {session?"جلسة "+session.id.slice(0,8):"دون جلسة"}</p>
      <div className="flex flex-wrap gap-2">{(["pos-dashboard","pos","pos-held","pos-sessions"] as const).filter(k=>k!==page).map(k=><React.Fragment key={k}>{go(k)}</React.Fragment>)}</div>
    </header>
    {page==="pos" && !session && !rules.requireSession && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">أنت تبيع دون جلسة. تُسجّل الفاتورة في المبيعات والتقارير ولا تدخل في مطابقة درج جلسة لاحقة.</p>}
    {error&&<p role="alert" className="text-rose-700">{error}</p>}
    {message&&<p role="status" className="rounded-xl bg-blue-50 p-3 text-blue-900">{message}</p>}
    {receipt&&<div className={panel}>{receiptPrint ?
      <><p className="font-bold">القالب: {receiptPrint.name}</p><Preview design={receiptPrint.design}
        doc={sale(receipt, customers.find(c => c.id === receipt.customerId), products)} settings={invoicePrintSettings(receiptPrint, settings)}/></> : <article id="pos-receipt" dir="rtl" className="mx-auto max-w-md space-y-2">
      <h3 className="text-center font-bold">{settings.companyName} · {receipt.invoiceNumber}</h3>
      <p>{receipt.customerName} · {receipt.date} · {receipt.employeeName}</p>
      {receipt.items.filter(i=>!i.isPaymentRow&&!i.isSeparator&&!i.isRemainingRow).map(i=><div className="flex justify-between gap-2" key={i.id}><span>{i.details} {i.quantity>0&&" × "+i.quantity}</span><bdi>{money(i.total)}</bdi></div>)}
      <p>الإجمالي {money(receipt.grandTotal)} · المسدّد {money(receipt.paidAmount)} · المتبقي {money(receipt.remainingAmount)}</p>
      <p>{receipt.notes}</p></article>}
      <div className="flex gap-2"><button className={btn} onClick={()=>void exportReceipt(receipt, "print")}>طباعة الوصل</button>
        <button className={link} onClick={()=>void exportReceipt(receipt, "pdf")}>تنزيل PDF</button>
        <button className={link} onClick={()=>show(null)}>إغلاق</button></div>
    </div>}
    <React.Fragment key={page}>{body()}</React.Fragment>
  </div>;
}
