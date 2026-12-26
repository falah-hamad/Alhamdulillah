import { isInstallmentLocked, installmentLockMessage, lockedScheduleEdit } from "../lib/installmentContinuity";
import { createPortal } from "react-dom";
import { FileText, Check, Lock, Pencil, ArrowUp, ArrowDown, ChevronDown } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { advance, buildUnifiedInstallments, installmentCadence, installmentsByAmount, periodBetween, reopenUnifiedInstallments, type InstallmentDraftRow } from "../lib/unifiedInstallments";
export { periodBetween } from "../lib/unifiedInstallments";
import type { AccountingInvoiceInstallmentAgreement as Agreement, AccountingInvoicePaymentEntry as Payment, InstallmentPlanStep as Step } from "../types";
import { allocateInstallmentPayments, pinPayments, visibleInstallments } from "./AccountingInstallmentSchedule";

type Mode = "simple" | "flexible";

const format = (amount: number) => amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
const cents = (value: number) => Math.round(value * 100);
const units = [
  ["days","يوم","أيام"],["weeks","أسبوع","أسابيع"],
  ["months","شهر","أشهر"],["years","سنة","سنوات"]
] as const;

function PeriodField({every,unit,change,disabled}:{every:string;unit:string;change:(every:string,unit:string)=>void;disabled?:boolean}){
  const n=Number(every);
  const name=units.find(u=>u[0]===unit)??units[2];
  return <div role="group" aria-label="فترة الاستحقاق" className="min-w-0">
    <span>فترة الاستحقاق</span>
    <div dir="rtl" className="mt-1 flex h-11 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600">
      <input disabled={disabled} aria-label="عدد وحدات فترة الاستحقاق" type="text" inputMode="numeric" dir="ltr"
        className="min-w-0 shrink-0 border-0 bg-transparent p-0 text-right outline-none focus:ring-0" style={{width:Math.max(1,every.length)+1.4+"ch"}}
        value={every} onFocus={e=>e.currentTarget.select()} onChange={e=>{
          const v=e.target.value.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15));
          if(/^\d{0,7}$/.test(v))change(v,unit);
        }}/>
      <div className="relative flex min-w-0 flex-1 items-center justify-between">
        <span aria-hidden="true">{n%100>=3&&n%100<=10?name[2]:name[1]}</span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 6l5 5 5-5" stroke="currentColor" strokeWidth="1.7"/></svg>
        <select disabled={disabled} aria-label="وحدة فترة الاستحقاق" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={unit} onChange={e=>change(e.target.value==="days"?every:Number(every)===0?"1":every,e.target.value)}>
          {units.map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
      </div>
    </div>
  </div>;
}

export function buildInstallmentPlan(steps: Step[], mode: Mode | "stages", start: string, balance: number) {
  const rows: { amount: number; dueDate: string }[] = [];
  let previous = start;
  for (const item of steps) {
    const count = mode === "flexible" ? 1 : Number(item.count);
    const every = Number(item.every);
    if (!Number.isInteger(count) || count < 1 || rows.length + count > 60 ||
        !item.every || !Number.isInteger(every) || every < 0 || (every===0 && mode!=="flexible")) return [];
    const first = item.date || advance(previous, every, item.unit);
    const unit = balance % 100 === 0 && balance >= count * 100 ? 100 : 1;
    const share = Math.floor(balance / (count * unit)) * unit;
    for (let index = 0; index < count; index++) {
      const dueDate = index === 0 ? first : advance(first, every * index, item.unit);
      const amount = mode === "simple" ? (index === count - 1 ? balance - share * index : share) / 100 : Number(item.amount);
      rows.push({ dueDate, amount });
      previous = dueDate;
    }
  }
  return rows;
}

