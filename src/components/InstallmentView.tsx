import {useState,type ReactNode} from "react";
import type {AccountingInvoicePaymentEntry as Payment, InstallmentInfo} from "../types";

export type DetailActions={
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
  close:()=>void;pay?:()=>void;children:ReactNode;disabled?:boolean;
};
const money=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2})+" د.ع";
const tabs=["التفاصيل","سجل التسديدات","سجل التعديلات"];
const action="w-full rounded-lg p-3 text-start font-bold text-blue-800 hover:bg-blue-50";
export function InstallmentView({row,number,count,today,customer,invoiceName,printReceipt,info,receipts,close,pay,children,onInfo,onFiles,onAmount,pending,disabled}:Props){
  const [tab,setTab]=useState(0);
  const [more,setMore]=useState(false);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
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
  return <div dir="rtl" className="space-y-3">
    <header className="flex items-center justify-between gap-2"><div><h3 className="text-lg font-black">{title}</h3><p className="text-xs text-slate-600">{[customer,invoiceName].filter(Boolean).join(" · ")}</p></div>
      <button type="button" aria-label="إغلاق" className="size-10 rounded-full bg-slate-100 text-xl" onClick={close}>×</button></header>
    <div className="flex overflow-x-auto border-b">{tabs.map((t,i)=><button type="button" key={t} aria-pressed={tab===i} onClick={()=>{setTab(i);setMore(false);setNotice("")}} className={"flex-1 whitespace-nowrap border-b-2 px-2 py-3 text-xs font-bold "+(tab===i?"border-blue-600 text-blue-700":"border-transparent text-slate-600")}>{t}</button>)}</div>
    {tab===0&&<>
      <section className="rounded-xl bg-slate-50 p-3">
        <div className="flex justify-between gap-2 font-bold"><span className={days<0&&row.remaining?"text-red-700":"text-blue-800"}>{row.status}</span><bdi>{row.dueDate}</bdi></div>
        {!!row.remaining&&<p className="mt-1 text-xs">{time}</p>}
        <dl className="my-4 grid grid-cols-2 gap-3 text-xs">
          <div className="col-span-2">مبلغ القسط<dd className="text-lg font-bold">{money(row.amount)}</dd></div>
          <div>المسدّد<dd className="text-sm font-bold text-emerald-700">{money(row.paid)}</dd></div>
          <div>المتبقي<dd className="text-sm font-bold text-rose-700">{money(row.remaining)}</dd></div>
        </dl>
        <div className="flex items-center gap-2"><progress className="h-2 min-w-0 flex-1 accent-emerald-600" max={100} value={percent}/><bdi dir="ltr">{percent}%</bdi></div>
      </section>
      {info.note&&<p className="whitespace-pre-wrap break-words">{info.note}</p>}
      {info.reminder&&<p className="text-blue-800">التذكير <bdi>{info.reminder.replace("T"," ")}</bdi></p>}
      {info.files?.map(f=><a className="block break-all text-blue-700 underline" key={f.id} target="_blank" rel="noreferrer" href={f.url}>{f.name}</a>)}
    </>}
    {tab===1&&<div className="space-y-2">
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
    {tab===2&&<div className="space-y-2">
      {!info.changes?.length&&<p>لا توجد تعديلات محفوظة لهذا القسط.</p>}
      {info.changes?.map((c,i)=><div key={i} className="border-b py-2"><p>{c.text}</p><small>{c.by} · <bdi>{new Date(c.at).toLocaleString("sv-SE")}</bdi></small></div>)}
    </div>}
    {pending&&<p className="text-xs text-amber-800">تغييرات غير محفوظة. بعد الإغلاق اضغط «حفظ التغييرات» في تبويب تسديد.</p>}
    {notice&&<p role="status">{notice}</p>}
    <div className="flex gap-2">
      {pay&&row.remaining>0&&<button disabled={disabled||busy} type="button" onClick={pay} className="flex-1 rounded-xl bg-blue-600 p-3 font-bold text-white">{row.paid?"إكمال التسديد":"تسديد"}</button>}
      <button type="button" aria-expanded={more} className="rounded-xl border px-4 py-3 font-bold" onClick={()=>setMore(!more)}>⋮ المزيد</button>
    </div>
    {more&&<div className="divide-y rounded-xl border">
      {onAmount&&!disabled&&row.remaining>0&&<button type="button" className={action} onClick={()=>{close();onAmount(row.id)}}>تعديل مبلغ القسط</button>}
      {children}
      {onInfo&&<fieldset disabled={disabled||busy} className="min-w-0 divide-y">
        <details className="p-3"><summary className="cursor-pointer font-bold">ملاحظات القسط</summary>
          <textarea className="mt-2 w-full rounded-lg border p-2" aria-label="ملاحظات القسط" maxLength={2000} value={info.note||""} onChange={e=>set({note:e.target.value})}/></details>
        <details className="p-3"><summary className="cursor-pointer font-bold">تذكير بالقسط</summary>
          <input type="datetime-local" aria-label="تذكير بالقسط" className="mt-2 w-full min-w-0 rounded-lg border p-2" value={info.reminder||""} onChange={e=>set({reminder:e.target.value})}/>
          {info.reminder&&<><button type="button" className={action} onClick={calendar}>تنزيل تذكير للتقويم</button><button type="button" className="text-red-700" onClick={()=>set({reminder:""})}>إلغاء التذكير</button></>}
        </details>
        {onFiles&&<details className="p-3"><summary className="cursor-pointer font-bold">مرفقات القسط</summary>
          <input className="my-2 w-full" type="file" multiple aria-label="مرفقات القسط" onChange={async e=>{
            const files=Array.from(e.target.files||[]) as File[];e.target.value="";if(!files.length)return;
            setBusy(true);setNotice("جارٍ الرفع…");try{await onFiles(row.id,files);setNotice("أُضيف المرفق للمسودة.")}catch{setNotice("تعذّر الرفع. تأكد من الاتصال وحجم كل ملف حتى 10 MB.")}finally{setBusy(false)}
          }}/>
          {info.files?.map(f=><button type="button" key={f.id} className="block break-all p-2 text-rose-700" onClick={()=>set({files:info.files?.filter(x=>x.id!==f.id)})}>إزالة {f.name}</button>)}
        </details>}
      </fieldset>}
      {!!receipts.length&&<button type="button" className={action} onClick={()=>{setTab(1);setMore(false);setNotice("افتح الدفعة لاختيار طباعة الوصل.")}}>طباعة وصل تسديد</button>}
      <button type="button" className={action} onClick={share}>مشاركة تفاصيل القسط</button>
    </div>}
  </div>
}
