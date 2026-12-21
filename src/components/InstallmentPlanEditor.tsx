import { useState } from "react";
import type { AccountingInvoiceInstallmentAgreement as Agreement, AccountingInvoicePaymentEntry as Payment, InstallmentPlanStep as Step } from "../types";
import { allocateInstallmentPayments, changeInstallmentBalance, visibleInstallments } from "./AccountingInstallmentSchedule";

type Mode = "simple" | "flexible";

const step = (count = 1): Step => ({ count: String(count), amount: "", every: "1", unit: "months", date: "" });
const format = (amount: number) => amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
const cents = (value: number) => Math.round(value * 100);
const iso = (date: Date) => date.toISOString().slice(0, 10);

function advance(start: string, every: number, unit: string) {
  const date = new Date(start + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return "";
  if (unit === "months" || unit === "years") {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + every * (unit === "years" ? 12 : 1));
    const last = new Date(date);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, last.getUTCDate()));
  } else date.setUTCDate(date.getUTCDate() + every * (unit === "weeks" ? 7 : 1));
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() <= 9999 ? iso(date) : "";
}

const units = [
  ["days","يوم","أيام"],["weeks","أسبوع","أسابيع"],
  ["months","شهر","أشهر"],["years","سنة","سنوات"]
] as const;

export function periodBetween(base:string, end:string, preferred:string) {
  const start=new Date(base+"T00:00:00Z"), finish=new Date(end+"T00:00:00Z");
  const days=(finish.getTime()-start.getTime())/86400000;
  if(!Number.isFinite(days))return {every:"",unit:"days"};
  const months=(finish.getUTCFullYear()-start.getUTCFullYear())*12+finish.getUTCMonth()-start.getUTCMonth();
  const values:Record<string,number>={years:months/12,months,weeks:days/7,days};
  for(const unit of [preferred,"years","months","weeks"]){
    const n=values[unit];
    if(Number.isInteger(n)&&n>0&&advance(base,n,unit)===end)return {every:String(n),unit};
  }
  return {every:String(days),unit:"days"};
}

