import React,{useEffect,useState} from "react";
import {collection,doc,onSnapshot,runTransaction,setDoc} from "firebase/firestore";
import {db} from "../lib/firebase";
import {changeWorkStatus,makeWorkOrder,workStatus,type WorkOrder,type WorkStatus} from "../lib/workOrders";
import type {Customer,Invoice} from "../types";

const box="space-y-3 rounded-xl border bg-white p-4";
const field="mt-1 w-full rounded-lg border p-2.5";
const action="rounded-lg border bg-white px-3 py-2 font-bold text-sm disabled:opacity-50";
const key="master-work-orders-guest-v1";
export function useWorkOrders(uid?:string, enabled=true) {
  const [rows,setRows]=useState<WorkOrder[]>([]),[error,setError]=useState("");
  useEffect(()=>{
    if(!enabled)return;
    if(uid)return onSnapshot(collection(db,"users",uid,"workOrders"), s=>setRows(s.docs.map(d=>({...d.data(),id:d.id} as WorkOrder))),
      ()=>setError("تعذر تحميل أوامر الشغل السحابية."));
    try{const val=JSON.parse(localStorage.getItem(key)||"[]");setRows(Array.isArray(val)?val:[]);}catch{setError("تعذر قراءة السجل المحلي.");}
  },[uid,enabled]);
  const create=async (order:WorkOrder)=>{
    if(uid){if(!navigator.onLine)throw Error("اتصل بالإنترنت لحفظ الأمر السحابي.");await setDoc(doc(db,"users",uid,"workOrders",order.id),order);return;}
    const next=[order,...rows];localStorage.setItem(key,JSON.stringify(next));setRows(next);
  };
  const change=async (id:string,status:WorkStatus)=>{
    const at=new Date().toISOString();
    if(uid){const ref=doc(db,"users",uid,"workOrders",id);await runTransaction(db,async t=>{
      const snap=await t.get(ref);if(!snap.exists())throw Error("أمر الشغل غير موجود.");
      t.set(ref,changeWorkStatus(snap.data() as WorkOrder,status,at));
    });return;}
    const next=rows.map(o=>o.id===id?changeWorkStatus(o,status,at):o);localStorage.setItem(key,JSON.stringify(next));setRows(next);
  };
  return {rows,error,create,change};
}
export default function WorkOrdersView({uid,customers,invoices,templates,openInvoice}:{key?:string;uid?:string;customers:Customer[];invoices:Invoice[];
  templates:()=>void;openInvoice:(customerId:string,invoiceId:string)=>void}) {
  const {rows,error,create,change}=useWorkOrders(uid);
  const [customerId,setCustomerId]=useState(""),[invoiceId,setInvoiceId]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  async function run(fn:()=>Promise<void>) {if(busy)return;setBusy(true);setMessage("");try{await fn();setMessage("تم الحفظ.");}
    catch(e){setMessage(e instanceof Error?e.message:"تعذر الحفظ.");}finally{setBusy(false);}}
  return <div dir="rtl" className="mx-auto max-w-4xl space-y-3">
    <header className={box}><h1 className="text-lg font-black">أوامر الشغل</h1>
      <p>سجّل العمل الذي اتفقت عليه مع الزبون وتابع إنجازه. ربط فاتورة موجودة لا يسجّل بيعاً جديداً.</p>
      <button type="button" className={action} onClick={templates}>تصاميم أوامر الشغل</button>
    </header>
    {(message||error)&&<p role="status">{error||message}</p>}
    <form className={box} onSubmit={e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);
      void run(async()=>{await create(makeWorkOrder({title:String(f.get("title")),details:String(f.get("details")),dueDate:String(f.get("dueDate")),customerId,invoiceId},
        customers,invoices,"work-"+crypto.randomUUID(),new Date().toISOString()));form.reset();setCustomerId("");setInvoiceId("");});}}>
      <label className="block">عنوان أمر الشغل<input required name="title" maxLength={120} className={field}/></label>
      <label className="block">العميل<select required className={field} value={customerId} onChange={e=>{setCustomerId(e.target.value);setInvoiceId("");}}>
        <option value="">اختر عميلاً</option>{customers.filter(c=>!c.posWalkIn&&!c.isDeleted).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {customerId&&<label className="block">ربط بفاتورة موجودة (اختياري)<select className={field} value={invoiceId} onChange={e=>setInvoiceId(e.target.value)}>
        <option value="">بدون فاتورة</option>{invoices.filter(i=>i.customerId===customerId).map(i=><option key={i.id} value={i.id}>{i.invoiceNumber}</option>)}</select></label>}
      <label className="block">موعد التنفيذ (اختياري)<input type="date" name="dueDate" className={field}/></label>
      <label className="block">تفاصيل وتعليمات<textarea name="details" maxLength={2000} rows={3} className={field}/></label>
      <button disabled={busy} className={action}>حفظ أمر الشغل</button>
    </form>
    {rows.map(o=><article className={box} key={o.id}><h2><b>{o.title}</b> · {workStatus[o.status]}</h2>
      <p>{o.customerName}{o.dueDate&&<> · موعد التنفيذ <bdi>{o.dueDate}</bdi></>}</p><p className="whitespace-pre-wrap">{o.details}</p>
      <div className="flex flex-wrap gap-2">
        {o.invoiceId&&invoices.some(i=>i.id===o.invoiceId&&i.customerId===o.customerId)&&<button type="button" className={action} onClick={()=>openInvoice(o.customerId,o.invoiceId)}>فتح الفاتورة {o.invoiceNumber}</button>}
        {o.status==="open"&&<button type="button" className={action} disabled={busy} onClick={()=>void run(()=>change(o.id,"inProgress"))}>بدء العمل</button>}
        {o.status==="inProgress"&&<button type="button" className={action} disabled={busy} onClick={()=>void run(()=>change(o.id,"done"))}>إكمال أمر الشغل</button>}
        {(o.status==="open"||o.status==="inProgress")&&<button type="button" className={action} disabled={busy}
          onClick={()=>{if(window.confirm("إلغاء أمر الشغل؟ لا تتأثر الفاتورة المرتبطة."))void run(()=>change(o.id,"cancelled"));}}>إلغاء الأمر</button>}
      </div>
      <details><summary className="text-sm font-bold">سجل الحالة</summary><ul>{o.history.map((h,i)=><li key={i}>{workStatus[h.status]} · <bdi>{h.at.slice(0,16).replace("T"," ")}</bdi></li>)}</ul></details>
    </article>)}
    {!rows.length&&<p>لا توجد أوامر شغل مسجّلة بعد.</p>}
  </div>;
}
