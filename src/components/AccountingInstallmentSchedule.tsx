import {isInstallmentLocked, installmentLockMessage, lockedScheduleEdit} from "../lib/installmentContinuity";
import {installmentReceipts, invoiceWindow} from "../lib/receiptTimeline";
import {InstallmentView,type DetailActions} from "./InstallmentView";
import { installmentCadence } from "../lib/unifiedInstallments";
import { History, Pencil, Trash2, CalendarDays, MoreVertical } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AccountingInvoiceInstallmentAgreement, AccountingInvoicePaymentEntry } from "../types";

const amountFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" });
const headers = ["القسط", "تاريخ الاستحقاق", "المستحق", "المسدّد لهذا القسط", "المتبقي عليه", "الحالة"];

const toMinorUnits = (amount: number) => Math.round(amount * 100);

export function allocateInstallmentPayments(
  agreement: AccountingInvoiceInstallmentAgreement,
  payments: AccountingInvoicePaymentEntry[],
) {
  const targeted = new Map(agreement.installments.map(item => [item.id, 0]));
  let unallocated = 0;
  for (const payment of payments) {
    if(payment.cancelledAt||payment.returnSettlement)continue;
    const splits = payment.installmentAllocations ?? [{ installmentId: payment.installmentId, amount: payment.amount }];
    for (const split of splits) {
      const amount = toMinorUnits(split.amount);
      const allocated = split.installmentId ? targeted.get(split.installmentId) : undefined;
      if (allocated === undefined) unallocated += amount;
      else targeted.set(split.installmentId!, allocated + amount);
    }
  }

  const installments = [...agreement.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const item of installments) {
    unallocated += Math.max(0, (targeted.get(item.id) ?? 0) - Math.max(0,toMinorUnits(item.amount)-toMinorUnits(item.returnCreditApplied||0)));
  }

  return installments.map(item => {
    const due = toMinorUnits(item.amount);
    const capacity=Math.max(0,due-toMinorUnits(item.returnCreditApplied||0));
    const direct = Math.min(capacity, targeted.get(item.id) ?? 0);
    const legacy = Math.min(capacity - direct, Math.max(0,unallocated));
    unallocated -= legacy;
    return { ...item, allocated: direct + legacy, remaining: Math.max(0,due - direct - legacy - toMinorUnits(item.returnCreditApplied||0)) / 100 };
  });
}

export function changeInstallmentBalance(
  agreement: AccountingInvoiceInstallmentAgreement,
  payments: AccountingInvoicePaymentEntry[],
  adjustment: { action: "date"; installmentId: string; dueDate: string },
) {
  const rows = visibleInstallments(allocateInstallmentPayments(agreement, payments.filter(p=>!p.cancelledAt)));
  let installments = agreement.installments;
  if (adjustment.action === "date") {
    const source = rows.find(row => row.id === adjustment.installmentId);
    if (!source?.remaining || isInstallmentLocked(source) || !adjustment.dueDate) return null;
    installments = installments.map(item => item.id === source.id ? { ...item, dueDate: adjustment.dueDate } : item);
    const active=rows.filter(r=>r.amount>0&&!r.id.startsWith("previous-"));
    const sorted=installments.filter(r=>active.some(a=>a.id===r.id)).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
    if(!lockedScheduleEdit(active,sorted))return null;
    if (rows[0].id === source.id) {
      agreement = { ...agreement, firstDueDate: rows[1] && rows[1].dueDate < adjustment.dueDate ? rows[1].dueDate : adjustment.dueDate };
    }
  }

  return { agreement: { ...agreement, installments }, payments: pinPayments(agreement, payments) };
}