const money = (amount: number) => Number.isFinite(amount) ? format(amount) + " د.ع" : "—";
function cadenceLabel(dates: string[], start: string) {
  const rate = installmentCadence(dates, start);
  if (rate.kind === "unknown") return "—";
  if (rate.kind === "mixed") return "مختلط";
  if (rate.kind === "single") return "دفعة واحدة";
  if (rate.kind === "same-day") return "في اليوم نفسه";
  const label = rate.every === 1 ? { days: "يومياً", weeks: "أسبوعياً", months: "شهرياً", years: "سنوياً" }[rate.unit] : null;
  const name = units.find(unit => unit[0] === rate.unit)!;
  return label ?? `كل ${rate.every} ${rate.every % 100 >= 3 && rate.every % 100 <= 10 ? name[2] : name[1]}`;
}

const field = "mt-1 w-full min-w-0 rounded-lg border border-slate-200 bg-white p-2 text-slate-900";

export function InstallmentPlanEditor({ focusId, actionHost, agreement, payments, invoiceTotal, discountAmount, onApply, onClose }: {
  agreement?: Agreement; payments: Payment[]; invoiceTotal: number; discountAmount: number;
  focusId?:string; actionHost?: HTMLDivElement|null; customerName?: string; invoiceReference?: string;
  onApply: (agreement: Agreement, payments: Payment[]) => void; onClose: () => void;
}) {
  const today = new Date().toLocaleDateString("sv-SE");
  const livePayments = payments.filter(p=>!p.cancelledAt);
  const existing = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, livePayments)) : [];
  const open = existing.filter(row => row.amount>0 && !row.id.startsWith("previous-"));
  const historical = agreement?.installments.filter(row=>!open.some(r=>r.id===row.id)) ?? [];
  const lockedAt = (i:number)=>!!open[i]&&isInstallmentLocked(open[i]);
  const lockedTotal = open.reduce((n,row)=>n+(isInstallmentLocked(row)?cents(row.amount):0),0);
  const protectedRows = open.map((row,index)=>({row,index})).filter(({row})=>isInstallmentLocked(row));
  const lockedCount = protectedRows.length;
  const lockedPaid = protectedRows.reduce((sum,{row})=>sum+row.allocated,0);
  const [protectedExpanded,setProtectedExpanded]=useState(true);
  const lastLocked = open.reduce((last,row,i)=>isInstallmentLocked(row)?i:last,-1);
  const [ids,setIds]=useState(open.map(r=>r.id));
  const focusInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(focusId&&focusInput.current){
      focusInput.current.scrollIntoView({block:"center"});
      focusInput.current.focus({preventScroll:true});
      focusInput.current.select();
    }
  },[focusId]);

  // Open legacy stages from the actual outstanding rows, preserving amounts and dates.
  const saved = agreement?.planSettings?.mode === "stages" ? undefined : agreement?.planSettings;
  const savedRows = saved && buildInstallmentPlan(saved.steps, saved.mode, saved.start,
    open.reduce((sum, row) => sum + cents(row.amount), 0));
  const matching = savedRows?.length === open.length && savedRows?.every((row, i) =>
    row.amount === open[i].amount && row.dueDate === open[i].dueDate) ? saved : undefined;
  const [down, setDown] = useState(String(agreement?.downPayment ?? 0));
  const initialUnit=agreement?.frequency==="weekly"?"weeks":"months";
  const firstStep=matching?.mode==="simple"?matching.steps[0]:undefined;
  const firstDate=open[0]?.dueDate;
  const previousStart=matching?.start || (firstDate && advance(firstDate, -Number(firstStep?.every || 1), firstStep?.unit || initialUnit)) || today;
  const initialStart=firstDate && previousStart > firstDate ? firstDate : previousStart;
  const [start,setStart]=useState(initialStart);
  const [count,setCount]=useState(String(open.length || 3));
  const originalCadence = installmentCadence(open.filter(row=>!isInstallmentLocked(row)).map(row=>row.dueDate), lockedCount?undefined:initialStart);
  const [period,setPeriod]=useState(originalCadence.kind === "regular" ? {every:String(originalCadence.every),unit:originalCadence.unit as string} : {every:firstStep?.every || "1",unit:firstStep?.unit || initialUnit});
  const [firstDue,setFirstDue]=useState(firstDate || advance(initialStart,1,initialUnit));
  const [amountInput,setAmountInput]=useState<string|null>(null);
  const [amountError,setAmountError]=useState("");
  const [draft,setDraft]=useState<InstallmentDraftRow[]>(() => {
    const restored = reopenUnifiedInstallments(
    open.map(row => ({ amount: row.amount, dueDate: row.dueDate })),
    open.reduce((sum, row) => sum + cents(row.amount), 0), initialStart, matching?.steps, firstStep?.unit ?? initialUnit, matching?.mode === "simple",
    );
    // Existing agreements must reopen with the actual dates, including legacy month-end schedules.
    const schedule = { firstDate: firstDate || advance(initialStart,1,initialUnit), period };
    const result: InstallmentDraftRow[] = [];
    for (const [i,row] of open.entries()) {
      const candidate = { amount: focusId || row.allocated ? String(row.amount) : restored[i]?.amount };
      if(isInstallmentLocked(row)){result.push({amount:String(row.amount),fixedDate:row.dueDate});continue;}
      const generated = buildUnifiedInstallments([...result,candidate],i+1,initialStart,0,schedule)[i];
      result.push(generated?.dueDate === row.dueDate ? candidate : {...candidate,fixedDate:row.dueDate});
    }
    return result;
  });
  const update=(index:number,patch:Partial<InstallmentDraftRow>)=>{if(lockedAt(index))return;setAmountError("");setDraft(current => {
    const next = [...current];
    next[index] = {...next[index], ...patch};
    return next;
  });};
  const remove=(index:number)=> {
    if(lockedAt(index)||index<=lastLocked)return;
    setIds(current=>current.filter((_,i)=>i!==index));
    setDraft(current => Array.from({length:Number(count)}, (_, i) => current[i] ?? {}).filter((_, i) => i !== index));
    if(index===0 && rows[1])setFirstDue(rows[1].dueDate);
    setCount(String(Number(count)-1));
  };
  const paid = livePayments.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const net = cents(invoiceTotal - discountAmount);
  const financed = net - cents(Number(down));
  const credits=(agreement?.installments||[]).reduce((n,r)=>n+cents(r.returnCreditApplied||0),0);
  const balance = financed + credits - (agreement ? historical.reduce((sum,r)=>sum+cents(r.amount),0) : paid);
  const adjustableBalance = balance - lockedTotal;
  const rows = buildUnifiedInstallments(draft, Number(count), start, balance, {firstDate:firstDue,period});
  const editable = rows.filter((_,i)=>!lockedAt(i));
  const firstEditable = rows.findIndex((_,i)=>!lockedAt(i));
  const minEditableCount = Math.max(agreement ? (adjustableBalance>0?1:0) : 2,lastLocked+1-lockedCount);
  const commonAmount = editable.length && editable.every((row,i)=>i===editable.length-1 ? row.amount<=editable[0].amount || row.automatic && editable.every(r=>r.automatic) : row.amount===editable[0].amount) ? String(editable[0].amount) : "";
  const actualCadence = installmentCadence(editable.map(row=>row.dueDate));
  const rateValue = actualCadence.kind === "mixed" ? "mixed" : actualCadence.kind === "same-day" ? "same-day"
    : actualCadence.kind === "regular" ? actualCadence.every+"-"+actualCadence.unit : period.every+"-"+period.unit;
  const resetDates=(date:string,nextPeriod=period)=>{
    if(!date || firstEditable<0)return;
    setFirstDue(firstEditable===0?date:firstDue);
    if(date<start && firstEditable===0)setStart(date);
    setPeriod(nextPeriod);
    setDraft(current=>{
      let editableIndex=0;
      return Array.from({length:Number(count)},(_,i)=>{
        if(lockedAt(i))return {amount:String(open[i].amount),fixedDate:open[i].dueDate};
        return {amount:current[i]?.amount,fixedDate:advance(date,editableIndex++*Number(nextPeriod.every),nextPeriod.unit)};
      });
    });
  };
  const distributeCount=(value:string)=>{
    setAmountError("");
    const n=Number(value)+lockedCount;
    if(value!==""&&Number.isInteger(n)&&n<lastLocked+1){setAmountError("لا يمكن تقليل عدد الأقساط بما يغيّر تسلسل الأقساط المقفلة.");return;}
    setCount(value===""?"":String(n));
    if(value!==""&&Number.isInteger(n)&&n>=1&&n<=60){
      setIds(current=>current.slice(0,n));
      setDraft(current=>Array.from({length:n},(_,i)=>lockedAt(i)?{amount:String(open[i].amount),fixedDate:open[i].dueDate}:{...current[i],amount:undefined}));
    }
  };
  const commitAmount=()=>{
    if(amountInput===null)return;
    setAmountInput(null);
    if(!amountInput.trim() || amountInput===commonAmount)return;
    const amounts=installmentsByAmount(adjustableBalance,Number(amountInput));
    if(!amounts.length || amounts.length+lockedCount < Math.max(agreement ? 1 : 2,lastLocked+1) || amounts.length+lockedCount>60){
      setAmountError("أدخل مبلغ قسط موجباً يوزّع الرصيد على العدد المسموح من الأقساط (حتى 60).");
      return;
    }
    setAmountError("");
    const date=rows[0]?.dueDate || firstDue;
    setFirstDue(date);
    const n=amounts.length+lockedCount;
    setCount(String(n));setIds(current=>current.slice(0,n));
    let j=0;
    setDraft(current=>Array.from({length:n},(_,i)=>lockedAt(i)?{amount:String(open[i].amount),fixedDate:open[i].dueDate}:{...current[i],...amounts[j++]}));
  };
  const distributedAmount = editable.reduce((sum, row) => sum + cents(row.amount), 0);
  const difference = adjustableBalance - distributedAmount;
  const invoiceBalance = financed - paid;
  const distributionPercent = adjustableBalance > 0 && Number.isFinite(distributedAmount)
    ? Math.max(0,Math.min(100,distributedAmount/adjustableBalance*100))
    : adjustableBalance===0&&distributedAmount===0?100:0;
  const invalidDate = !start || rows.some((row, i) => !row.dueDate || row.dueDate < (i ? rows[i - 1].dueDate : start));
  const invalidAmount = rows.some(row => !Number.isFinite(row.amount) || row.amount <= 0 || cents(row.amount) / 100 !== row.amount);
  const proposed=rows.map((row,i)=>({id:ids[i]||"new-draft-"+i,amount:row.amount,dueDate:row.dueDate}));
  const lockedValid=!agreement||lockedScheduleEdit(open,proposed)!==null;
  const error = amountError || (!Number.isInteger(Number(count)) || !rows.length || Number(count)-lockedCount<minEditableCount
    ? `اختر عدد الأقساط غير المسددة من ${minEditableCount} إلى ${60-lockedCount}`
    : !lockedValid
    ? "تحقق من تسلسل الأقساط ومواعيدها؛ لا يمكن تغيير قسط مقفل."
    : balance <= 0 || Number(down) < 0 || cents(Number(down)) / 100 !== Number(down) ? "تحقق من الرصيد والدفعة المقدمة"
    : invalidDate ? "تحقق من تاريخ البداية ورتّب تواريخ الأقساط"
    : invalidAmount ? "أدخل مبلغاً موجباً لكل قسط"
    : difference ? "يجب أن يطابق مجموع الأقساط الرصيد المتبقي" : "");
  const apply = () => {
    if (error) return;
    const id = String(Date.now());
    const frequency = period.unit === "weeks" ? "weekly" : "monthly";
    const installments = rows.map((row, i) => ({ amount:row.amount,dueDate:row.dueDate,id:ids[i] || "agreement-" + id + "-" + i }));
    const next: Agreement = {
      id: agreement?.id ?? "plan-" + id, createdAt: agreement?.createdAt ?? new Date().toISOString(),
      invoiceTotal, discountAmount, netTotal: net / 100, financedAmount: financed / 100, downPayment: Number(down),
      planSettings: { mode: "flexible", start, steps: rows.map((row, i) => ({
        count: "1", amount: String(row.amount), date: row.dueDate,
        every: row.period.every, unit: row.period.unit, amountAuto: row.automatic,
        dateAuto: i > 0 && !draft[i]?.period && !draft[i]?.fixedDate,
      })) },
      installments, installmentCount: rows.length, firstDueDate: rows[0].dueDate, frequency,
    };
    if (!paid && !agreement) return onApply(next, payments);
    if (!agreement) {
      const prior = { id: "previous-" + id, dueDate: today, amount: paid / 100 };
      return onApply({ ...next, installments: [prior, ...installments] },
        payments.map(entry => entry.returnSettlement?entry:{ ...entry, installmentId: prior.id }));
    }
    const revised=lockedScheduleEdit(open,installments);
    if(!revised)return;
    const active=revised.filter(row=>!row.id.startsWith("previous-") && row.amount>0);
    onApply({...next,...(agreement.info?{info:agreement.info}:{}),installments:[...historical,...revised].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)),installmentCount:active.length,firstDueDate:active[0].dueDate},
      pinPayments(agreement,livePayments));
  };
  const actions = <div className="flex items-center gap-2 whitespace-nowrap text-xs font-bold sm:text-sm">
            <button type="button" disabled={!!error} onClick={apply}
              className="min-h-10 rounded-lg bg-emerald-600 px-3 text-white disabled:opacity-50">حفظ التغييرات</button>
            <button type="button" onClick={onClose}
              className="min-h-10 rounded-lg border border-rose-200 bg-white px-3 text-rose-700">إلغاء</button>
          </div>;
  return <section id="installment-plan" dir="rtl" className="min-w-0 space-y-4 text-sm">
    <section aria-labelledby="installment-details-title" className="space-y-3 text-slate-900">
      <h4 id="installment-details-title" className="flex items-center gap-2 text-base font-extrabold text-indigo-950 sm:text-lg">
        <FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-blue-600"/>معلومات اتفاقية التقسيط
      </h4>
      <div className="grid grid-cols-2 gap-x-2 gap-y-4 text-xs font-bold sm:gap-x-4 sm:text-sm [&>label]:min-w-0 [&_input]:h-11 [&_select]:h-11 [&_input]:text-right [&_input]:tabular-nums [&_input]:focus:border-blue-500 [&_select]:focus:border-blue-500">
        <label>إجمالي مبلغ الفاتورة<input className={field+" !bg-blue-50 text-indigo-950"} readOnly value={money(invoiceTotal)} /></label>
        <label>الدفعة المقدمة<input className={field+" read-only:!bg-slate-50"} type="number" readOnly={paid>0} min="0" step="0.01" value={down} onChange={e=>{setAmountError("");setDown(e.target.value)}} /></label>
      </div>
      <dl className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs font-bold sm:text-sm">
        <div><dt>مبلغ التقسيط</dt><dd className="mt-1 text-slate-900"><bdi>{money(financed/100)}</bdi></dd></div>
        <div><dt>{invoiceBalance<0?"زيادة في تسديد الفاتورة":"المتبقي من دين الفاتورة"}</dt><dd className="mt-1 text-indigo-950"><bdi>{money(Math.abs(invoiceBalance)/100)}</bdi></dd></div>
      </dl>
    </section>
    {!!lockedCount&&<section aria-labelledby="protected-installments-title" className="overflow-hidden rounded-2xl border border-slate-300 bg-slate-100 text-slate-800">
      <h4 id="protected-installments-title">
        <button type="button" aria-expanded={protectedExpanded} aria-controls="protected-installments-list" onClick={()=>setProtectedExpanded(value=>!value)}
          className="flex w-full items-center justify-between gap-2 p-3 text-start font-extrabold sm:p-5">
          <span className="flex items-center gap-2"><Lock size={18} aria-hidden="true"/>الأقساط المسددة ({lockedCount})</span>
          <ChevronDown size={20} aria-hidden="true" className={protectedExpanded?"rotate-180":""}/>
        </button>
      </h4>
      <dl className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 border-t border-slate-200 px-3 py-3 text-center text-xs font-bold sm:px-5 sm:text-sm">
        <div className="min-w-0"><dt>إجمالي مبالغها</dt><dd className="mt-1 break-words tabular-nums"><bdi>{money(lockedTotal/100)}</bdi></dd></div>
        <div className="min-w-0"><dt>المسدد منها</dt><dd className="mt-1 break-words tabular-nums text-emerald-800"><bdi>{money(lockedPaid/100)}</bdi></dd></div>
        <div className="min-w-0"><dt>المتبقي عليها</dt><dd className="mt-1 break-words tabular-nums"><bdi>{money((lockedTotal-lockedPaid)/100)}</bdi></dd></div>
      </dl>
      <div id="protected-installments-list" hidden={!protectedExpanded} className="space-y-2 px-3 pb-3 sm:px-5 sm:pb-5">
        <p className="text-xs font-semibold text-slate-600">للعرض فقط. تبقى ضمن الاتفاقية ولا تشملها التعديلات.</p>
        {protectedRows.map(({row,index})=><div key={row.id} aria-label={"القسط "+(index+1)} className="space-y-2 rounded-xl border border-slate-300 bg-slate-200/70 p-3">
          <div className="flex items-center justify-between gap-2 font-bold"><span className="flex items-center gap-1"><Lock size={15} aria-hidden="true"/>القسط {index+1}</span><span className="text-xs">{row.remaining>0?"مسدد جزئياً":"مسدد بالكامل"}</span></div>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div><dt>مبلغ القسط</dt><dd className="font-bold tabular-nums"><bdi>{money(row.amount)}</bdi></dd></div>
            <div><dt>تاريخ الاستحقاق</dt><dd className="font-bold tabular-nums"><bdi>{row.dueDate}</bdi></dd></div>
            <div><dt>المسدد</dt><dd className="font-bold tabular-nums"><bdi>{money(row.allocated/100)}</bdi></dd></div>
            <div><dt>المتبقي</dt><dd className="font-bold tabular-nums"><bdi>{money(row.remaining)}</bdi></dd></div>
          </dl>
          <p className="text-xs font-semibold text-slate-700">{installmentLockMessage(row)}</p>
        </div>)}
      </div>
    </section>}
    <section aria-labelledby="editable-installments-title" className="space-y-4 rounded-2xl border border-blue-200 bg-white p-3 text-slate-900 sm:p-5">
      <h4 id="editable-installments-title" className="flex items-center gap-2 text-base font-extrabold text-indigo-950"><Pencil size={18} aria-hidden="true"/>الأقساط غير المسددة</h4>
      <p className="rounded-lg bg-blue-50 p-2 text-xs font-semibold text-blue-900">التعديل هنا يخص الأقساط غير المسددة فقط. لا تتغير مبالغ أو مواعيد أو تسلسل الأقساط المسددة كلياً أو جزئياً.</p>
      <div role="group" aria-label="ضبط الأقساط غير المسددة" className="contents">
      <div aria-label="متابعة توزيع الأقساط" className="sticky top-0 z-10 mt-4 space-y-2 rounded-t-2xl border border-b-0 border-[#93c5fd] bg-[#e8f2ff] px-3 pt-3 pb-2 sm:px-4 sm:pt-4">
        <dl className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 text-center text-xs font-bold sm:text-sm">
          <div className="min-w-0"><dt>المطلوب توزيعه</dt><dd className="mt-1 break-words tabular-nums text-indigo-950"><bdi>{money(adjustableBalance/100)}</bdi></dd></div>
          <div className="min-w-0"><dt>المبلغ الموزع</dt><dd className="mt-1 break-words tabular-nums text-indigo-950"><bdi>{money(distributedAmount/100)}</bdi></dd></div>
          <div className="min-w-0"><dt>{difference<0?"الزيادة في التوزيع":"المتبقي للتوزيع"}</dt><dd className={"mt-1 break-words tabular-nums "+(difference?"text-rose-700":"text-emerald-700")}><bdi>{money(Math.abs(difference)/100)}</bdi></dd></div>
        </dl>
        <div role="progressbar" aria-label="نسبة توزيع مبلغ الأقساط غير المسددة" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(distributionPercent)}
          className="h-2 overflow-hidden rounded-full bg-[#cbdcf1]">
          <div className={"h-full rounded-full "+(difference<0?"bg-rose-500":difference===0?"bg-emerald-500":"bg-blue-500")} style={{width:distributionPercent+"%"}}/>
        </div>
        <div role="status" className={`flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-bold ${difference||error?"bg-rose-50 text-rose-800":"bg-emerald-50 text-emerald-800"}`}>
          {!difference&&!error&&<Check size={16} aria-hidden="true"/>}
          {difference>0?"باقي مبلغ يحتاج إلى توزيع":difference<0?"المبلغ الموزع أكبر من المطلوب":error?"راجع بيانات الأقساط":"التوزيع مكتمل"}
        </div>
      </div>
        <div className="rounded-b-2xl border border-t-0 border-[#93c5fd] bg-[#e8f2ff] px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="grid grid-cols-2 gap-x-2 gap-y-4 border-t border-[#b9d5f4] pt-3 text-xs font-bold text-blue-900 sm:gap-x-4 sm:text-sm [&>label]:min-w-0 [&_input]:h-11 [&_select]:h-11 [&_input]:border-[#b9d5f4] [&_select]:border-[#b9d5f4] [&_input]:text-right [&_input]:tabular-nums [&_input]:focus:border-blue-500 [&_select]:focus:border-blue-500">
        <label>مبلغ القسط<input aria-label="مبلغ القسط في الاتفاقية" disabled={adjustableBalance<=0} className={field} type="number" min="0.01" step="0.01"
          placeholder={editable.length?"متفاوت":"مبلغ القسط"} value={amountInput ?? commonAmount}
          onFocus={e=>{setAmountInput(commonAmount);e.currentTarget.select()}} onChange={e=>setAmountInput(e.target.value)}
          onBlur={commitAmount} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur()}}} /></label>
        <label>عدد الأقساط غير المسددة<input className={field} type="number" disabled={adjustableBalance<=0} min={minEditableCount} max={60-lockedCount} value={count===""?"":String(Number(count)-lockedCount)}
          onChange={e=>distributeCount(e.target.value)} /></label>
        <label>معدل السداد<select disabled={firstEditable<0} className={field} value={firstEditable<0?"none":rateValue} onChange={e=>{
          const [every,unit]=e.target.value.split("-");
          if(unit)resetDates(rows[firstEditable]?.dueDate || firstDue,{every,unit});
        }}>
          {firstEditable<0&&<option value="none">—</option>}
          {rateValue==="mixed" && <option value="mixed" disabled>مختلط</option>}
          {rateValue==="same-day" && <option value="same-day" disabled>في اليوم نفسه</option>}
          {!["mixed","same-day","1-days","1-weeks","2-weeks","1-months","3-months","6-months","1-years"].includes(rateValue) &&
            <option value={rateValue}>{cadenceLabel(editable.map(row=>row.dueDate),lockedCount?"":start)}</option>}
          <option value="1-days">يومياً</option><option value="1-weeks">أسبوعياً</option>
          <option value="2-weeks">كل أسبوعين</option><option value="1-months">شهرياً</option>
          <option value="3-months">كل 3 أشهر</option><option value="6-months">كل 6 أشهر</option>
          <option value="1-years">سنوياً</option>
        </select></label>
        <label>{lockedCount?"بدء الأقساط القابلة للتعديل":"تاريخ بدء الأقساط"}<input disabled={firstEditable<0} className={field} type="date" value={rows[firstEditable]?.dueDate || (!lockedCount?firstDue:"")}
          onChange={e=>resetDates(e.target.value)} /></label>
      </div>
        </div>
      </div>
    {!editable.length&&adjustableBalance<=0&&<p className="text-slate-600 text-sm">لا توجد أقساط غير مسددة قابلة للتعديل.</p>}
    {focusId&&<p className="rounded-xl bg-blue-50 p-3 text-sm">عدّل مبلغ القسط المحدد، ثم عدّل الفرق يدوياً في قسط آخر ليطابق المجموع مبلغ الاتفاقية.</p>}
    <div className="space-y-2">
      {rows.map((row, i) => {
        const base = i ? rows[i - 1].dueDate : start;
        const item = draft[i] ?? {};
        if(lockedAt(i))return null;
        return <div key={ids[i]||i} aria-label={"القسط "+(i+1)} className="space-y-2 rounded-xl bg-slate-50 p-3">
          <div className="flex justify-between font-bold">
            <span className="flex items-center gap-1"><Pencil size={15}/> القسط {i+1}</span>
            <span className="text-xs">قابل للتعديل</span>
            {rows.length > (agreement ? 1 : 2) && <button type="button" disabled={i<=lastLocked} title={i<=lastLocked?"حذف هذا القسط يغيّر تسلسل قسط مقفل":undefined} aria-label={`حذف القسط ${i+1}`} className="text-rose-700 disabled:text-slate-400" onClick={() => remove(i)}>حذف</button>}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-[1fr_1.1fr_1.4fr] sm:text-base [&>label]:min-w-0 [&>label>input]:h-11 [&>label>input]:px-1">
            <label>مبلغ القسط<input ref={focusId&&ids[i]===focusId?focusInput:undefined} className={field} type="number" min="0" step="0.01"
              value={item.amount ?? row.amount} placeholder={String(row.amount)}
              onFocus={e=>e.currentTarget.select()} onChange={e=>update(i,{amount:e.target.value})} /></label>
            <PeriodField every={row.period.every} unit={row.period.unit}
              change={(every,unit)=>update(i,{period:{every,unit},fixedDate:undefined})} />
            <label className="col-span-2 sm:col-span-1">تاريخ الاستحقاق<input className={field} type="date"
              min={base || undefined} value={row.dueDate} onChange={e=>{
                const date=e.target.value;
                if(date && base && date>=base)update(i,{fixedDate:date,period:periodBetween(base,date,row.period.unit)});
              }} /></label>
          </div>
          {i<=lastLocked&&<p className="text-xs text-slate-600">الحذف غير متاح هنا لأنه يغيّر رقم قسط مقفل بعده.</p>}
          <div className="flex gap-3 text-xs text-blue-700">
            {[-1,1].map(delta=>{const j=i+delta;return <button key={delta} type="button" disabled={j<0||j>=rows.length||lockedAt(j)} aria-label={delta<0?"نقل القسط لأعلى":"نقل القسط لأسفل"} className="flex items-center gap-1 disabled:opacity-40" onClick={()=>{
              if(j<0||j>=rows.length||lockedAt(j))return;
              setIds(old=>{const next=Array.from({length:rows.length},(_,k)=>old[k]||"");[next[i],next[j]]=[next[j],next[i]];return next});
              setDraft(old=>{const next=Array.from({length:rows.length},(_,k)=>({...old[k]}));next[i]={amount:String(rows[j].amount),fixedDate:rows[i].dueDate};next[j]={amount:String(rows[i].amount),fixedDate:rows[j].dueDate};return next});
            }}>{delta<0?<ArrowUp size={15}/>:<ArrowDown size={15}/>} {delta<0?"نقل لأعلى":"نقل لأسفل"}</button>})}
          </div>
        </div>;
      })}
    </div>
    <div className="flex flex-wrap justify-between gap-2 text-sm">
      {adjustableBalance>0 && rows.length > 0 && rows.length < 60 &&
        <button type="button" className="font-bold text-indigo-700" onClick={()=>{
          setDraft(current => current.slice(0,rows.length));
          setCount(String(rows.length+1));
        }}>+ إضافة قسط</button>}
      {rows.some((row,i)=>!lockedAt(i)&&!row.automatic) &&
        <button type="button" className="font-bold text-indigo-700" onClick={()=>{setAmountError("");setDraft(current=>current.map((row,i)=>lockedAt(i)?{amount:String(open[i].amount),fixedDate:open[i].dueDate}:row && {...row,amount:undefined}))}}>توزيع المبلغ بالتساوي</button>}
    </div>
    {error && <p className="text-rose-700">{error}</p>}
    </section>
    {actionHost ? createPortal(actions,actionHost) : actions}
  </section>;
}
