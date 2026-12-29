import {useEffect,useMemo,useRef,useState} from "react";
import {FileText,Printer,X} from "lucide-react";
import {captureMovementPrint,defaultInvoicePrintTemplate,invoicePrintSettings,movementPrintChoices} from "../studio/invoiceDesign";
import Preview from "../studio/Preview";
import {output} from "../studio/paint";
import type {Doc} from "../studio/model";
import type {SystemSettings} from "../types";

export type MovementPrintRequest={doc:Doc;mode:"print"|"pdf"};
export default function MovementPrintDialog({request,settings,close}:{request:MovementPrintRequest;settings:SystemSettings;close:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const [selected,choose]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const choices=useMemo(()=>movementPrintChoices(settings),[settings]);
 const snapshot=useMemo(()=>captureMovementPrint(settings,selected||undefined),[settings,selected]);
 const branding=useMemo(()=>invoicePrintSettings(snapshot,settings),[snapshot,settings]);
 const def=defaultInvoicePrintTemplate(settings,"invoiceMovements");
 useEffect(()=>{const d=ref.current;d?.showModal();return ()=>{if(d?.open)d.close()}},[]);
 const print=async()=>{
  if(busy)return;setBusy(true);setError("");
  try{await output(snapshot.design,request.doc,branding,request.mode)}
  catch(e){setError(e instanceof Error?e.message:"تعذر إخراج المستند.")}
  finally{setBusy(false)}
 };
 return <dialog ref={ref} dir="rtl" aria-label="معاينة طباعة حركة الفاتورة" className="w-[min(94vw,840px)] max-h-[92dvh] m-auto rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/40 overflow-y-auto" onClose={close}>
   <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-white p-3">
    <div><h2 className="font-bold text-slate-900">{request.doc.title}</h2><p className="text-xs text-slate-500">اختيار قالب الطباعة ومعاينة المستند</p></div>
    <button type="button" aria-label="إغلاق معاينة الطباعة" className="rounded-lg border p-2" onClick={()=>ref.current?.close()}><X size={18}/></button>
   </header>
   <div className="space-y-3 p-3">
    <label className="block text-sm font-bold">قالب كشف الحركات<select aria-label="قالب كشف الحركات" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-normal" disabled={busy} value={selected} onChange={e=>choose(e.target.value)}>
      <option value="">الافتراضي · {def?.name||"ماستر الأزرق العصري"}</option>
      {choices.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
    </select></label>
    <p className="rounded-lg bg-blue-50 p-2 text-xs text-blue-900">القالب المختار: {snapshot.name}. هذا الاختيار للطباعة الحالية فقط، ولا يغيّر القالب الافتراضي أو بيانات الفاتورة.</p>
    {error&&<p className="rounded-lg bg-rose-50 p-2 text-sm text-rose-800" role="alert">{error}</p>}
    <Preview design={snapshot.design} settings={branding} doc={request.doc}/>
   </div>
   <footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-white p-3">
    <button type="button" className="rounded-lg border px-4 py-2 text-sm font-bold" onClick={()=>ref.current?.close()}>إغلاق</button>
    <button type="button" disabled={busy} onClick={()=>void print()} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{request.mode==="print"?<Printer size={16}/>:<FileText size={16}/>} {busy?"جارٍ الإخراج…":request.mode==="print"?"طباعة المستند":"تنزيل PDF"}</button>
   </footer>
 </dialog>
}
