import { useLayoutEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Lock, MoreVertical } from "lucide-react";
import type { AccountingInvoicePaymentEntry as Payment } from "../types";
import { money, receiptNumber, type CashReceiptDetails } from "../lib/receiptHistory";

const field = "min-w-0 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base font-normal";
export type CashReceiptAction = { id: string; section: "actions" | "receipt" | "cancel" };

export function CashReceiptForm({ amount, method, date, receivedBy, saving, onConfirm, onClose }: {
  amount: number;
  method?: string;
  date?: string;
  receivedBy?: string;
  saving: boolean;
  onConfirm: (details: CashReceiptDetails) => Promise<boolean>;
  onClose: () => void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{dialog.current?.showModal()},[]);
  const now = new Date();
  const [draft, setDraft] = useState<CashReceiptDetails>({
    expectedAmount: amount, date: date || now.toLocaleDateString("sv-SE"),
    time: now.toTimeString().slice(0, 5), method: method || "نقداً", receivedBy: receivedBy || "", notes: "",
  });
  const [error, setError] = useState("");
  const valid = amount > 0 && Math.round(amount * 100) === Math.round(draft.expectedAmount * 100) &&
    !!draft.date && !!draft.time && !!draft.receivedBy.trim() && !!draft.method.trim();
  const set = <K extends keyof CashReceiptDetails>(key: K, value: CashReceiptDetails[K]) =>
    setDraft(current => ({ ...current, [key]: value }));
  async function submit() {
    if (!valid || saving) return;
    setError("");
    if (await onConfirm(draft)) dialog.current?.close();
    else setError("لم يُحفظ التسديد. راجع المبلغ أو حاول مجدداً.");
  }
  return <dialog ref={dialog} onClose={onClose} dir="rtl" aria-labelledby="cash-receipt-title"
    className="m-auto max-h-[85dvh] w-[94vw] max-w-lg overflow-y-auto rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
    <fieldset disabled={saving} className="space-y-3">
      <h3 id="cash-receipt-title" className="text-lg font-extrabold">تسديد كامل للفاتورة</h3>
      <label className="grid gap-1 text-sm font-bold">مبلغ التسديد
        <span className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3">
          <Lock size={16} className="shrink-0 text-blue-700"/>
          <input readOnly aria-label="مبلغ التسديد الكامل" value={money(amount)}
            className="min-w-0 flex-1 bg-transparent py-3 text-base font-extrabold text-blue-950 outline-none" />
        </span>
      </label>
      <p className="text-xs text-slate-600">يُحسب المبلغ تلقائياً من الرصيد المحفوظ. لا يمكن تعديله.</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid min-w-0 gap-1 text-sm">تاريخ التسديد<input type="date" className={field} value={draft.date} onChange={e=>set("date",e.target.value)} /></label>
        <label className="grid min-w-0 gap-1 text-sm">طريقة التسديد<select className={field} value={draft.method} onChange={e=>set("method",e.target.value)}>{[...new Set(["نقداً","تحويل","بطاقة",draft.method])].map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="grid min-w-0 gap-1 text-sm">وقت التسديد<input type="time" className={field} value={draft.time} onChange={e=>set("time",e.target.value)} /></label>
        <label className="grid min-w-0 gap-1 text-sm">مستلم المبلغ<input className={field} value={draft.receivedBy} onChange={e=>set("receivedBy",e.target.value)} /></label>
      </div>
      <label className="grid gap-1 text-sm">ملاحظة (اختياري)<input className={field} value={draft.notes} onChange={e=>set("notes",e.target.value)} /></label>
      {Math.round(amount*100)!==Math.round(draft.expectedAmount*100)&&<p role="alert" className="text-rose-700">تغيّر مبلغ الفاتورة. أغلق النافذة وافتحها من جديد.</p>}
      {error&&<p role="alert" className="text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!valid||saving} onClick={()=>void submit()} className="rounded-xl bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-50">تأكيد التسديد الكامل</button>
        <button type="button" onClick={()=>dialog.current?.close()} className="rounded-xl border px-4 py-3 font-bold">إلغاء</button>
      </div>
    </fieldset>
  </dialog>;
}

export function CashSettlementCard({ paid, balance, receipts, onAction, disabled, dirty }: {
  paid: number; balance: number; receipts: Payment[];
  onAction:(action:CashReceiptAction)=>void; disabled:boolean; dirty:boolean;
}) {
  const [expanded,setExpanded]=useState(false);
  const [menu,setMenu]=useState(false);
  const latest=receipts.filter(p=>p.directCash&&!p.cancelledAt).slice().sort((a,b)=>
    (a.recordedAt||a.date+(a.time||"")).localeCompare(b.recordedAt||b.date+(b.time||""))).at(-1);
  const status = balance===0 ? "مسددة بالكامل" : "رصيد متبقٍ";
  const details = latest ? [
    ["رقم سند القبض",receiptNumber(latest)],["طريقة التسديد",latest.method],
    ["تاريخ التسديد",latest.date],["وقت التسديد",latest.time],
    ["مستلم المبلغ",latest.receivedBy],["الصندوق / الحساب","غير محدد في السند"],["الملاحظات",latest.notes],
  ] : [];
  return <section aria-label="بطاقة التسديد الكامل" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-950">
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-2">
        <CheckCircle2 size={22} className="text-emerald-700" aria-hidden="true"/>
        <div><h3 className="font-extrabold">{status}</h3><p className="text-xs text-emerald-800">{dirty?"معاينة تغييرات غير محفوظة":"التسديد الكامل"}</p></div>
      </div>
      {latest&&<div className="relative">
        <button type="button" aria-label="إجراءات سند القبض" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}
          className="rounded-lg border border-emerald-200 bg-white p-2 text-emerald-900"><MoreVertical size={19}/></button>
        {menu&&<div className="absolute left-0 top-full z-20 mt-1 min-w-[185px] rounded-lg border border-slate-200 bg-white p-1 text-slate-900 shadow-lg">
          {([["receipt","عرض سند القبض"],["actions","طباعة ومشاركة السند"],["cancel","إلغاء التسديد"]] as const).map(([section,label])=>
            <button key={section} type="button" disabled={section==="cancel"&&disabled} onClick={()=>{setMenu(false);onAction({id:latest.id,section})}}
              className={"block w-full rounded-lg px-3 py-2.5 text-start text-sm font-bold hover:bg-slate-50 disabled:opacity-50 "+(section==="cancel"?"text-rose-700":"")}>{label}</button>)}
        </div>}
      </div>}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-white p-3">
      <div><span className="text-xs text-slate-600">إجمالي المسدّد</span><strong className="mt-1 block text-base"><bdi>{money(paid)}</bdi></strong></div>
      <div><span className="text-xs text-slate-600">المتبقي</span><strong className="mt-1 block text-base"><bdi>{money(balance)}</bdi></strong></div>
    </div>
    {latest ? <>
      <div className="mt-2 flex items-center justify-between gap-3 text-sm"><span>مبلغ سند القبض</span><strong><bdi>{money(latest.amount)}</bdi></strong></div>
      <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}
        className="mt-3 flex w-full items-center justify-between gap-2 border-t border-emerald-200 pt-3 font-bold">
        تفاصيل سند القبض <ChevronDown size={18} className={expanded?"rotate-180":""}/>
      </button>
      {expanded&&<dl className="mt-2 divide-y divide-emerald-100 rounded-xl bg-white px-3">
        {details.map(([name,value])=><div className="flex items-start justify-between gap-3 py-2.5 text-sm" key={name}><dt className="shrink-0 text-slate-600">{name}</dt><dd className="min-w-0 break-all text-end font-semibold text-slate-900"><bdi>{value||"—"}</bdi></dd></div>)}
      </dl>}
    </> : <p className="mt-3 text-xs text-emerald-800">لم يُسجّل سند نقدي مباشر مستقل؛ راجع سجل التسديدات أو الرصيد السابق.</p>}
  </section>;
}