// Preserve how older invoice-wide receipts were allocated before changing a row.
export function pinPayments(agreement: AccountingInvoiceInstallmentAgreement, payments: AccountingInvoicePaymentEntry[]) {
  const rows = allocateInstallmentPayments(agreement, payments);
  const ids = new Set(rows.map(row => row.id));
  const alreadyPinned = payments.filter(payment => payment.installmentAllocations || (payment.installmentId && ids.has(payment.installmentId)));
  let preceding = allocateInstallmentPayments({ ...agreement, installments: rows }, alreadyPinned);
  return payments.map(payment => {
    if(payment.returnSettlement)return payment;
    if (alreadyPinned.includes(payment)) return payment;
    alreadyPinned.push(payment);
    const current = allocateInstallmentPayments({ ...agreement, installments: rows }, alreadyPinned);
    const allocations = current.flatMap((row, index) => {
      const amount = row.allocated - preceding[index].allocated;
      return amount > 0 ? [{ installmentId: row.id, amount: amount / 100 }] : [];
    });
    const assigned = allocations.reduce((sum, allocation) => sum + toMinorUnits(allocation.amount), 0);
    const excess = toMinorUnits(payment.amount) - assigned;
    if (excess > 0) allocations.push({ installmentId: "", amount: excess / 100 });
    preceding = current;
    return { ...payment, installmentAllocations: allocations };
  });

}

export function paymentPortion(payment: AccountingInvoicePaymentEntry, installmentId: string) {
  if (!payment.installmentAllocations) return payment.installmentId === installmentId ? payment.amount : 0;
  return payment.installmentAllocations.find(split => split.installmentId === installmentId)?.amount ?? 0;
}

export function cancelInstallmentPayment(
  agreement: AccountingInvoiceInstallmentAgreement, payments: AccountingInvoicePaymentEntry[],
  installmentId: string, paymentId: string | string[],
) {
  const ids = new Set(typeof paymentId === "string" ? [paymentId] : paymentId);
  if (!ids.size) return null;
  const pinned = pinPayments(agreement, payments);
  const matches = pinned.filter(entry => ids.has(entry.id));
  if (matches.length !== ids.size || matches.some(entry => entry.cancelledAt || paymentPortion(entry, installmentId) <= 0)) return null;
  return pinned.filter(entry => !ids.has(entry.id));
}

type ReceiptFields = Pick<AccountingInvoicePaymentEntry,"date"|"time"|"method"|"receivedBy"|"notes">;
type EditState = {id:string; amount:string; fields?:ReceiptFields; ids?:string[]; cancel?:boolean; confirm?:boolean};
function editReceipt({entry,portion}:{entry:AccountingInvoicePaymentEntry;portion:number}):EditState {
  const {date,time,method,receivedBy,notes}=entry;
  return {id:entry.id,amount:String(portion),fields:{date,time:time??"",method:method??"",receivedBy:receivedBy??"",notes:notes??""}};
}

export function correctInstallmentPayment(
  agreement: AccountingInvoiceInstallmentAgreement, payments: AccountingInvoicePaymentEntry[],
  installmentId: string, paymentId: string, amount: number, fields?:ReceiptFields,
) {
  const pinned = pinPayments(agreement, payments);
  const row = allocateInstallmentPayments(agreement, pinned).find(item => item.id === installmentId);
  const payment = pinned.find(entry => entry.id === paymentId);
  if (!row || !payment || !Number.isFinite(amount) || amount <= 0 || amount !== toMinorUnits(amount) / 100) return null;
  const previous = paymentPortion(payment, installmentId);
  const delta = toMinorUnits(amount) - toMinorUnits(previous);
  if (payment.cancelledAt || previous <= 0 || delta > toMinorUnits(row.remaining)) return null;
  if (fields && (!fields.date || !Number.isFinite(Date.parse(fields.date)))) return null;
  const changed = fields && (Object.keys(fields) as (keyof ReceiptFields)[]).some(key=>(fields[key]??"")!==(payment[key]??""));
  if (!delta && !changed) return null;
  const updated = pinned.map(entry => {
    if (entry !== payment) return entry;
    const corrected = { ...entry, ...fields, amount: (toMinorUnits(entry.amount) + delta) / 100 };
    if (entry.installmentAllocations) {
      corrected.installmentAllocations = entry.installmentAllocations.map(split =>
        split.installmentId === installmentId ? { ...split, amount } : split);
    }
    return corrected;
  });
  const after = allocateInstallmentPayments(agreement, updated).find(item => item.id === installmentId);
  return after?.allocated === row.allocated + delta ? updated : null;
}

