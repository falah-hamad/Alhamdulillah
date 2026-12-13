import { useState } from "react";
import type { AccountingInvoiceInstallmentAgreement as Agreement, AccountingInvoicePaymentEntry as Payment, InstallmentPlanStep as Step } from "../types";
import { allocateInstallmentPayments, changeInstallmentBalance, visibleInstallments } from "./AccountingInstallmentSchedule";

type Mode = "simple" | "flexible" | "stages";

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

export function buildInstallmentPlan(steps: Step[], mode: Mode, start: string, balance: number) {
  const rows: { amount: number; dueDate: string }[] = [];
  let previous = start;
  for (const item of steps) {
    const count = mode === "flexible" ? 1 : Number(item.count);
    const every = Number(item.every);
    if (!Number.isInteger(count) || count < 1 || rows.length + count > 60 ||
        !Number.isInteger(every) || every < 1 || every > 3650) return [];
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
const modes = { simple: "بسيط", flexible: "مرن", stages: "متعدد المراحل" };

export function InstallmentPlanEditor({ agreement, payments, invoiceTotal, discountAmount, onApply, onClose }: {
  agreement?: Agreement; payments: Payment[]; invoiceTotal: number; discountAmount: number;
  onApply: (agreement: Agreement, payments: Payment[]) => void; onClose: () => void;
}) {
  const today = new Date().toLocaleDateString("sv-SE");
  const existing = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, payments)) : [];
  const open = existing.filter(row => row.remaining > 0);
  const retained = existing.filter(row => row.allocated > 0 || row.balanceAction === "carry" || row.balanceAction === "distribute").length;
  const saved = agreement?.planSettings;
  const savedRows = saved && buildInstallmentPlan(saved.steps, saved.mode, saved.start,
    open.reduce((sum, row) => sum + cents(row.remaining), 0));
  const matching = savedRows?.length === open.length && savedRows?.every((row, i) =>
    row.amount === open[i].remaining && row.dueDate === open[i].dueDate) ? saved : undefined;
  const [down, setDown] = useState(String(agreement?.downPayment ?? 0));
  const [start, setStart] = useState(matching?.start ?? today);
  const [mode, setMode] = useState<Mode>(matching?.mode ?? (open.length ? "flexible" : "simple"));
  const [plans, setPlans] = useState<Record<Mode, Step[]>>({
    simple: [{ ...step(open.length || 3), date: open[0]?.dueDate ?? today, unit: agreement?.frequency === "weekly" ? "weeks" : "months" }],
    flexible: open.length ? open.map(row => ({ ...step(), amount: String(row.remaining), date: row.dueDate })) : [{ ...step(), date: today }, { ...step(), date: advance(today, 1, "months") }],
    stages: [step(2), step(2)],
    ...(matching && matching.mode !== "flexible" ? { [matching.mode]: matching.steps } : {}),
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
  const invalidDate = (mode === "flexible" && steps.some(item => !item.date)) || rows.some((row, i) => !row.dueDate || (i > 0 && row.dueDate < rows[i - 1].dueDate));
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
      planSettings: { mode, start, steps },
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
    {mode === "stages" && <label className="block">بداية حساب المدة الأولى<input className={field} type="date" value={start} onChange={e => setStart(e.target.value)} /></label>}
    {steps.map((item, i) => {
      const offset = mode === "flexible" ? i : steps.slice(0, i).reduce((sum, part) => sum + Number(part.count), 0);
      return <div key={i} className="space-y-2 rounded-xl bg-slate-50 p-3">
        {mode !== "simple" && <div className="flex justify-between font-bold">
          <span>{mode === "flexible" ? "القسط" : "المرحلة"} {mode === "flexible" ? retained + i + 1 : i + 1}</span>
          {steps.length > 1 && <button type="button" className="text-rose-700" onClick={() => replace(steps.filter((_, j) => i !== j))}>حذف</button>}
        </div>}
        <div className={mode === "flexible" ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 gap-2 sm:grid-cols-4"}>
          {mode !== "flexible" && <label>عدد الأقساط<input className={field} type="number" min="1" max="60" value={item.count} onChange={e => update(i, { count: e.target.value })} /></label>}
          {mode !== "simple" && <label className="min-w-0">مبلغ القسط<input className={field} type="number" min="0" value={item.amount} onChange={e => update(i, { amount: e.target.value })} /></label>}
          {mode === "flexible" ? (
            <label className="min-w-0">تاريخ الاستحقاق
              <input className={field} type="date" value={item.date} onChange={e => update(i, { date: e.target.value })} />
            </label>
          ) : <>
          <label>كل<input className={field} type="number" min="1" value={item.every}
            onChange={e => update(i, { every: e.target.value, ...(mode !== "simple" && { date: "" }) })} /></label>
          <label>المدة<select className={field} value={item.unit} onChange={e => update(i, { unit: e.target.value, ...(mode !== "simple" && { date: "" }) })}>
            <option value="days">يوم</option><option value="weeks">أسبوع</option><option value="months">شهر</option><option value="years">سنة</option>
          </select></label>
          <label className="col-span-2">أول استحقاق {item.date ? "(محدد)" : "(تلقائي)"}
            <input className={field} type="date" value={item.date || rows[offset]?.dueDate || ""} onChange={e => update(i, { date: e.target.value })} />
          </label>
          </>}
        </div>
      </div>;
    })}
    {mode !== "simple" && steps.length < 60 && <button type="button" className="font-bold text-indigo-700" onClick={() => replace([...steps, mode === "flexible" ? { ...step(), date: advance(steps[steps.length - 1]?.date || today, 1, "months") } : step()])}>
      {mode === "flexible" ? "+ إضافة قسط" : "+ إضافة مرحلة"}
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
