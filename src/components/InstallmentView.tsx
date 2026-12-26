import {installmentReceipts,paymentTiming,installmentSummary} from "../lib/receiptTimeline";
import {receiptNumber} from "../lib/receiptHistory";
import {createPortal} from "react-dom";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowRight,ArrowLeft,MoreVertical,Eye,Wallet,Pencil,Bell,Printer,Share2,X} from "lucide-react";
import type {AccountingInvoicePaymentEntry as Payment, InstallmentInfo} from "../types";

export type DetailActions={
  onInvoice?:()=>void;
  printPlan?:(element:HTMLElement)=>Promise<void>;
  printReceipt?:(element:HTMLElement)=>Promise<void>;
  onInfo?:(info:InstallmentInfo)=>void;
  onAmount?:(id:string)=>void;
  onReceiptInfo?:(id:string,patch:Pick<Payment,"notes"|"attachments">)=>void;
  onFiles?:(id:string,files:File[],receiptId?:string)=>Promise<void>;
  pending?:boolean;
  invoiceName?:string;
};
type Props=DetailActions & {
  dialogTitle?:string; resetDialog?:()=>void;
  invoiceBalances:{before:number;after:number;otherReceipts:boolean}|null;
  row:{id:string;amount:number;paid:number;remaining:number;status:string;dueDate:string;returnCreditApplied?:number};
  number:number;count:number;today:string;customer?:string;info:InstallmentInfo;
  receipts:{entry:Payment;portion:number}[];
  navigate:(index:number)=>void;close:()=>void;pay?:()=>void;children:ReactNode;disabled?:boolean;
};
const money=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2})+" د.ع";
const tabs=["معلومات التسديد","ملاحظات القسط","مرفقات القسط","التذكيرات","سجل التعديلات"];
const action="flex w-full items-center gap-3 rounded-lg p-3 text-start font-bold text-slate-800 hover:bg-blue-50 [&>svg]:size-5 [&>svg]:text-blue-700";
const line="flex items-center justify-between gap-2";
export function InstallmentView({dialogTitle,resetDialog,invoiceBalances,navigate,onInvoice,printPlan,row,number,count,today,customer,invoiceName,printReceipt,info,receipts,close,pay,children,onInfo,onReceiptInfo,onFiles,onAmount,pending,disabled}:Props){
  const backToken=useRef("");
  const [page,setPage]=useState(false);
  const [tab,setTab]=useState(0);
  const menu=useRef<HTMLDialogElement>(null);
  const sheet=useRef<HTMLDivElement>(null);
  const printable=useRef<HTMLDivElement>(null);
  const timeline=installmentReceipts(receipts,row.amount);
  const [chosen,setChosen]=useState("");
  const current=timeline.find(r=>r.entry.id===chosen)??timeline[timeline.length-1];
  const dates=timeline.map(r=>r.entry.date);
  const strip=useRef<HTMLDivElement>(null);
  const receiptPaper=useRef<HTMLElement>(null);
  useEffect(()=>{
    const bar=strip.current;
    const selected=bar?.querySelector('[aria-pressed="true"]');
    if(!bar||!selected)return;
    const edge=bar.getBoundingClientRect(),button=selected.getBoundingClientRect();
    if(button.left<edge.left)bar.scrollLeft+=button.left-edge.left;
    if(button.right>edge.right)bar.scrollLeft+=button.right-edge.right;
  },[page,tab,current?.entry.id]);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{menu.current?.showModal()},[dialogTitle]);
  useEffect(()=>{
    if(!page)return;
    const old=document.body.style.overflow;
    document.body.style.overflow="hidden";
    // Consume only the local history entry so the ledger guard does not try to leave the customer.
    const back=(e:PopStateEvent)=>{e.stopImmediatePropagation();close()};
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!menu.current?.open)close()};
    const token=backToken.current;
    window.addEventListener("popstate",back,true);
    window.addEventListener("keydown",key);
    return ()=>{
      document.body.style.overflow=old;
      window.removeEventListener("popstate",back,true);
      window.removeEventListener("keydown",key);
      if(history.state?.qistView===token){
        const consume=(e:PopStateEvent)=>e.stopImmediatePropagation();
        window.addEventListener("popstate",consume,{capture:true,once:true});
        history.back();
        setTimeout(()=>window.removeEventListener("popstate",consume,true),1000);
      }
    };
  },[page]);
  const show=(index=0)=>{
    if(!page){
      backToken.current="qist-"+Date.now();
      history.pushState({...history.state,qistView:backToken.current},"");
    }
    setPage(true);setTab(index);setNotice("");menu.current?.close();
    requestAnimationFrame(()=>{
      sheet.current?.focus({preventScroll:true});
      if(index)sheet.current?.querySelector('nav [aria-pressed="true"]')?.scrollIntoView({block:"start",inline:"nearest"});
      else sheet.current?.scrollTo(0,0);
    });
  };
  const switchTo=(index:number)=>{
    setChosen("");setTab(0);setNotice("");navigate(index);sheet.current?.scrollTo(0,0);
  };
  const summary=installmentSummary(row.remaining,row.paid,row.dueDate,today,dates);
  const {pattern,timing,dateLabel,last,late}=summary;
  const status=row.returnCreditApplied?(row.remaining?"مسوّى جزئياً بمرتجع":"مسوّى بمرتجع"):summary.status;
  const shared=timeline.some(r=>r.entry.amount!==r.portion);
  const percent=row.amount?Math.min(row.remaining?99.99:100,Math.round(row.paid*10000/row.amount)/100):0;

  const title="القسط "+number+" من "+count;
  const details=[customer,invoiceName,title,"حالة السداد · "+status,"نمط السداد · "+pattern,"موعد السداد · "+timing,dateLabel&&dateLabel+" · "+last,"الاستحقاق "+row.dueDate,"مبلغ القسط "+money(row.amount),"المسدّد "+money(row.paid),"المتبقي "+money(row.remaining)].filter(Boolean).join("\n");
  async function share(){
    try{
      if(navigator.share)await navigator.share({title,text:details});
      else {await navigator.clipboard.writeText(details);setNotice("نُسخت تفاصيل القسط للمشاركة.");}
    }catch(e){if((e as Error).name!=="AbortError")setNotice("تعذّرت المشاركة. يمكنك نسخ التفاصيل يدوياً.");}
  }
  const set=(patch:Partial<InstallmentInfo>)=>onInfo?.({...info,...patch});
  const calendar=()=>{
    if(!info.reminder)return;
    const date=info.reminder.replace(/[-:]/g,"")+"00";
    const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d+/,"");
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Master//AR","BEGIN:VEVENT","UID:"+encodeURIComponent(row.id)+"@master","DTSTAMP:"+stamp,"DTSTART:"+date,"SUMMARY:تذكير تسديد "+title,"BEGIN:VALARM","ACTION:DISPLAY","DESCRIPTION:"+title,"TRIGGER:PT0S","END:VALARM","END:VEVENT","END:VCALENDAR",""].join("\r\n")],{type:"text/calendar;charset=utf-8"}));
    a.download="installment-"+number+".ics";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  const payLabel=row.paid?"إكمال التسديد":"تسديد القسط";
  return createPortal(<>
    <dialog key={dialogTitle||"actions"} ref={menu} dir="rtl" aria-label={dialogTitle||"إجراءات القسط"} onCancel={()=>{if(!page)close()}}
      onClick={e=>{if(e.target===e.currentTarget){const b=e.currentTarget.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom){if(page)e.currentTarget.close();else close()}}}}
      className="m-auto max-h-[86dvh] w-[94vw] max-w-sm overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/40">
      <div className={line+" border-b pb-2"}><h3 className="font-extrabold">{dialogTitle||"إجراءات القسط "+number}</h3>
        <button type="button" aria-label="إغلاق" className="rounded-full bg-slate-100 p-2" onClick={()=>page?menu.current?.close():close()}><X size={18}/></button></div>
      <div className={dialogTitle?"mt-3":"mt-2 divide-y divide-slate-100"}>
        {!dialogTitle && <>
        <button type="button" className={action+" bg-blue-50 !text-blue-700"} onClick={()=>show()}><Eye/>عرض</button>
        {pay&&row.remaining>0&&<button type="button" disabled={disabled||busy} className={action} onClick={pay}><Wallet/>{payLabel}</button>}
        {onAmount&&!disabled&&row.paid===0&&!row.returnCreditApplied&&row.remaining>0&&<button type="button" className={action} onClick={()=>{close();onAmount(row.id)}}><Pencil/>تعديل مبلغ القسط</button>}
        {row.remaining>0&&<button type="button" className={action} onClick={()=>show(3)}><Bell/>تذكير بالقسط</button>}
        {printPlan&&<button type="button" disabled={pending} className={action+" disabled:opacity-40"} onClick={async()=>{
          if(printable.current)try{await printPlan(printable.current)}catch{setNotice("تعذرت الطباعة")}
        }}><Printer/>طباعة تفاصيل القسط</button>}
        <button type="button" className={action} onClick={share}><Share2/>مشاركة تفاصيل القسط</button>
        </>}
        {children}
      </div>
      {!dialogTitle&&notice&&<p role="status">{notice}</p>}
      <div className="fixed -left-[9999px] top-0" aria-hidden="true"><div ref={printable} dir="rtl" style={{whiteSpace:"pre-line",padding:24,width:320}}>{details}</div></div>
    </dialog>
    {page&&<div dir="rtl" ref={sheet} tabIndex={-1} role="main" aria-label="تفاصيل القسط"
      className="fixed inset-0 z-[99999] overflow-y-auto overscroll-contain bg-slate-100 text-right text-sm text-slate-900 outline-none">
      <div className="mx-auto max-w-2xl space-y-4 px-4 pb-32 pt-4" style={{paddingTop:"calc(12px + env(safe-area-inset-top))"}}>
        <header className={line}>
          <button type="button" className="flex items-center gap-2 py-2 font-bold text-blue-700" onClick={close}><ArrowRight size={18}/>جدول الأقساط</button>
          <button type="button" aria-label="إجراءات" disabled={busy} onClick={()=>dialogTitle?resetDialog?.():menu.current?.showModal()} className="rounded-xl border bg-white p-2"><MoreVertical size={20}/></button>
        </header>
        <div>
          <h2 className="text-2xl font-black">{title}</h2>
          <button type="button" disabled={!onInvoice||busy} onClick={()=>{close();onInvoice?.()}} className="mt-2 text-start font-bold text-blue-700">{[customer,invoiceName].filter(Boolean).join(" · ")} ↗</button>
        </div>
        <section aria-label="معلومات القسط" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className={line}><h3 className="text-base font-extrabold">معلومات القسط</h3>
            <span className={"rounded-lg px-2 py-1 text-xs font-bold "+(!row.remaining?"bg-emerald-50 text-emerald-800":row.paid?"bg-amber-50 text-amber-900":"bg-slate-100 text-slate-700")}>حالة السداد · {status}</span></div>
          <div className="grid grid-cols-3 divide-x divide-x-reverse text-center text-xs text-slate-600">
            {([["مبلغ القسط",row.amount,"text-slate-900"],["المسدّد",row.paid,"text-emerald-700"],["المتبقي",row.remaining,"text-rose-700"]] as const).map(([name,value,color])=>
              <div key={name} className="min-w-0 px-1">{name}<strong className={"mt-1 block break-words text-sm sm:text-base "+color}>{money(value)}</strong></div>)}
          </div>
          <div><div className={line+" mb-1 text-xs font-bold text-emerald-800"}><span>نسبة التسديد</span><bdi dir="ltr">{percent}%</bdi></div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={"h-full rounded-full "+(percent===100?"bg-emerald-500":percent>=50?"bg-blue-500":"bg-amber-500")} style={{width:percent+"%"}}/></div></div>
          {invoiceBalances&&<div className="rounded-xl bg-slate-50 p-3">
            <h4 className="mb-2 text-xs font-bold text-slate-600">رصيد الفاتورة بالكامل</h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>إجمالي المتبقي قبل التسديد<strong className="mt-1 block break-words text-sm">{money(invoiceBalances.before)}</strong></div>
              <div>إجمالي المتبقي بعد التسديد<strong className="mt-1 block break-words text-sm">{money(invoiceBalances.after)}</strong></div>
            </div>
            {shared&&<p className="mt-2 text-xs text-slate-500">يشمل الرصيد كامل الوصل المشترك.</p>}
          </div>}
          <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-xs text-slate-600">
            <div><dt>تاريخ الاستحقاق</dt><dd className="mt-1 text-sm font-bold text-slate-900"><bdi>{row.dueDate}</bdi></dd></div>
            {dateLabel&&<div><dt>{dateLabel}</dt><dd className="mt-1 text-sm font-bold text-slate-900"><bdi>{last||"—"}</bdi></dd></div>}
            <div className="col-span-2 flex items-baseline gap-2"><dt>نمط السداد</dt><dd className="text-sm font-bold text-slate-900">{pattern}</dd></div>
            <div className="col-span-2 flex items-baseline gap-2"><dt className="shrink-0">موعد السداد</dt><dd className={"text-start text-sm font-bold "+(late?"text-rose-700":"text-blue-800")}>{timing}</dd></div>
          </dl>
        </section>
        <section aria-label="معلومات التسديد" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-base font-extrabold">معلومات التسديد</h3>
          {timeline.length>1&&<div ref={strip} role="group" aria-label="اختيار الدفعة" className="flex overflow-x-auto border-b">
            {timeline.map(r=><button key={r.entry.id} type="button" disabled={busy} aria-pressed={current.entry.id===r.entry.id}
              className={"flex-1 whitespace-nowrap border-b-[3px] px-4 py-2 font-bold "+(current.entry.id===r.entry.id?"border-blue-600 text-blue-700":"border-transparent text-slate-600")}
              onClick={()=>{setChosen(r.entry.id);setNotice("")}}>تسديد {r.number}</button>)}
          </div>}
          {!current?<p className="py-3 text-slate-500">لم تُسجّل أي دفعة حتى الآن.</p>:
          <div key={current.entry.id} className="space-y-3">
            <article ref={receiptPaper} dir="rtl" className="space-y-3">
              <div className="hidden print:block">{customer} · {invoiceName} · {title}</div>
              <div className="grid grid-cols-3 divide-x divide-x-reverse rounded-xl bg-blue-50 py-3 text-center text-xs text-slate-700">
                {([["المتبقي قبل التسديد",current.before],["المسدّد",current.portion],["المتبقي بعد التسديد",current.after]] as const).map(([label,value])=>
                  <div key={label} className="min-w-0 px-1"><span className="block min-h-9 sm:min-h-0">{label}</span><strong className={"mt-1 block break-words text-sm "+(label==="المسدّد"?"text-emerald-700":"text-blue-950")}>{money(value)}</strong></div>)}
              </div>
              {current.entry.amount!==current.portion&&<p className="text-xs">إجمالي الوصل المشترك {money(current.entry.amount)}</p>}
              <dl className="grid grid-cols-2 gap-3 text-xs text-slate-600">
                {[["طريقة السداد",current.entry.method],["المستلم",current.entry.receivedBy],
                  ["تاريخ السداد",current.entry.date],["وقت السداد",current.entry.time],
                  ["موعد السداد",paymentTiming(current.entry.date,row.dueDate)],
                  ["رقم الوصل",receiptNumber(current.entry)]].map(([label,value])=>
                  <div className="min-w-0" key={label}><dt>{label}</dt><dd className="mt-1 break-words text-sm font-bold text-slate-900"><bdi>{value||"—"}</bdi></dd></div>)}
              </dl>
              {current.entry.notes&&<p className="hidden print:block">{current.entry.notes}</p>}
            </article>
            <fieldset disabled={disabled||busy||!onReceiptInfo} className="min-w-0 space-y-3 border-t pt-3">
              <label className="block text-xs font-bold">ملاحظات التسديد
                <textarea rows={2} maxLength={2000} className="mt-1 w-full rounded-xl border p-2 text-sm font-normal" value={current.entry.notes||""}
                  onChange={e=>onReceiptInfo?.(current.entry.id,{notes:e.target.value})} /></label>
              <div className={line}><strong className="text-xs">مرفقات التسديد ({current.entry.attachments?.length||0})</strong>
                {onFiles&&<label className="cursor-pointer rounded-lg bg-blue-50 px-3 py-2 font-bold text-blue-700">＋ إرفاق
                  <input className="sr-only" aria-label="إرفاق ملف بالدفعة" type="file" multiple onChange={async e=>{
                    const files=Array.from(e.target.files||[]) as File[]; e.target.value=""; if(!files.length)return;
                    setBusy(true);setNotice("جارٍ رفع المرفق…");
                    try{await onFiles(row.id,files,current.entry.id);setNotice("تمت إضافة المرفق إلى مسودة الدفعة.")}
                    catch{setNotice("تعذر الرفع. تحقق من الاتصال وحجم كل ملف حتى 10 MB.")}finally{setBusy(false)}
                  }}/></label>}
              </div>
              {current.entry.attachments?.map(file=><div key={file.id} className={line}>
                <a href={file.url} target="_blank" rel="noreferrer" className="break-all text-blue-700 underline">{file.name}</a>
                <button type="button" className="text-rose-700" onClick={()=>onReceiptInfo?.(current.entry.id,{attachments:current.entry.attachments?.filter(f=>f.id!==file.id)})}>إزالة</button>
              </div>)}
            </fieldset>
            <button type="button" disabled={pending||!printReceipt} className="w-full rounded-xl border p-2 font-bold text-blue-700 disabled:opacity-50" onClick={async()=>{
              if(receiptPaper.current&&printReceipt)try{await printReceipt(receiptPaper.current)}catch{setNotice("تعذّرت طباعة الوصل.")}
            }}>طباعة وصل التسديد</button>
          </div>}
        </section>
        {notice&&<p role="status">{notice}</p>}
        {pending&&<button type="button" disabled={busy} className="rounded-lg bg-amber-50 p-2 text-amber-900" onClick={close}>تغييرات غير محفوظة · ارجع للجدول واضغط «حفظ التغييرات»</button>}
        <nav className="flex overflow-x-auto border-b border-slate-300">{tabs.map((t,i)=>i>0&&(i!==3||row.remaining>0)&&<button key={t} type="button" aria-pressed={tab===i}
          onClick={e=>{setTab(tab===i?0:i);setNotice("");e.currentTarget.scrollIntoView({inline:"nearest",block:"nearest"})}}
          className={"whitespace-nowrap border-b-[3px] px-3 py-3 font-bold "+(tab===i?"border-blue-600 text-blue-700":"border-transparent text-slate-600")}>{t}</button>)}</nav>
        {tab!==0&&<section key={row.id} className="space-y-3 rounded-2xl border bg-white p-4">
    {tab===4&&<div className="space-y-2">
      {!info.changes?.length&&<p>لا توجد تعديلات محفوظة لهذا القسط.</p>}
      {info.changes?.map((c,i)=><div key={i} className="border-b py-2"><p>{c.text}</p><small>{c.by} · <bdi>{new Date(c.at).toLocaleString("sv-SE")}</bdi></small></div>)}
    </div>}
          {onInfo&&<fieldset disabled={disabled||busy} className="min-w-0 space-y-2">
            {tab===1&&<label className="block">ملاحظات القسط
              <textarea className="mt-2 w-full rounded-xl border p-3" rows={4} maxLength={2000} value={info.note||""} onChange={e=>set({note:e.target.value})}/></label>}
            {tab===3&&row.remaining>0&&<div>موعد التذكير
          <input type="datetime-local" aria-label="تذكير بالقسط" className="mt-2 w-full min-w-0 rounded-lg border p-2" value={info.reminder||""} onChange={e=>set({reminder:e.target.value})}/>
          {info.reminder&&<><button type="button" className={action} onClick={calendar}>تنزيل تذكير للتقويم</button><button type="button" className="text-red-700" onClick={()=>set({reminder:""})}>إلغاء التذكير</button></>}
            </div>}
            {tab===2&&onFiles&&<div>مرفقات القسط
          <input className="my-2 w-full" type="file" multiple aria-label="مرفقات القسط" onChange={async e=>{
            const files=Array.from(e.target.files||[]) as File[];e.target.value="";if(!files.length)return;
            setBusy(true);setNotice("جارٍ الرفع…");try{await onFiles(row.id,files);setNotice("أُضيف المرفق للمسودة.")}catch{setNotice("تعذّر الرفع. تأكد من الاتصال وحجم كل ملف حتى 10 MB.")}finally{setBusy(false)}
          }}/>
              {info.files?.map(f=><div className={line} key={f.id}><a className="break-all text-blue-700 underline" target="_blank" rel="noreferrer" href={f.url}>{f.name}</a><button type="button" className="p-2 text-red-700" onClick={()=>set({files:info.files?.filter(x=>x.id!==f.id)})}>إزالة</button></div>)}
            </div>}
          </fieldset>}
        </section>}
      </div>
      <footer className="fixed inset-x-0 bottom-0 border-t bg-white p-3" style={{paddingBottom:"calc(12px + env(safe-area-inset-bottom))"}}>
        <div className={line+" mx-auto max-w-2xl font-bold"}>
          <button type="button" disabled={busy||number===1} onClick={()=>switchTo(number-2)} className="flex items-center gap-1 py-3 disabled:opacity-40"><ArrowRight size={16}/>السابق</button>
          <button type="button" disabled={!pay||disabled||busy||!row.remaining} onClick={pay} className="rounded-xl bg-blue-600 px-4 py-3 text-white disabled:bg-slate-400">{row.remaining?payLabel:row.returnCreditApplied?"مسوّى بمرتجع":"مسدّد بالكامل"}</button>
          <button type="button" disabled={busy||number===count} onClick={()=>switchTo(number)} className="flex items-center gap-1 py-3 disabled:opacity-40">التالي<ArrowLeft size={16}/></button>
        </div>
      </footer>
    </div>}
  </>,document.body)
}
