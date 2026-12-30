import {useState} from "react";
import {getDoc,doc} from "firebase/firestore";
import {db} from "../lib/firebase";
import type {Invoice,SystemSettings} from "../types";
import {type Edition,type FrozenInvoice,freezeInvoice} from "../lib/invoiceEditions";
import {captureKind,invoicePrintSettings} from "../studio/invoiceDesign";
import {output} from "../studio/paint";
import BoundDocument from "../studio/BoundDocument";
import {useAuth} from "../contexts/AuthContext";

type Props={invoice:Invoice;settings:SystemSettings;entry?:Edition;baseline?:boolean;original?:Invoice;compact?:boolean};
export default function InvoiceEdition({invoice,settings,entry,baseline,original,compact}:Props){
 const {currentUser}=useAuth();
 const [opened,open]=useState<{copies:FrozenInvoice[];page:number}|null>(null);
 const [busy,wait]=useState(false),[message,notify]=useState(""),[modern,setModern]=useState(false);
 const button="rounded-lg border border-blue-100 bg-white px-3 py-2 text-xs font-bold text-blue-800 disabled:opacity-50";
 async function show(){
  wait(true);notify("");setModern(false);
  try{
   const copies=entry?await Promise.all((baseline?[0]:[0,1]).map(async index=>{
    let raw=entry.local?.[index];
    if(!raw&&currentUser){
     const ref=doc(db,"users",currentUser.uid,"invoiceEditions",encodeURIComponent(invoice.id),"copies",encodeURIComponent(entry.id+"-"+index));
     raw=(await getDoc(ref)).data()?.json;
    }
    if(!raw)throw Error("تعذر تحميل النسخة المحفوظة. تحقق من الاتصال وأعد المحاولة.");
    const copy=JSON.parse(raw) as FrozenInvoice;
    if(copy.invoiceId!==invoice.id||copy.customerId!==invoice.customerId)throw Error("النسخة لا تطابق الفاتورة.");
    return copy;
   })):[freezeInvoice(original||invoice,settings,true)];
   open({copies,page:copies.length-1});
  }catch(e){notify(e instanceof Error?e.message:String(e))}finally{wait(false)}
 }
 const selected=opened?.copies[opened.page];
 const snapshot=selected&&(modern?captureKind(settings,selected.documentMode==="openAccount"?"openAccount":"sales")||selected.template:selected.template);
 const compare=opened?.copies.length===2&&opened.page===2;
 return <div className="text-sm">
 <button type="button" disabled={busy} className={compact?"inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50":button} onClick={show}>{busy?"جارٍ التحميل…":baseline?(original?"عرض الفاتورة الأصلية":"عرض النسخة المرجعية"):(compact?"📄 الإصدار ":"عرض الإصدار ")+entry?.number}</button>
 {!opened&&message&&<p role="alert">{message}</p>}
 {opened&&<dialog ref={d=>{if(d&&!d.open)d.showModal()}} onCancel={()=>open(null)} dir="rtl" className="m-auto max-h-[94dvh] w-[96vw] max-w-5xl overflow-auto rounded-2xl bg-slate-50 p-0 backdrop:bg-slate-950/50">
 <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b bg-white p-3">
 <b className="flex-1 text-sm">{baseline?(original?"الفاتورة الأصلية":"نسخة مرجعية"):compare?"مقارنة التغييرات":opened.page?"الإصدار "+entry?.number:"قبل الحركة"} · للقراءة فقط</b>
 <button className={button} onClick={()=>open(null)}>إغلاق</button>
 {opened.copies.length===2&&<div className="flex w-full flex-wrap gap-1">{["قبل الحركة","بعد الحركة","مقارنة"].map((label,page)=><button key={page} aria-pressed={opened.page===page} className={button+" aria-pressed:bg-blue-100"} onClick={()=>open({...opened,page})}>{label}</button>)}</div>}
 </header>
 {compare&&<div className="space-y-3 p-3">{opened.copies.map((c,index)=><section key={index} className="rounded-xl bg-white p-3">
 <b>{index?"بعد":"قبل"} · {c.balance.sales.toLocaleString("en-US")} {settings.currency}</b>
 {c.paper.rows.map((row,n)=>{
 const other=opened.copies[1-index].paper;
 const id=c.paper.lineStyles?.[n]?.id;
 const j=id?other.lineStyles?.findIndex(line=>line.id===id):n;
 return j!=null&&JSON.stringify(other.rows[j])===JSON.stringify(row)?null:<p key={n} className="mt-2 rounded-lg bg-blue-50 p-2">{row.join(" · ")}</p>
 })}
 <p>الخصم {c.paper.fields?.["الخصم"]||0} · المسدد {c.balance.paid} · المتبقي {c.balance.remaining}</p>
 </section>)}</div>}
 {selected&&snapshot&&<div className="p-2">
 <div className="flex flex-wrap items-center gap-2 p-2">
 <label><input type="checkbox" checked={modern} onChange={e=>setModern(e.target.checked)}/> القالب الحالي</label>
 <button className={button} disabled={busy} onClick={async()=>{wait(true);try{await output(snapshot.design,selected.paper,invoicePrintSettings(snapshot,settings),"share")}catch(e){notify(String(e))}finally{wait(false)}}}>مشاركة</button>
 </div><BoundDocument key={opened.page+String(modern)} snapshot={snapshot} doc={selected.paper} settings={settings}/></div>}
 {message&&<p role="alert">{message}</p>}
 </dialog>}
 </div>
}
