import { editedSchedule } from "../lib/installmentContinuity";
import { createPortal } from "react-dom";
import { FileText, Check } from "lucide-react";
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

function PeriodField({every,unit,change}:{every:string;unit:string;change:(every:string,unit:string)=>void}){
  const n=Number(every);
  const name=units.find(u=>u[0]===unit)??units[2];
  return <div role="group" aria-label="فترة الاستحقاق" className="min-w-0">
    <span>فترة الاستحقاق</span>
    <div dir="rtl" className="mt-1 flex h-11 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600">
      <input aria-label="عدد وحدات فترة الاستحقاق" type="text" inputMode="numeric" dir="ltr"
        className="min-w-0 shrink-0 border-0 bg-transparent p-0 text-right outline-none focus:ring-0" style={{width:Math.max(1,every.length)+1.4+"ch"}}
        value={every} onFocus={e=>e.currentTarget.select()} onChange={e=>{
          const v=e.target.value.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15));
          if(/^\d{0,7}$/.test(v))change(v,unit);
        }}/>
      <div className="relative flex min-w-0 flex-1 items-center justify-between">
        <span aria-hidden="true">{n%100>=3&&n%100<=10?name[2]:name[1]}</span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 6l5 5 5-5" stroke="currentColor" strokeWidth="1.7"/></svg>
        <select aria-label="وحدة فترة الاستحقاق" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={unit} onChange={e=>change(e.target.value==="days"?every:Number(every)===0?"1":every,e.target.value)}>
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
  const existing = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, payments)) : [];
  const open = existing.filter(row => row.remaining > 0);
  const focusInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(focusId&&focusInput.current){
      focusInput.current.scrollIntoView({block:"center"});
      focusInput.current.focus({preventScroll:true});
      focusInput.current.select();
    }
  },[focusId]);
  const retained = existing.filter(row => row.remaining===0 && !row.id.startsWith("previous-")).length;
  const partial = open.reduce((n,row)=>n+row.allocated,0);
  const lastPartial = open.reduce((last,row,i)=>row.allocated>0?i:last,-1);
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
  const originalCadence = installmentCadence(open.map(row=>row.dueDate), initialStart);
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
      const generated = buildUnifiedInstallments([...result,candidate],i+1,initialStart,0,schedule)[i];
      result.push(generated?.dueDate === row.dueDate ? candidate : {...candidate,fixedDate:row.dueDate});
    }
    return result;
  });
  const update=(index:number,patch:Partial<InstallmentDraftRow>)=>{setAmountError("");setDraft(current => {
    const next = [...current];
    next[index] = {...next[index], ...patch};
    return next;
  });};
  const remove=(index:number)=> {
    setDraft(current => Array.from({length:Number(count)}, (_, i) => current[i] ?? {}).filter((_, i) => i !== index));
    if(index===0 && rows[1])setFirstDue(rows[1].dueDate);
    setCount(String(Number(count)-1));
  };
  const paid = payments.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const net = cents(invoiceTotal - discountAmount);
  const financed = net - cents(Number(down));
  const balance = financed - paid + partial;
  const rows = buildUnifiedInstallments(draft, Number(count), start, balance, {firstDate:firstDue,period});
  const commonAmount = rows.length && rows.every((row,i)=>i===rows.length-1 ? row.amount<=rows[0].amount || row.automatic && rows.every(r=>r.automatic) : row.amount===rows[0].amount) ? String(rows[0].amount) : "";
  const actualCadence = installmentCadence(rows.map(row=>row.dueDate));
  const rateValue = actualCadence.kind === "mixed" ? "mixed" : actualCadence.kind === "same-day" ? "same-day"
    : actualCadence.kind === "regular" ? actualCadence.every+"-"+actualCadence.unit : period.every+"-"+period.unit;
  const resetDates=(date:string,nextPeriod=period)=>{
    setFirstDue(date);
    if(date && date<start)setStart(date);
    setPeriod(nextPeriod);
    setDraft(current=>current.map(row=>({amount:row?.amount})));
  };
  const distributeCount=(value:string)=>{
    setAmountError("");
    setCount(value);
    const n=Number(value);
    if(Number.isInteger(n)&&n>=1&&n<=60)setDraft(current=>current.slice(0,n).map(row=>({...row,amount:undefined})));
  };
  const commitAmount=()=>{
    if(amountInput===null)return;
    setAmountInput(null);
    if(!amountInput.trim() || amountInput===commonAmount)return;
    const amounts=installmentsByAmount(balance,Number(amountInput));
    if(amounts.length < (agreement ? 1 : 2)){
      setAmountError("أدخل مبلغ قسط موجباً يوزّع الرصيد على العدد المسموح من الأقساط (حتى 60).");
      return;
    }
    setAmountError("");
    const date=rows[0]?.dueDate || firstDue;
    setFirstDue(date);
    setCount(String(amounts.length));
    setDraft(current=>amounts.map((row,i)=>({...current[i],...row})));
  };
  const difference = balance - rows.reduce((sum, row) => sum + cents(row.amount), 0);
  const invalidDate = !start || rows.some((row, i) => !row.dueDate || row.dueDate < (i ? rows[i - 1].dueDate : start));
  const invalidAmount = rows.some(row => !Number.isFinite(row.amount) || row.amount <= 0 || cents(row.amount) / 100 !== row.amount);
  const error = amountError || (open.some((r,i)=>r.allocated>0 && (!rows[i] || cents(rows[i].amount)<r.allocated))
    ? "لا يمكن حذف قسط مسدّد جزئياً أو تقليل مبلغه عن المسدّد"
    : balance <= 0 || Number(down) < 0 || cents(Number(down)) / 100 !== Number(down) ? "تحقق من الرصيد والدفعة المقدمة"
    : !rows.length || (!agreement && rows.length < 2) ? "اختر عدد الأقساط من 2 إلى 60"
    : invalidDate ? "تحقق من تاريخ البداية ورتّب تواريخ الأقساط"
    : invalidAmount ? "أدخل مبلغاً موجباً لكل قسط"
    : difference ? "يجب أن يطابق مجموع الأقساط الرصيد المتبقي" : "");
  const apply = () => {
    if (error) return;
    const id = String(Date.now());
    const frequency = period.unit === "weeks" ? "weekly" : "monthly";
    const installments = rows.map((row, i) => ({ ...row, id: "agreement-" + id + "-" + i }));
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
        payments.map(entry => ({ ...entry, installmentId: prior.id })));
    }
    const revised=editedSchedule(existing,installments);
    if(!revised)return;
    const active=revised.filter(row=>!row.id.startsWith("previous-") && row.amount>0);
    onApply({...next,installments:revised,installmentCount:active.length,firstDueDate:active[0].dueDate},
      pinPayments(agreement,payments));
  };
  const actions = <div className="flex items-center gap-2 whitespace-nowrap text-xs font-bold sm:text-sm">
            <button type="button" disabled={!!error} onClick={apply}
              className="min-h-10 rounded-lg bg-emerald-600 px-3 text-white disabled:opacity-50">حفظ التغييرات</button>
            <button type="button" onClick={onClose}
              className="min-h-10 rounded-lg border border-rose-200 bg-white px-3 text-rose-700">إلغاء</button>
          </div>;
  return <section id="installment-plan" dir="rtl" className="min-w-0 space-y-4 text-sm">
    <section aria-labelledby="installment-details-title" className="space-y-4 rounded-2xl border border-blue-200 bg-white p-3 text-slate-900 sm:p-5">
      <h4 id="installment-details-title" className="flex items-center gap-2 text-base font-extrabold text-indigo-950 sm:text-lg">
        <FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-blue-600"/>معلومات اتفاقية التقسيط
      </h4>
      <div className="grid grid-cols-2 gap-x-2 gap-y-4 text-xs font-bold sm:gap-x-4 sm:text-sm [&>label]:min-w-0 [&_input]:h-11 [&_select]:h-11 [&_input]:text-right [&_input]:tabular-nums [&_input]:focus:border-blue-500 [&_select]:focus:border-blue-500">
        <label>مبلغ الاتفاقية<input className={field+" !bg-blue-50 text-indigo-950"} readOnly value={money(financed / 100)} /></label>
        <label>الدفعة المقدمة<input className={field+" read-only:!bg-slate-50"} type="number" readOnly={paid>0} min="0" step="0.01" value={down} onChange={e=>{setAmountError("");setDown(e.target.value)}} /></label>
        <label>مبلغ القسط<input aria-label="مبلغ القسط في الاتفاقية" className={field+" !bg-blue-50"} type="number" min="0.01" step="0.01"
          placeholder={rows.length?"متفاوت":"مبلغ القسط"} value={amountInput ?? commonAmount}
          onFocus={e=>{setAmountInput(commonAmount);e.currentTarget.select()}} onChange={e=>setAmountInput(e.target.value)}
          onBlur={commitAmount} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur()}}} /></label>
        <label>عدد الأقساط<input className={field} type="number" min={agreement ? 1 : 2} max="60" value={count}
          onChange={e=>distributeCount(e.target.value)} /></label>
        <label>معدل السداد<select className={field} value={rateValue} onChange={e=>{
          const [every,unit]=e.target.value.split("-");
          if(unit)resetDates(rows[0]?.dueDate || firstDue,{every,unit});
        }}>
          {rateValue==="mixed" && <option value="mixed" disabled>مختلط</option>}
          {rateValue==="same-day" && <option value="same-day" disabled>في اليوم نفسه</option>}
          {!["mixed","same-day","1-days","1-weeks","2-weeks","1-months","3-months","6-months","1-years"].includes(rateValue) &&
            <option value={rateValue}>{cadenceLabel(rows.map(row=>row.dueDate),start)}</option>}
          <option value="1-days">يومياً</option><option value="1-weeks">أسبوعياً</option>
          <option value="2-weeks">كل أسبوعين</option><option value="1-months">شهرياً</option>
          <option value="3-months">كل 3 أشهر</option><option value="6-months">كل 6 أشهر</option>
          <option value="1-years">سنوياً</option>
        </select></label>
        <label>تاريخ بدء الأقساط<input className={field} type="date" value={rows[0]?.dueDate || firstDue}
          onChange={e=>resetDates(e.target.value)} /></label>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-x-reverse border-t border-slate-200 pt-4 text-center text-xs font-bold sm:text-sm">
        <div className="min-w-0"><dt>المتبقي للتقسيط</dt><dd className="mt-1 break-words tabular-nums text-indigo-950"><bdi>{money((balance-partial)/100)}</bdi></dd></div>
        <div className="min-w-0"><dt>مجموع المتبقي على الأقساط</dt><dd className="mt-1 break-words tabular-nums text-indigo-950"><bdi>{money((balance-difference-partial)/100)}</bdi></dd></div>
      </dl>
      <div role="status" className={`flex items-center justify-center gap-2 rounded-lg border px-2 py-2 font-bold ${difference||error ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
        {!difference&&!error&&<Check size={18} aria-hidden="true"/>}
        {difference > 0 ? <>النقص في التوزيع: <bdi>{money(difference / 100)}</bdi></> :
          difference < 0 ? <>الزيادة في التوزيع: <bdi>{money(-difference / 100)}</bdi></> : error ? "راجع بيانات الأقساط" : "التوزيع مكتمل"}
      </div>
    </section>
    {focusId&&<p className="rounded-xl bg-blue-50 p-3 text-sm">عدّل مبلغ القسط المحدد، ثم عدّل الفرق يدوياً في قسط آخر ليطابق المجموع مبلغ الاتفاقية.</p>}
    <div className="space-y-2">
      {rows.map((row, i) => {
        const base = i ? rows[i - 1].dueDate : start;
        const item = draft[i] ?? {};
        return <div key={i} className="space-y-2 rounded-xl bg-slate-50 p-3">
          <div className="flex justify-between font-bold">
            <span>القسط {retained + i + 1}</span>
            {!!open[i]?.allocated && <span className="text-xs text-emerald-700">المسدّد {money(open[i].allocated/100)} · المتبقي {money((cents(row.amount)-open[i].allocated)/100)}</span>}
            {i>lastPartial && rows.length > (agreement ? 1 : 2) && <button type="button" aria-label={`حذف القسط ${retained+i+1}`} className="text-rose-700" onClick={() => remove(i)}>حذف</button>}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-[1fr_1.1fr_1.4fr] sm:text-base [&>label]:min-w-0 [&>label>input]:h-11 [&>label>input]:px-1">
            <label>مبلغ القسط<input ref={focusId&&open[i]?.id===focusId?focusInput:undefined} className={field} type="number" min="0" step="0.01"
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
        </div>;
      })}
    </div>
    <div className="flex flex-wrap justify-between gap-2 text-sm">
      {rows.length > 0 && rows.length < 60 &&
        <button type="button" className="font-bold text-indigo-700" onClick={()=>{
          setDraft(current => current.slice(0,rows.length));
          setCount(String(rows.length+1));
        }}>+ إضافة قسط</button>}
      {rows.some(row=>!row.automatic) &&
        <button type="button" className="font-bold text-indigo-700" onClick={()=>{setAmountError("");setDraft(current=>current.map(row=>row && {...row,amount:undefined}))}}>توزيع المبلغ بالتساوي</button>}
    </div>
    {error && <p className="text-rose-700">{error}</p>}
    {actionHost ? createPortal(actions,actionHost) : actions}
  </section>;
}