// Older agreements retain zero-value placeholders for replaced installments.
// Keep paid portions in sequence, even if the new plan starts on an earlier date.
export function visibleInstallments<T extends ReturnType<typeof allocateInstallmentPayments>[number]>(rows: T[]) {
  return rows
    .filter(row => row.balanceAction !== "reschedule" || row.amount > 0)
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate));
}

export function AccountingInstallmentSchedule({ onHistory, agreement, payments, onPay, paymentDisabled, onDateChange, customerName, onPaymentChange, ...actions }: DetailActions & {
  agreement: AccountingInvoiceInstallmentAgreement;
  payments: AccountingInvoicePaymentEntry[];
  onHistory?: (id: string) => void;
  onPay?: (id: string, remaining: number) => void;
  paymentDisabled?: boolean;
  customerName?: string;
  onPaymentChange?: (updated: AccountingInvoicePaymentEntry[], action: "correct" | "cancel") => void;
  onDateChange?: (id: string, date: string) => void;

}) {
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),30000);return ()=>clearInterval(timer)},[]);
  const today = dateFormat.format(now);
  const rows = visibleInstallments(allocateInstallmentPayments(agreement, payments.filter(p=>!p.cancelledAt))).map(item => {
    const paid = item.allocated / 100;
    const remaining = item.remaining;
    const overdue = item.dueDate < today;
    const status = remaining === 0 ? item.returnCreditApplied?"مسوّى بمرتجع":"مسدّد بالكامل" : item.returnCreditApplied?"مسوّى جزئياً بمرتجع":paid > 0
      ? (overdue ? "مسدّد جزئياً ومتأخر" : "مسدّد جزئياً")
      : (overdue ? "متأخر" : "بانتظار التسديد");
    return { ...item, paid, status, isPartial: paid > 0 && remaining > 0 };
  });
  const closeView = () => setSelectedId("");
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClick = useRef(false);
  const [selectedId, setSelectedId] = useState("");
  const [correction, setCorrection] = useState<EditState | null>(null);
  const [newDate, setNewDate] = useState("");
  const selectedIndex = rows.findIndex(row => row.id === selectedId);
  const selected = rows[selectedIndex];
  const receipts = selected?.paid ? pinPayments(agreement, payments.filter(p=>!p.cancelledAt))
    .map(entry => ({ entry, portion: paymentPortion(entry, selectedId) }))
    .filter(receipt => receipt.portion > 0) : [];
  const receipt = receipts.find(item => item.entry.id === correction?.id);
  const chosenIds = new Set<string>(correction?.ids ?? []);
  const chosen = receipts.filter(r => chosenIds.has(r.entry.id));
  const allChosen = receipts.length > 0 && chosen.length === receipts.length;
  const cancellation = correction?.cancel && chosen.length && !paymentDisabled
    ? cancelInstallmentPayment(agreement, payments, selectedId, [...chosenIds]) : null;
  const revised = correction && !correction.cancel && receipt && selected && !paymentDisabled
    ? correctInstallmentPayment(agreement, payments, selectedId, correction.id, Number(correction.amount),correction.fields) : null;
  const stopHold = () => {
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = null;
  };
  useEffect(() => stopHold, []);
  const openActions = (row: typeof rows[number]) => {
    stopHold();
    setCorrection(null);
    setSelectedId(row.id);
    setNewDate(row.dueDate);

  };
  const actionStyle = "w-full flex items-center gap-2 px-4 py-3 text-start text-sm font-bold rounded-xl hover:bg-slate-100 text-slate-700 [&>svg]:size-5 [&>svg]:shrink-0";
  const scheduled = rows.filter(r => !r.id.startsWith("previous-") && r.amount > 0)
    .sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
  const outstanding = scheduled.filter(r=>r.remaining>0);
  const outstandingCount = outstanding.length;
  const upcoming = outstanding[0];
  const days = upcoming ? Math.round((Date.parse(upcoming.dueDate)-Date.parse(today))/86400000) : 0;
  const dayText = new Intl.NumberFormat("ar-IQ-u-nu-latn",{style:"unit",unit:"day",unitDisplay:"long"}).format(Math.abs(days));
  const timing = !Number.isFinite(days) ? "راجع تاريخ الاستحقاق" : days<0 ? "متأخر منذ "+dayText : days===0 ? "يستحق اليوم" : "باقي "+dayText;
  const dates = scheduled.map(r=>r.dueDate);
  const cadence = installmentCadence(dates,agreement.planSettings?.start);
  const rate = cadence.kind==="regular" ? (cadence.every===1 ?
    {days:"يومياً",weeks:"أسبوعياً",months:"شهرياً",years:"سنوياً"}[cadence.unit] :
    "كل "+new Intl.NumberFormat("ar-IQ-u-nu-latn",{style:"unit",unit:cadence.unit.slice(0,-1),unitDisplay:"long"}).format(cadence.every))
    : cadence.kind==="single"?"دفعة واحدة":cadence.kind==="same-day"?"في اليوم نفسه":cadence.kind==="mixed"?"مخصّص":"—";
  const money = (v:number)=>amountFormat.format(v)+" د.ع";
  const total = toMinorUnits(agreement.netTotal);
  const paid = rows.reduce((sum,row)=>sum+row.allocated,toMinorUnits(agreement.downPayment));
  const percent = total>0 ? Math.min(outstandingCount?99.99:100,Math.round(paid*10000/total)/100) : 0;
  const uniform = scheduled.length>0 && scheduled.every(r=>r.amount===scheduled[0].amount);
  const facts = [
    ["مبلغ الاتفاقية",money(agreement.netTotal)],["الدفعة المقدمة",money(agreement.downPayment)],
    ["عدد الأقساط",scheduled.length],["مبلغ القسط",uniform?money(scheduled[0].amount):scheduled.length?"متغيّر":"—"],
    ["معدل السداد",rate],["الأقساط المتبقية",outstandingCount],
    ["أول استحقاق",dates[0]||"—"],["آخر استحقاق",dates[dates.length-1]||"—"]
  ];
  return (
    <div className="space-y-4 rounded-xl border border-indigo-100 bg-white p-3" dir="rtl">
      <section aria-label="معلومات اتفاقية التقسيط" className="rounded-xl bg-slate-50 p-3">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 md:grid-cols-4">
          {facts.map(([label,value])=><div key={label}><dt className="text-xs text-slate-600">{label}</dt>
            <dd className="mt-1 text-sm font-bold text-slate-900"><bdi>{value}</bdi></dd></div>)}
        </dl>
        <div className="mt-4 flex justify-between text-xs font-bold text-emerald-800"><span>نسبة التسديد</span><bdi dir="ltr">{percent}%</bdi></div>
        <div role="progressbar" aria-label="نسبة التسديد" aria-valuenow={percent} className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full rounded-full bg-emerald-600" style={{width:percent+"%"}}/>
        </div>
      </section>
      <h5 className="font-extrabold text-slate-800">جدول الأقساط الحالي</h5>
        {selected && <div><InstallmentView {...actions}
          resetDialog={()=>setCorrection(null)}
          dialogTitle={correction ? correction.cancel ? (correction.confirm ? "تأكيد إلغاء التسديد" : "إلغاء التسديد") : (correction.fields ? "إعادة تسديد القسط "+(selectedIndex+1) : "إعادة تسديد") : undefined}
          navigate={index=>openActions(rows[index])}
          invoiceBalances={invoiceWindow(payments,agreement.financedAmount,receipts.map(r=>r.entry.id))}
          row={selected} number={selectedIndex+1} count={rows.length} today={today} disabled={paymentDisabled}
          info={agreement.info?.find(i=>i.id===selected.id)??{id:selected.id}} receipts={receipts}
          close={()=>closeView()} customer={customerName}
          pay={onPay?()=>{closeView();onPay(selected.id,selected.remaining)}:undefined}>
          {!correction && onHistory && <button type="button" className={actionStyle}
            onClick={() => { closeView(); onHistory(selected.id); }}>
            <History className="text-indigo-600" />فتح السجل الكامل لهذا القسط
          </button>}
          {receipts.length > 0 && onPaymentChange && !paymentDisabled && (
            correction ? <div className="space-y-3">
              {!correction.confirm && !correction.fields && <fieldset className="min-w-0">
                <legend className="mb-2 font-semibold">
                  {correction.cancel ? "اختر التسديدات المراد إلغاؤها" : "اختر التسديد المراد تصحيحه"}
                </legend>
                {correction.cancel && receipts.length>1 && <div className="mb-2 flex items-center justify-between">
                  <button type="button" className="rounded-lg bg-blue-50 px-3 py-2 font-bold text-blue-700"
                    onClick={() => setCorrection({...correction, ids:allChosen ? [] : receipts.map(r=>r.entry.id)})}>
                    {allChosen ? "إلغاء التحديد" : "تحديد الكل"}
                  </button>
                  <span>المحدد {chosen.length} من {receipts.length}</span>
                </div>}
                <div className="max-h-[32dvh] space-y-2 overflow-y-auto overscroll-contain">
                  {installmentReceipts(receipts,selected.amount).map(({entry,portion,number}) => {
                    const active = correction.cancel ? chosenIds.has(entry.id) : correction.id === entry.id;
                    return <button key={entry.id} type="button" role={correction.cancel ? "checkbox" : undefined} aria-checked={correction.cancel ? active : undefined} aria-pressed={correction.cancel ? undefined : active}
                      className={"flex w-full items-center gap-3 rounded-xl border p-3 text-start " +
                        (active ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-900")}
                      onClick={() => {
                        if (!correction.cancel) return setCorrection(editReceipt({entry,portion}));
                        const next = new Set<string>(chosenIds);
                        if (active) next.delete(entry.id);
                        else next.add(entry.id);
                        setCorrection({...correction,ids:[...next]});
                      }}>
                      {correction.cancel ? <span aria-hidden="true" className={"grid size-5 shrink-0 place-items-center rounded border text-sm text-white " +
                        (active ? "border-blue-600 bg-blue-600" : "border-slate-400")}>{active ? "✓" : ""}</span> :
                      <span aria-hidden="true" className={"size-4 shrink-0 rounded-full " +
                        (active ? "border-[5px] border-blue-600 bg-white" : "border border-slate-400")} />}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap justify-between gap-x-2 font-bold">
                          <span>تسديد {number}</span><span>{amountFormat.format(portion)} د.ع</span>
                        </span>
                        <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-slate-600">
                          <bdi>{entry.date}</bdi><bdi>{entry.time}</bdi><span>{entry.method}</span>
                        </span>
                      </span>
                    </button>;
                  })}
                </div>
              </fieldset>}
              {correction.cancel && !correction.confirm && <button type="button" disabled={!cancellation}
                className="w-full rounded-xl bg-rose-700 p-3 font-bold text-white disabled:opacity-40"
                onClick={()=>setCorrection({...correction,confirm:true})}>إلغاء التسديد</button>}
              {correction.confirm && !cancellation && <p>تغيّرت التسديدات. ارجع وأعد الاختيار.</p>}
              {correction.confirm && cancellation && (
                <div className="space-y-2 rounded-xl bg-rose-50 p-3 text-rose-950">
                  <p>العميل <strong>{customerName}</strong></p>
                  {installmentReceipts(receipts,selected.amount).filter(r=>chosenIds.has(r.entry.id)).map(({entry,number})=>
                    <div key={entry.id} className="border-b border-rose-200 pb-2 break-words">
                      <strong>تسديد {number} · {amountFormat.format(entry.amount)} د.ع</strong>
                      <p><bdi>{entry.date}</bdi> <bdi>{entry.time}</bdi> {entry.method}</p>
                      {entry.notes && <p>{entry.notes}</p>}
                    </div>)}
                  <p>إجمالي مبلغ الإلغاء <strong>{amountFormat.format(chosen.reduce((sum,r)=>sum+toMinorUnits(r.entry.amount),0)/100)} د.ع</strong></p>
                  {chosen.some(r=>r.entry.amount !== r.portion) && <p>التحديد يشمل تسديداً موزّعاً. سيُلغى بالكامل على جميع الأقساط المرتبطة به.</p>}
                  {visibleInstallments(allocateInstallmentPayments(agreement, cancellation)).map((row, index) =>
                    row.remaining !== rows[index]?.remaining && (
                      <p key={row.id}>المتبقي على القسط {index + 1} بعد الإلغاء <strong>{amountFormat.format(row.remaining)} د.ع</strong></p>
                    ))}
                  <p>يثبت الإلغاء عند الضغط على «حفظ التغييرات».</p>
                  <button type="button" className="w-full rounded-xl bg-rose-700 p-3 font-bold text-white"
                    onClick={() => {
                      closeView();
                      onPaymentChange(cancellation, "cancel");
                    }}>تأكيد إلغاء التسديد</button>
                </div>
              )}
              {correction.fields && receipt && <>
                <p className="rounded-xl bg-indigo-50 p-3 font-bold text-indigo-900">المتبقي على القسط {amountFormat.format(selected.remaining)} د.ع</p>
                {receipt.entry.amount!==receipt.portion && <p className="text-amber-800">المبلغ يخص هذا القسط فقط. باقي الحقول تخص الوصل المشترك بالكامل.</p>}
                <div className="grid grid-cols-2 gap-3">
                  <label className="col-span-2 grid gap-1">مبلغ التسديد
                    <input type="number" inputMode="decimal" min="0.01" step="0.01" value={correction.amount}
                      className="min-w-0 rounded-xl border p-2" onFocus={event=>event.target.select()}
                      onChange={e=>setCorrection({...correction,amount:e.target.value})}/>
                  </label>
                  {([["date","تاريخ التسديد","date"],["method","طريقة التسديد","text"],["time","وقت التسديد","time"],["receivedBy","مستلم المبلغ","text"],["notes","ملاحظة (اختياري)","text"]] as const).map(([key,label,type])=>
                    <label key={key} className={"grid min-w-0 gap-1 "+(key==="notes"?"col-span-2":"")}>{label}
                      <input className="min-w-0 w-full rounded-xl border p-2" type={type} value={correction.fields?.[key]??""}
                        onChange={e=>setCorrection({...correction,fields:{...correction.fields!,[key]:e.target.value}})}/>
                    </label>)}
                </div>
                <p>أقصى مبلغ لهذا التسديد {amountFormat.format(receipt.portion+selected.remaining)} د.ع</p>
                {revised && <p className="font-bold text-indigo-800">المتبقي بعد التصحيح {amountFormat.format(selected.remaining+receipt.portion-Number(correction.amount))} د.ع</p>}
                <p>يثبت التصحيح عند الضغط على «حفظ التغييرات».</p>
                <button type="button" disabled={!revised} className="w-full rounded-xl bg-blue-600 p-3 font-bold text-white disabled:opacity-50"
                  onClick={()=>{if(revised){closeView();onPaymentChange(revised,"correct")}}}>إعادة تسديد</button>
              </>}
              <button type="button" className={actionStyle} onClick={()=>{
                if(correction.confirm) setCorrection({...correction,confirm:false});
                else if(correction.fields && receipts.length>1) setCorrection({id:"",amount:""});
                else setCorrection(null);
              }}>{correction.fields?"إلغاء":"رجوع"}</button>
            </div> : <>
              <button type="button" className={actionStyle} onClick={()=>setCorrection(receipts.length===1?editReceipt(receipts[0]):{id:"",amount:""})}>
                <Pencil aria-hidden="true" className="text-blue-600" />إعادة التسديد</button>
              <button type="button" className={actionStyle + " !text-rose-600"}
                onClick={() => setCorrection({ id: "", ids: receipts.length === 1 ? [receipts[0].entry.id] : [], amount: "", cancel: true })}>
                <Trash2 aria-hidden="true" className="text-rose-600" />إلغاء التسديد
              </button>
            </>
          )}
          {!correction && isInstallmentLocked(selected) && <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-700">{installmentLockMessage(selected)}</p>}
          {!correction && !isInstallmentLocked(selected) && selected.remaining > 0 && !paymentDisabled && <>
            {onDateChange && <details>
              <summary className={actionStyle + " cursor-pointer list-none [&::-webkit-details-marker]:hidden"}><CalendarDays aria-hidden="true" className="text-indigo-600" />تغيير موعد الاستحقاق</summary>
              <label className="block px-4"><span className="sr-only">موعد الاستحقاق</span>
                <input type="date" value={newDate} onChange={event => setNewDate(event.target.value)}
                  className="mt-1 block w-full rounded-lg border p-2" />
              </label>
              {newDate && newDate !== selected.dueDate && <button type="button" className={actionStyle}
                onClick={() => { closeView(); onDateChange(selected.id, newDate); }}>تطبيق الموعد على القسط</button>}
            </details>}
          </>}
        </InstallmentView></div>}

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table aria-label="جدول الأقساط الحالي" className="w-full min-w-[420px] border-collapse text-center text-xs sm:text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>{(onPay ? [...headers, "إجراءات"] : headers).map(header => <th key={header} scope="col" className="p-2">{header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} tabIndex={0} aria-haspopup="dialog"
                className="select-none border-t border-slate-100 focus-visible:bg-blue-50"
                style={{ WebkitTouchCallout: "none" }}
                onPointerDown={event => {
                  stopHold();
                  suppressClick.current = false;
                  if (!event.isPrimary || event.button !== 0) return;
                  hold.current = setTimeout(() => {
                    suppressClick.current = true;
                    openActions(row);
                  }, 550);
                }}
                onPointerLeave={stopHold} onPointerCancel={stopHold} onPointerUp={stopHold}
                onContextMenu={event => {
                  event.preventDefault();
                  if (!selectedId) openActions(row);
                }}
                onClickCapture={event => {
                  if (suppressClick.current && event.detail) event.stopPropagation();
                  suppressClick.current = false;
                }}
                onKeyDown={event => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    openActions(row);
                  }
                }}>
                <th scope="row" className="p-2 font-normal">{index + 1}
                  {row.remaining>0 && agreement.info?.some(i=>i.id===row.id && i.reminder && Date.parse(i.reminder)<=now.getTime()) &&
                    <span role="status" className="block rounded bg-amber-100 p-1 text-amber-900">حان التذكير</span>}
                </th>
                <td className="whitespace-nowrap p-2" dir="ltr">{row.dueDate}</td>
                <td className="whitespace-nowrap p-2 font-bold">{amountFormat.format(row.amount)} د.ع</td>
                <td className="whitespace-nowrap p-2 text-emerald-800">{amountFormat.format(row.paid)} د.ع{row.returnCreditApplied?<small className="block text-blue-700">مرتجع {amountFormat.format(row.returnCreditApplied)}</small>:null}</td>
                <td className="whitespace-nowrap p-2">{amountFormat.format(row.remaining)} د.ع</td>
                <td className="p-2">
                  {(!row.balanceAction || row.balanceAction==="reschedule" || row.remaining > 0) && row.status}
                  {!!row.movedAmount && row.balanceAction!=="reschedule" && <span className="block text-indigo-800">
                    {row.balanceAction === "distribute" ? "وُزّع على الأقساط اللاحقة" : "مرحّل"} {amountFormat.format(row.movedAmount)} د.ع
                  </span>}
                </td>
                {onPay && <td className="p-1">
                  <button type="button" aria-haspopup="dialog" aria-label={"إجراءات القسط "+(index+1)} onClick={()=>openActions(row)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100"><MoreVertical size={20}/></button>
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {upcoming ? <section aria-label="القسط القادم" className="space-y-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
          <h5 className="text-blue-900">القسط القادم · رقم {rows.indexOf(upcoming)+1}</h5>
          <span className={days<0?"text-red-700":"text-blue-800"}>{timing}</span>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>تاريخ الاستحقاق<dd className="font-bold"><bdi>{upcoming.dueDate}</bdi></dd></div>
          <div>مبلغ القسط<dd className="font-bold">{money(upcoming.amount)}</dd></div>
          <div>المسدّد<dd className="font-bold text-emerald-700">{money(upcoming.paid)}</dd></div>
          <div>المطلوب تسديده<dd className="font-bold text-blue-900">{money(upcoming.remaining)}</dd></div>
        </dl>
        {onPay&&<button type="button" disabled={paymentDisabled} onClick={()=>onPay(upcoming.id,upcoming.remaining)}
          className="w-full rounded-lg bg-blue-600 py-2.5 font-bold text-white disabled:opacity-50">
          {upcoming.isPartial?"إكمال التسديد":"تسديد القسط"}
        </button>}
      </section> : scheduled.length>0 && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-center font-bold text-emerald-800">اكتمل تسديد جميع الأقساط</p>}
    </div>
  );
}
