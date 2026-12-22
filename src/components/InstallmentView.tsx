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
  onFiles?:(id:string,files:File[])=>Promise<void>;
  pending?:boolean;
  invoiceName?:string;
};
type Props=DetailActions & {
  row:{id:string;amount:number;paid:number;remaining:number;status:string;dueDate:string};
  number:number;count:number;today:string;customer?:string;info:InstallmentInfo;
  receipts:{entry:Payment;portion:number}[];
  navigate:(index:number)=>void;close:()=>void;pay?:()=>void;children:ReactNode;disabled?:boolean;
};
const money=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2})+" د.ع";
const tabs=["سجل التسديدات","الملاحظات","المرفقات","التذكيرات","سجل التعديلات"];
const action="flex w-full items-center gap-3 rounded-lg p-3 text-start font-bold text-slate-800 hover:bg-blue-50 [&>svg]:size-5 [&>svg]:text-blue-700";
const line="flex items-center justify-between gap-2";
export function InstallmentView({navigate,onInvoice,printPlan,row,number,count,today,customer,invoiceName,printReceipt,info,receipts,close,pay,children,onInfo,onFiles,onAmount,pending,disabled}:Props){
  const backToken=useRef("");
  const [page,setPage]=useState(false);
  const [tab,setTab]=useState(0);
  const menu=useRef<HTMLDialogElement>(null);
  const sheet=useRef<HTMLDivElement>(null);
  const printable=useRef<HTMLDivElement>(null);
  const dates=receipts.map(r=>r.entry.date).filter(Boolean).sort();
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{menu.current?.showModal()},[]);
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
    setTab(0);setNotice("");navigate(index);sheet.current?.scrollTo(0,0);
  };
  const days=Math.round((Date.parse(row.dueDate)-Date.parse(today))/86400000);
  const time=days===0?"الاستحقاق اليوم":(days<0?"متأخر منذ ":"باقي ")+new Intl.NumberFormat("ar-IQ-u-nu-latn",{style:"unit",unit:"day",unitDisplay:"long"}).format(Math.abs(days));
  const percent=row.amount?Math.min(row.remaining?99.99:100,Math.round(row.paid*10000/row.amount)/100):0;
  const title="القسط "+number+" من "+count;
  const details=[customer,invoiceName,title,row.status,"الاستحقاق "+row.dueDate,"مبلغ القسط "+money(row.amount),"المسدّد "+money(row.paid),"المتبقي "+money(row.remaining)].filter(Boolean).join("\n");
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
    <dialog ref={menu} dir="rtl" aria-label="إجراءات القسط" onCancel={()=>{if(!page)close()}}
      onClick={e=>{if(e.target===e.currentTarget){const b=e.currentTarget.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom){if(page)e.currentTarget.close();else close()}}}}
      className="m-auto max-h-[86dvh] w-[94vw] max-w-sm overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/40">
      <div className={line+" border-b pb-2"}><h3 className="font-extrabold">إجراءات القسط {number}</h3>
        <button type="button" aria-label="إغلاق" className="rounded-full bg-slate-100 p-2" onClick={()=>page?menu.current?.close():close()}><X size={18}/></button></div>
      <div className="mt-2 divide-y divide-slate-100">
        <button type="button" className={action+" bg-blue-50 !text-blue-700"} onClick={()=>show()}><Eye/>عرض</button>
        {pay&&row.remaining>0&&<button type="button" disabled={disabled||busy} className={action} onClick={pay}><Wallet/>{payLabel}</button>}
        {onAmount&&!disabled&&row.remaining>0&&<button type="button" className={action} onClick={()=>{close();onAmount(row.id)}}><Pencil/>تعديل مبلغ القسط</button>}
        <button type="button" className={action} onClick={()=>show(3)}><Bell/>تذكير بالقسط</button>
        {printPlan&&<button type="button" disabled={pending} className={action+" disabled:opacity-40"} onClick={async()=>{
          if(printable.current)try{await printPlan(printable.current)}catch{setNotice("تعذرت الطباعة")}
        }}><Printer/>طباعة تفاصيل القسط</button>}
        <button type="button" className={action} onClick={share}><Share2/>مشاركة تفاصيل القسط</button>
        {children}
      </div>
      {notice&&<p role="status">{notice}</p>}
      <div className="fixed -left-[9999px] top-0" aria-hidden="true"><div ref={printable} dir="rtl" style={{whiteSpace:"pre-line",padding:24,width:320}}>{details}</div></div>
    </dialog>
    {page&&<div dir="rtl" ref={sheet} tabIndex={-1} role="main" aria-label="تفاصيل القسط"
      className="fixed inset-0 z-[99999] overflow-y-auto overscroll-contain bg-slate-100 text-right text-sm text-slate-900 outline-none">
      <div className="mx-auto max-w-2xl space-y-4 px-4 pb-32 pt-4" style={{paddingTop:"calc(12px + env(safe-area-inset-top))"}}>
        <header className={line}>
          <button type="button" className="flex items-center gap-2 py-2 font-bold text-blue-700" onClick={close}><ArrowRight size={18}/>جدول الأقساط</button>
          <button type="button" aria-label="إجراءات" disabled={busy} onClick={()=>menu.current?.showModal()} className="rounded-xl border bg-white p-2"><MoreVertical size={20}/></button>
        </header>
        <div>
          <div className={line}><h2 className="text-2xl font-black">{title}</h2>
            <span className={"rounded-full px-3 py-1 text-xs font-bold "+(!row.remaining?"bg-emerald-100 text-emerald-800":days<0?"bg-red-100 text-red-800":row.paid?"bg-amber-100 text-amber-800":"bg-blue-100 text-blue-800")}>{row.status}</span></div>
          <button type="button" disabled={!onInvoice||busy} onClick={()=>{close();onInvoice?.()}} className="mt-2 text-start font-bold text-blue-700">{[customer,invoiceName].filter(Boolean).join(" · ")} ↗</button>
        </div>
        <section className="rounded-2xl bg-gradient-to-bl from-slate-900 to-blue-700 p-5 text-white shadow-sm">
          <p className="text-blue-100">المتبقي على القسط</p><strong className="block text-3xl font-bold">{money(row.remaining)}</strong>
          <div className="my-4 grid grid-cols-2 gap-3">
            <div><p className="text-blue-100">مبلغ القسط</p><strong className="text-base">{money(row.amount)}</strong></div>
            <div><p className="text-blue-100">المسدّد</p><strong className="text-base">{money(row.paid)}</strong></div>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-teal-300" style={{width:percent+"%"}}/></div>
          <p className="mt-2 text-xs">نسبة التسديد <bdi dir="ltr">{percent}%</bdi></p>
        </section>
        <section className="rounded-2xl border bg-white p-4">
          <div className={line+" text-base font-bold"}><h3>الاستحقاق</h3><bdi>{row.dueDate}</bdi></div>
          <p className="my-2 text-slate-600">{row.remaining?time:"اكتمل التسديد"}</p>
          <div className="grid grid-cols-2 gap-2 border-t pt-3">
            <div>أول تسديد<strong className="block">{dates[0]||"—"}</strong></div>
            <div>آخر تسديد<strong className="block">{dates[dates.length-1]||"—"}</strong></div>
          </div>
        </section>
        <nav className="flex overflow-x-auto border-b border-slate-300">{tabs.map((t,i)=><button key={t} type="button" aria-pressed={tab===i}
          onClick={e=>{setTab(i);setNotice("");e.currentTarget.scrollIntoView({inline:"nearest",block:"nearest"})}}
          className={"whitespace-nowrap border-b-[3px] px-3 py-3 font-bold "+(tab===i?"border-blue-600 text-blue-700":"border-transparent text-slate-600")}>{t}{i===0?" ("+receipts.length+")":""}</button>)}</nav>
        <section key={row.id} className="space-y-3 rounded-2xl border bg-white p-4">
    {tab===0&&<div className="space-y-2">
      {!receipts.length&&<p>لا توجد دفعات لهذا القسط.</p>}
      {receipts.map(({entry,portion})=><details key={entry.id} className="rounded-xl border p-3">
        <summary className="cursor-pointer font-bold"><bdi>{entry.date}</bdi> · {money(portion)} · {entry.method||"—"}</summary>
        <article className="mt-2 space-y-1 p-2" dir="rtl">
          <h4 className="font-bold">وصل تسديد · {title}</h4>
          <p>{customer} · {invoiceName}</p><p>رقم الوصل <bdi className="break-all">{entry.id}</bdi></p>
          <p><bdi>{entry.date} {entry.time}</bdi> · {entry.method||"—"}</p>
          <p>المبلغ لهذا القسط {money(portion)}</p>
          {entry.amount!==portion&&<p>إجمالي الدفعة المشتركة {money(entry.amount)}</p>}
          <p>مستلم المبلغ {entry.receivedBy||"—"}</p><p className="break-words">{entry.notes}</p>
        </article>
        <button type="button" disabled={pending||!printReceipt} className={action+" disabled:opacity-50"} onClick={async e=>{
          const article=e.currentTarget.parentElement?.querySelector("article");
          if(article&&printReceipt)try{await printReceipt(article)}catch{setNotice("تعذّرت طباعة الوصل.")}
        }}>طباعة وصل التسديد</button>
      </details>)}
    </div>}
    {tab===4&&<div className="space-y-2">
      {!info.changes?.length&&<p>لا توجد تعديلات محفوظة لهذا القسط.</p>}
      {info.changes?.map((c,i)=><div key={i} className="border-b py-2"><p>{c.text}</p><small>{c.by} · <bdi>{new Date(c.at).toLocaleString("sv-SE")}</bdi></small></div>)}
    </div>}
          {onInfo&&<fieldset disabled={disabled||busy} className="min-w-0 space-y-2">
            {tab===1&&<label className="block">ملاحظات القسط
              <textarea className="mt-2 w-full rounded-xl border p-3" rows={4} maxLength={2000} value={info.note||""} onChange={e=>set({note:e.target.value})}/></label>}
            {tab===3&&<div>موعد التذكير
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
          {notice&&<p role="status">{notice}</p>}
          {pending&&<button type="button" disabled={busy} className="rounded-lg bg-amber-50 p-2 text-amber-900" onClick={close}>تغييرات غير محفوظة · ارجع للجدول واضغط «حفظ التغييرات»</button>}
        </section>
      </div>
      <footer className="fixed inset-x-0 bottom-0 border-t bg-white p-3" style={{paddingBottom:"calc(12px + env(safe-area-inset-bottom))"}}>
        <div className={line+" mx-auto max-w-2xl font-bold"}>
          <button type="button" disabled={busy||number===1} onClick={()=>switchTo(number-2)} className="flex items-center gap-1 py-3 disabled:opacity-40"><ArrowRight size={16}/>السابق</button>
          <button type="button" disabled={!pay||disabled||busy||!row.remaining} onClick={pay} className="rounded-xl bg-blue-600 px-4 py-3 text-white disabled:bg-slate-400">{row.remaining?payLabel:"مسدّد بالكامل"}</button>
          <button type="button" disabled={busy||number===count} onClick={()=>switchTo(number)} className="flex items-center gap-1 py-3 disabled:opacity-40">التالي<ArrowLeft size={16}/></button>
        </div>
      </footer>
    </div>}
  </>,document.body)
}
