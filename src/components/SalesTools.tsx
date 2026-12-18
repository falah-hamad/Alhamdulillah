import React, { useState } from "react";
import type { Invoice, SystemSettings } from "../types";
import { creditLimit, issueCredit, methods, nextCycle, repeatableLines, salesBranches } from "../lib/salesBranches";

interface Props {
  key?: string;
  page: string;
  invoices: Invoice[];
  settings: SystemSettings;
  updateInvoice: (invoice: Invoice) => Promise<void>;
  updateSettings: (settings: SystemSettings) => Promise<void>;
  navigate: (page: string) => void;
  editor: (source: Invoice, date: string, finish: (invoice: Invoice) => void) => React.ReactNode;
}
const field = "mt-1 block w-full min-w-0 rounded-xl border border-slate-200 bg-white p-3 text-base font-normal";
const button = "rounded-xl bg-indigo-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50";
const panel = "space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const name = (i: Invoice) => i.customerName + " · " + i.invoiceNumber;
export default function SalesTools({ page, invoices, settings, updateInvoice, updateSettings, navigate, editor }: Props) {
  const credit = page === "credit-notes";
  const defaults = page === "sales-settings";
  const [id, select] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState(settings.salesDefaults?.method || methods[0]);
  const [note, setNote] = useState(settings.salesDefaults?.note || "");
  const today = new Date().toLocaleDateString("sv-SE");
  const [first, setFirst] = useState(today);
  const [frequency, setFrequency] = useState<"weekly" | "monthly">("monthly");
  const [review, setReview] = useState<{id: string; date: string} | null>(null);
  const [message, tell] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, search] = useState("");
  const money = (n: number) => n.toLocaleString("en-US", {maximumFractionDigits: 2}) + " " + settings.currency;
  const options = defaults ? [] : invoices.filter(i => credit ? creditLimit(i) > 0 :
    !i.repeatPlan && !i.repeatSource && repeatableLines(i).length > 0);
  const invoice = options.find(i => i.id === id);
  const source = invoices.find(i => i.id === review?.id);
  const plans = invoices.filter(i => i.repeatPlan);
  const notes = credit ? invoices.flatMap(i => (i.items || []).filter(row => row.creditNoteAt).map(row => ({i,row})))
    .sort((a,b) => String(b.row.creditNoteAt).localeCompare(String(a.row.creditNoteAt))) : [];
  async function save(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      tell(success); select(""); search(""); setAmount(""); setReason("");
    } catch (err) {
      tell(err instanceof Error ? err.message : "تعذّر الحفظ. حاول مرة أخرى.");
    } finally { setBusy(false); }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (defaults) return void save(() => updateSettings({...settings, salesDefaults: {method, note: note.trim()}}), "حُفظت إعدادات المبيعات.");
    if (!invoice) return;
    if (credit) return void save(() => updateInvoice(issueCredit(invoice, Number(amount), reason, new Date().toISOString())), "صدر الإشعار وتغيّر رصيد الفاتورة.");
    void save(() => updateInvoice({...invoice, repeatPlan: {first, frequency, active: true}}), "حُفظ الجدول. راجع الفاتورة في موعدها لإصدارها.");
  }
  if (source && review) return <div dir="rtl" className="space-y-4">
    <div className={panel}>
      <button className="font-bold text-indigo-700" onClick={() => setReview(null)}>العودة إلى الجدول</button>
      <h2 className="font-bold">{name(source)} · دورة {review.date}</h2>
      <p>راجع بنود البضاعة وأسعارها. لا تُنسخ الخصومات أو التسديدات السابقة.</p>
    </div>
    {editor(source, review.date, issued => { setReview(null); tell("صدرت الفاتورة " + issued.invoiceNumber); })}
  </div>;
  return <div dir="rtl" className="mx-auto max-w-3xl space-y-4 text-right text-slate-800">
    <form onSubmit={submit} className={panel}>
      <h2 className="text-lg font-extrabold">{salesBranches[page as keyof typeof salesBranches]}</h2>
      {defaults ? <>
        <p className="text-sm text-slate-600">تُطبّق على الفواتير الجديدة ونقطة البيع السريعة. يمكنك تغييرها أثناء البيع.</p>
        <label className="block font-bold">طريقة القبض الافتراضية<select className={field} value={method} onChange={e => setMethod(e.target.value)}>
          {methods.map(m => <option key={m}>{m}</option>)}</select></label>
        <label className="block font-bold">ملاحظات الفاتورة الافتراضية<textarea className={field} value={note} onChange={e => setNote(e.target.value)}/></label>
      </> : <>
        <p className="text-sm leading-7 text-slate-600">{credit ?
          "لتخفيض رصيد فاتورة غير مسددة دون إرجاع بضاعة أو تسجيل دفعة. تُستثنى الفواتير المقسطة والمرتبطة بقوائم أخرى." :
          "اختر فاتورة بضاعة لتكرار بنودها. عند حلول الموعد راجع الفاتورة وأصدرها لتسجيل البيع وتحديث المخزون."}</p>
        {options.length ? <>
          <input type="search" className={field} aria-label="بحث بالفاتورة أو العميل" placeholder="اسم العميل أو رقم الفاتورة" value={query} onChange={e => {search(e.target.value); select("");}}/>
          <label className="block font-bold">الفاتورة الأصلية<select required className={field} value={id} onChange={e => {select(e.target.value); setAmount(""); tell("");}}>
            <option value="">اختر فاتورة</option>
            {options.filter(i => name(i).toLowerCase().includes(query.toLowerCase().trim())).map(i => <option key={i.id} value={i.id}>{name(i)}</option>)}
          </select></label>
          {credit ? <>
            {invoice && <p className="rounded-xl bg-blue-50 p-3 text-blue-900">المتبقي {money(creditLimit(invoice))} · بعد الإشعار {money(Math.max(0, creditLimit(invoice) - Number(amount)))}</p>}
            <label className="block font-bold">مبلغ الإشعار<input className={field} required type="number" inputMode="decimal" min="0.01" max={invoice && creditLimit(invoice)} step="0.01" value={amount} onChange={e => setAmount(e.target.value)}/></label>
            <label className="block font-bold">السبب<input className={field} required value={reason} onChange={e => setReason(e.target.value)}/></label>
          </> : <div className="grid gap-3 sm:grid-cols-2">
            <label>أول موعد للإصدار<input className={field} type="date" min={today} required value={first} onChange={e => setFirst(e.target.value)}/></label>
            <label>التكرار<select className={field} value={frequency} onChange={e => setFrequency(e.target.value === "weekly" ? "weekly" : "monthly")}>
              <option value="weekly">أسبوعي</option><option value="monthly">شهري</option></select></label>
          </div>}
        </> : <div className="rounded-xl bg-slate-50 p-3">لا توجد فواتير مؤهلة حالياً. <button type="button" className="font-bold text-indigo-700" onClick={() => navigate("create-invoice")}>إنشاء فاتورة</button></div>}
      </>}
      {(defaults || options.length > 0) && <button className={button} disabled={busy || (!defaults && !invoice)}>{defaults ? "حفظ الإعدادات" : credit ? "إصدار إشعار دائن" : "حفظ الجدول"}</button>}
    </form>
    {message && <p role="status" className="rounded-xl bg-blue-50 p-3 text-blue-900">{message}</p>}
    {!defaults && <section className={panel}>
      <h3 className="font-bold">{credit ? "سجل الإشعارات الدائنة" : "جداول التكرار"}</h3>
      {credit ? notes.map(({i,row}) => <article className="border-t pt-3" key={row.id}>
        <b>{name(i)} · {money(-row.total)}</b><p>{row.details}</p><small>{new Date(row.creditNoteAt).toLocaleDateString("sv-SE")} · {row.id.slice(0,11)}</small>
      </article>) : plans.map(i => {
        const plan = i.repeatPlan!;
        const date = nextCycle(i, invoices);
        return <article key={i.id} className="space-y-2 border-t pt-3">
          <b>{name(i)}</b><p>{plan.frequency === "weekly" ? "أسبوعي" : "شهري"} · {date ? "الموعد " + date : "متوقف"}</p>
          <div className="flex flex-wrap gap-2">
            {date && date <= today && <button className={button} disabled={busy} onClick={() => setReview({id:i.id,date})}>مراجعة وإصدار</button>}
            <button disabled={busy} className="rounded-xl border px-4 py-2" onClick={() => save(() => updateInvoice({...i, repeatPlan:{...plan, active:!plan.active}}), "تحدّث الجدول.")}>{plan.active ? "إيقاف التكرار" : "استئناف التكرار"}</button>
          </div>
        </article>;
      })}
      {!(credit ? notes : plans).length && <p className="text-sm text-slate-500">لا توجد سجلات بعد.</p>}
    </section>}
  </div>;
}