function PeriodField({every,unit,change}:{every:string;unit:string;change:(every:string,unit:string)=>void}){
  const n=Number(every);
  const name=units.find(u=>u[0]===unit)??units[2];
  return <div role="group" aria-label="فترة الاستحقاق" className="min-w-0">
    <span>فترة الاستحقاق</span>
    <div dir="rtl" className="mt-1 flex h-11 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600">
      <input aria-label="عدد وحدات فترة الاستحقاق" type="text" inputMode="numeric" dir="ltr"
        className="min-w-0 border-0 bg-transparent p-0 text-right outline-none focus:ring-0" style={{width:Math.max(1,every.length)+0.5+"ch"}}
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

const field = "mt-1 w-full min-w-0 rounded-lg border border-slate-200 bg-white p-2 text-slate-900";
const modes = { simple: "أقساط موحّدة", flexible: "أقساط مخصّصة" };

export function InstallmentPlanEditor({ agreement, payments, invoiceTotal, discountAmount, onApply, onClose }: {
  agreement?: Agreement; payments: Payment[]; invoiceTotal: number; discountAmount: number;
  onApply: (agreement: Agreement, payments: Payment[]) => void; onClose: () => void;
}) {
  const today = new Date().toLocaleDateString("sv-SE");
  const existing = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, payments)) : [];
  const open = existing.filter(row => row.remaining > 0);
  const retained = existing.filter(row => row.allocated > 0 || row.balanceAction === "carry" || row.balanceAction === "distribute").length;
  // Open legacy stages from the actual outstanding rows, preserving amounts and dates.
  const saved = agreement?.planSettings?.mode === "stages" ? undefined : agreement?.planSettings;
  const savedRows = saved && buildInstallmentPlan(saved.steps, saved.mode, saved.start,
    open.reduce((sum, row) => sum + cents(row.remaining), 0));
  const matching = savedRows?.length === open.length && savedRows?.every((row, i) =>
    row.amount === open[i].remaining && row.dueDate === open[i].dueDate) ? saved : undefined;
  const [down, setDown] = useState(String(agreement?.downPayment ?? 0));
  const initialUnit=agreement?.frequency==="weekly"?"weeks":"months";
  const firstStep=matching?.mode==="simple"?matching.steps[0]:undefined;
  const firstDate=firstStep?.date||open[0]?.dueDate;
  const origin=firstDate?advance(firstDate,-Number(firstStep?.every||1),firstStep?.unit||initialUnit):today;
  const [start,setStart]=useState(firstStep?.date?origin:matching?.start??origin);
  const [mode, setMode] = useState<Mode>(matching?.mode ?? (open.length ? "flexible" : "simple"));
  const [plans, setPlans] = useState<Record<Mode, Step[]>>({
    simple: [{ ...step(open.length || 3), date: open[0]?.dueDate ?? "", unit: agreement?.frequency === "weekly" ? "weeks" : "months" }],
    flexible: open.length ? open.map(row => ({ ...step(), amount: String(row.remaining), date: row.dueDate })) : [step(), step()],
    ...(matching ? { [matching.mode]: matching.steps } : {}),
  });
  const steps = plans[mode];
  const replace = (next: Step[]) => setPlans({ ...plans, [mode]: next });
  const update = (index: number, patch: Partial<Step>) => replace(steps.map((item, i) => i === index ? { ...item, ...patch } : item));
  const paid = payments.reduce((sum, entry) => sum + cents(entry.amount), 0);
  const net = cents(invoiceTotal - discountAmount);
  const financed = net - cents(Number(down));
  const balance = financed - paid;
  const rows = buildInstallmentPlan(steps, mode, start, balance);
  const difference = balance - rows.reduce((sum, row) => sum + cents(row.amount), 0);
  const invalidDate = !start || rows.some((row, i) => !row.dueDate || (i===0 && row.dueDate<start) || (i > 0 && row.dueDate < rows[i - 1].dueDate));
  const invalidAmount = rows.some(row => row.amount <= 0 || cents(row.amount) / 100 !== row.amount);
  const error = balance <= 0 || Number(down) < 0 || cents(Number(down)) / 100 !== Number(down) ? "تحقق من الرصيد والدفعة المقدمة"
    : !rows.length || (!agreement && rows.length < 2) ? "تحقق من المدة وعدد الأقساط (حتى 60 قسطاً)"
    : invalidDate ? "أدخل تواريخ الاستحقاق بالترتيب"
    : invalidAmount ? "أدخل مبلغاً موجباً لكل قسط"
    : difference ? "يجب أن يطابق مجموع الأقساط الرصيد المتبقي" : "";
  const apply = () => {
    if (error) return;
    const id = String(Date.now());
    const frequency = steps[0].unit === "weeks" ? "weekly" : "monthly";
    const installments = rows.map((row, i) => ({ ...row, id: "agreement-" + id + "-" + i }));
    const next: Agreement = {
      id: agreement?.id ?? "plan-" + id, createdAt: agreement?.createdAt ?? new Date().toISOString(),
      invoiceTotal, discountAmount, netTotal: net / 100, financedAmount: financed / 100, downPayment: Number(down),
      planSettings: { mode, start, steps:steps.map((s,i)=>s.date&&mode==="flexible"?{...s,...periodBetween(i?rows[i-1].dueDate:start,s.date,s.unit)}:s) },
      installments, installmentCount: rows.length, firstDueDate: rows[0].dueDate, frequency,
    };
    if (!paid) return onApply(next, payments);
    if (!agreement) {
      const prior = { id: "previous-" + id, dueDate: today, amount: paid / 100 };
      return onApply({ ...next, installments: [prior, ...installments] },
        payments.map(entry => ({ ...entry, installmentId: prior.id })));
    }
    const result = changeInstallmentBalance(agreement, payments, {
      action: "reschedule", id: "rescheduled-" + id, count: rows.length, firstDate: rows[0].dueDate, frequency, plan: rows,
    });
    if (result) onApply({ ...next, installments: result.agreement.installments }, result.payments);
  };
  return <section id="installment-plan" className="space-y-3 rounded-xl border bg-white p-3 text-sm">
    <div className="flex flex-wrap justify-between gap-2 font-bold text-indigo-950">
      <span>المسدّد مع المقدمة {format((paid + cents(Number(down))) / 100)} د.ع</span>
      <span>المتبقي للتقسيط {format(balance / 100)} د.ع</span>
    </div>
    {!paid && <label className="block">الدفعة المقدمة (د.ع)<input className={field} type="number" min="0" value={down} onChange={e => setDown(e.target.value)} /></label>}
    <div className="flex rounded-xl bg-slate-100 p-1">
      {(Object.keys(modes) as Mode[]).map(key => <button key={key} type="button" aria-pressed={key === mode}
        className={`flex-1 rounded-lg py-2 font-bold ${mode === key ? "bg-indigo-700 text-white" : "text-slate-700"}`}
        onClick={() => setMode(key)}>{modes[key]}</button>)}
    </div>
    <label className="block">تاريخ بداية الحساب<input className={field} type="date" value={start} onChange={e => {setStart(e.target.value);if(mode==="simple")update(0,{date:""})}} /></label>
    {steps.map((item, i) => {
      const offset = mode === "flexible" ? i : steps.slice(0, i).reduce((sum, part) => sum + Number(part.count), 0);
      const base=i?rows[i-1]?.dueDate:start;
      const period=item.date&&base&&mode==="flexible"?periodBetween(base,item.date,item.unit):item;
      return <div key={i} className="space-y-2 rounded-xl bg-slate-50 p-3">
        {mode !== "simple" && <div className="flex justify-between font-bold">
          <span>القسط {retained + i + 1}</span>
          {steps.length > 1 && <button type="button" className="text-rose-700" onClick={() => replace(steps.filter((_, j) => i !== j))}>حذف</button>}
        </div>}
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-[1fr_1.1fr_1.4fr] sm:text-base [&>label]:min-w-0 [&>label>input]:h-11 [&>label>input]:px-1">
          {mode !== "flexible" && <label>عدد الأقساط<input className={field} type="number" min="1" max="60" value={item.count} onChange={e => update(i, { count: e.target.value })} /></label>}
          {mode !== "simple" && <label>مبلغ القسط<input className={field} type="number" min="0" value={item.amount} onChange={e => update(i, { amount: e.target.value })} /></label>}
          <PeriodField every={period.every} unit={period.unit} change={(every,unit)=>update(i,{every,unit,date:""})}/>
          <label className="col-span-2 sm:col-span-1">{mode === "flexible" ? "تاريخ الاستحقاق" : "تاريخ أول استحقاق"}
            <input className={field} type="date" min={mode==="simple"?advance(base,1,"days"):base} value={item.date || rows[offset]?.dueDate || ""} onChange={e=>{
              const date=e.target.value;
              if(!date||!base||date<base)return;
              const gap=periodBetween(base,date,period.unit);
              if(mode==="simple"&&gap.every==="0")return;
              update(i,{...gap,date:""});
            }}/>
          </label>
        </div>
      </div>;
    })}
    {mode !== "simple" && steps.length < 60 && <button type="button" className="font-bold text-indigo-700" onClick={() => replace([...steps, step()])}>
      + إضافة قسط
    </button>}
    <p className="font-bold">معاينة الأقساط · {rows.length}</p>
    <ol className="max-h-52 divide-y overflow-auto">{rows.map((row, i) => <li key={i} className="flex justify-between gap-1 py-2">
      <span>{retained + i + 1}</span><bdi>{row.dueDate}</bdi><strong>{format(row.amount)} د.ع</strong>
    </li>)}</ol>
    <p aria-live="polite">{difference < 0 ? "زيادة" : "باقي للتوزيع"} {format(Math.abs(difference) / 100)} د.ع</p>
    {error && <p className="text-rose-700">{error}</p>}
    <div className="flex gap-3">
      <button type="button" disabled={!!error} className="rounded-xl bg-indigo-700 px-4 py-3 font-bold text-white disabled:opacity-40" onClick={apply}>تطبيق الجدول</button>
      <button type="button" onClick={onClose}>إلغاء</button>
    </div>
  </section>;
}
