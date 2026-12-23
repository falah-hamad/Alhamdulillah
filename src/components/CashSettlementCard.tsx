import { useLayoutEffect, useRef, useState } from "react";
import { Banknote, CalendarDays, Check, Clock, Lock, MoreVertical, Printer, Receipt, UserRound, Wallet, StickyNote } from "lucide-react";
import type { AccountingInvoicePaymentEntry as Payment } from "../types";
import { money, receiptNumber, type CashReceiptDetails } from "../lib/receiptHistory";

const field = "min-w-0 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base font-normal";
export type CashReceiptAction = { id: string; section: "actions" | "receipt" | "cancel" | "print" };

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
  const [menu,setMenu]=useState(false);
  const latest=receipts.filter(p=>p.directCash&&!p.cancelledAt).slice().sort((a,b)=>
    (a.recordedAt||a.date+(a.time||"")).localeCompare(b.recordedAt||b.date+(b.time||""))).at(-1);
  const full=balance===0;
  const date=latest?.date?.match(/^(\d{4})-(\d{2})-(\d{2})$/)?.slice(1).reverse().join("/") || latest?.date;
  const timeMatch=latest?.time?.match(/^(\d{2}):(\d{2})$/);
  const time=timeMatch ? String(Number(timeMatch[1])%12||12).padStart(2,"0")+":"+timeMatch[2]+(Number(timeMatch[1])>=12?" PM":" AM") : latest?.time;
  const fields=latest?[
    {name:"رقم سند القبض",value:receiptNumber(latest),Icon:Receipt,isId:true},
    {name:"طريقة التسديد",value:latest.method,Icon:Banknote},
    {name:"تاريخ التسديد",value:date,Icon:CalendarDays},
    {name:"وقت التسديد",value:time,Icon:Clock},
    {name:"مستلم المبلغ",value:latest.receivedBy,Icon:UserRound},
    {name:"الصندوق أو الحساب",value:"غير محدد في السند",Icon:Wallet},
  ]:[];
  function action(section:CashReceiptAction["section"]){
    if(!latest)return;
    setMenu(false);
    onAction({id:latest.id,section});
  }
  return <section aria-label="بطاقة التسديد الكامل" className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-sm sm:p-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e8f2ff] text-blue-700"><Banknote size={21}/></span>
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-slate-950 sm:text-xl">التسديد النقدي</h3>
          <p className="text-xs text-slate-500">{dirty?"معاينة تغييرات غير محفوظة":"تفاصيل سند القبض"}</p>
        </div>
      </div>
      <span className={"inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold sm:text-sm "+(full?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-800")}>
        {full&&<Check size={15} className="rounded-full bg-emerald-100" aria-hidden="true"/>}
        {full?"مسددة بالكامل":"رصيد متبقٍ"}
      </span>
    </header>
    <dl aria-label="ملخص التسديد" className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] rounded-xl border border-blue-200 bg-[#e8f2ff] p-3 sm:p-4">
      <div className="min-w-0 border-l border-blue-200 pe-2 sm:pe-4">
        <dt className="text-xs font-bold text-blue-800 sm:text-sm">إجمالي المسدّد</dt>
        <dd className="mt-1.5 min-w-0 break-words text-xl font-extrabold tabular-nums text-blue-900 sm:text-3xl"><bdi>{money(paid)}</bdi></dd>
      </div>
      <div className="min-w-0 ps-3 sm:ps-5">
        <dt className="text-xs font-bold text-blue-800 sm:text-sm">المتبقي</dt>
        <dd className={"mt-1.5 break-words text-xl font-extrabold tabular-nums sm:text-3xl "+(full?"text-emerald-700":"text-amber-800")}><bdi>{money(balance)}</bdi></dd>
      </div>
    </dl>
    {latest ? <>
      {Math.round(latest.amount*100)!==Math.round(paid*100)&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <span className="text-slate-600">مبلغ سند القبض الحالي</span><strong className="text-slate-900"><bdi>{money(latest.amount)}</bdi></strong>
        <span className="w-full text-xs text-slate-500">إجمالي المسدّد يشمل التسديدات السابقة.</span>
      </div>}
      <div>
        <h4 className="mb-2 text-sm font-extrabold text-slate-900 sm:text-base">معلومات سند القبض</h4>
        <dl className="grid grid-cols-2 border-y border-slate-200">
          {fields.map(({name,value,Icon,isId},index)=><div key={name}
            className={"flex min-w-0 items-start gap-1.5 py-2.5 sm:gap-2 sm:py-3 "+(index%2===0?"border-l border-slate-200 pe-2 sm:pe-3":"ps-2 sm:ps-3")+(index>1?" border-t border-slate-200":"")}>
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700 sm:size-8"><Icon size={17} aria-hidden="true"/></span>
            <div className="min-w-0 flex-1">
              <dt className="text-[11px] leading-relaxed text-slate-500 sm:text-sm">{name}</dt>
              <dd className={"mt-0.5 break-words text-xs font-bold text-slate-900 sm:text-base "+(isId?"break-all text-[10px] sm:text-sm":"")}><bdi>{value||"—"}</bdi></dd>
            </div>
          </div>)}
        </dl>
      </div>
      {latest.notes&&<div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
        <StickyNote size={17} className="mt-0.5 shrink-0 text-slate-500"/><span className="shrink-0 font-bold text-slate-600">ملاحظة</span>
        <p className="min-w-0 break-words text-slate-700">{latest.notes}</p>
      </div>}
      <div className="no-print flex items-stretch gap-2">
        <button type="button" onClick={()=>action("receipt")} className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-2 py-3 text-xs font-bold text-white sm:text-sm"><Receipt size={16} className="shrink-0"/>عرض سند القبض</button>
        <button type="button" onClick={()=>action("print")} className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white px-2 py-3 text-xs font-bold text-blue-700 sm:text-sm"><Printer size={16} className="shrink-0"/>طباعة السند</button>
        <div className="relative shrink-0">
          <button type="button" aria-label="إجراءات سند القبض" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}
            className="grid h-full min-h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600"><MoreVertical size={19}/></button>
          {menu&&<div className="absolute bottom-full left-0 z-20 mb-1 min-w-[175px] rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
            <button type="button" onClick={()=>action("actions")} className="block w-full rounded-lg px-3 py-2.5 text-start text-sm font-bold hover:bg-slate-50">بقية إجراءات السند</button>
            <button type="button" disabled={disabled} onClick={()=>action("cancel")} className="block w-full rounded-lg px-3 py-2.5 text-start text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">إلغاء التسديد</button>
          </div>}
        </div>
      </div>
    </> : <p className="text-sm text-slate-600">لم يُسجّل سند نقدي مباشر مستقل؛ راجع سجل التسديدات أو الرصيد السابق.</p>}
  </section>;
}
