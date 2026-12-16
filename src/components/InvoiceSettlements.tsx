import { useState, type ReactNode } from "react";
import type { AccountingInvoiceInstallmentAgreement as Agreement, AccountingInvoicePaymentEntry as Payment } from "../types";
import { allocateInstallmentPayments, visibleInstallments, paymentPortion, pinPayments } from "./AccountingInstallmentSchedule";

const cents = (amount: number) => Math.round(amount * 100);
const money = (n: number) => n.toLocaleString("en-US", {maximumFractionDigits: 2}) + " د.ع";
const receiptNumber = (p: Payment) => p.id.replace(/^invoice-payment-/, "");

export function settlementSummary(total: number, discount: number, payments: Payment[], agreement?: Agreement) {
  const rows = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, payments)) : [];
  const paid = payments.reduce((sum, p) => sum + cents(p.amount), cents(agreement?.downPayment ?? 0));
  const net = cents(total - discount);
  return {
    net: net / 100, paid: paid / 100, balance: (net - paid) / 100, receipts: payments.length,
    count: rows.length,
    full: rows.filter(r => !r.remaining).length,
    partial: rows.filter(r => r.remaining && r.allocated).length,
    unpaid: rows.filter(r => r.remaining && !r.allocated).length,
  };
}

type Props = {
  agreement?: Agreement; payments: Payment[]; total: number; discount: number;
  editing: boolean; disabled: boolean; onEdit: (open: boolean) => void;
  onPay: () => void; onUpdate: (payments: Payment[]) => void;
  children: (history: (id: string) => void) => ReactNode;
};

export function InvoiceSettlements({ agreement, payments, total, discount, editing, disabled, onEdit, onPay, onUpdate, children }: Props) {
  const fixed = !!agreement || editing;
  const [tab, setTab] = useState("schedule");
  const [filter, setFilter] = useState("");
  const [editId, setEditId] = useState("");
  const [value, setValue] = useState("");
  const active = !fixed && tab === "schedule" ? "history" : tab;
  const summary = settlementSummary(total, discount, payments, agreement);
  const rows = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, payments)) : [];
  const history = agreement && active === "history" ? pinPayments(agreement, payments) : payments;
  const selected = rows.findIndex(r => r.id === filter);
  const entries = selected >= 0 ? history.filter(p => paymentPortion(p, filter) > 0) : history;
  const tabs = [...(fixed ? [["schedule","جدول الأقساط"]] : []), ["history","سجل التسديدات"], ["summary","ملخص الفاتورة"]];
  const amounts = [
    ["إجمالي البنود", money(total)], ["الخصم", money(discount)], ["الصافي بعد الخصم", money(summary.net)],
    ...(agreement ? [["الدفعة المقدمة", money(agreement.downPayment)], ["المبلغ المقسط", money(agreement.financedAmount)]] : []),
    ["إجمالي المسدّد للفاتورة", money(summary.paid)],
    [summary.balance < 0 ? "زيادة في التسديد" : "المتبقي على الفاتورة", money(Math.abs(summary.balance))],
    ["عدد التسديدات", summary.receipts],
    ...(agreement ? [["عدد الأقساط", summary.count], ["مسدّدة بالكامل", summary.full],
      ["مسدّدة جزئياً", summary.partial], ["غير مسدّدة", summary.unpaid]] : []),
  ];
  function navigate(next: string, id = "") {
    setTab(next);
    setFilter(id);
    setEditId("");
  }
  const style = (current: boolean) => "rounded-lg px-1 py-2 font-bold " +
    (current ? "bg-indigo-700 text-white shadow-sm" : "text-slate-700 hover:bg-white");
  return <section dir="rtl" className="min-w-0 space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-2 sm:p-4">
    <h4 className="font-extrabold text-indigo-950">طريقة التسديد</h4>
    <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm">
      <button type="button" aria-pressed={!fixed} disabled={!!agreement} className={style(!fixed)}
        onClick={() => { onEdit(false); navigate("history"); }}>تسديد حر</button>
      <button type="button" aria-pressed={fixed} className={style(fixed)}
        onClick={() => { navigate("schedule"); if (!agreement) onEdit(true); }}>تسديد محدد</button>
    </div>
    <p className="text-xs text-slate-600">{agreement ? "طريقة التسديد مرتبطة باتفاقية التقسيط الحالية." :
      editing ? "حدّد مبالغ الأقساط ومواعيدها ثم اضغط «تطبيق الجدول»." : "سجّل أي دفعة على الفاتورة بدون مواعيد محددة."}</p>
    <div className="grid auto-cols-fr grid-flow-col rounded-xl bg-slate-100 p-1 text-xs sm:text-sm">
      {tabs.map(([id,label]) => <button type="button" key={id} aria-pressed={active === id}
        className={style(active === id)} onClick={() => navigate(id)}>{label}</button>)}
    </div>
    {fixed && <div hidden={active !== "schedule"} className="space-y-3">{children(id => navigate("history", id))}</div>}
    {active === "summary" && <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {amounts.map(([label, amount]) => <div key={label} className="rounded-xl bg-white p-3">
        <dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 font-bold text-slate-900">{amount}</dd>
      </div>)}
    </dl>}
    {active === "history" && <div className="space-y-2 text-sm">
      {selected >= 0 ? <div className="flex justify-between gap-2">
        <strong>تسديدات القسط {selected + 1} · {money(rows[selected].allocated / 100)}</strong>
        <button type="button" className="text-indigo-700" onClick={() => navigate("history")}>عرض الكل</button>
      </div> : <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>المتبقي {money(summary.balance)}</strong>
        <button type="button" disabled={disabled || summary.balance <= 0 || editing}
          className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-50" onClick={onPay}>
          {agreement ? "إضافة تسديد عام" : "إضافة تسديد"}</button>
      </div>}
      {agreement && <p className="text-xs text-slate-600">لتصحيح دفعة أو إلغائها اضغط مطوّلاً على القسط في الجدول.</p>}
      {!entries.length && <p className="rounded-xl bg-white p-4 text-slate-500">لا توجد تسديدات مسجّلة.</p>}
      {entries.slice().reverse().map(p => {
        const amount = Number(value);
        const valid = Number.isFinite(amount) && amount > 0 && cents(amount)/100 === amount &&
          cents(amount) <= cents(summary.balance) + cents(p.amount);
        return <article key={p.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap justify-between gap-2 font-bold">
            <span>وصل رقم <bdi className="break-all">{receiptNumber(p)}</bdi></span>
            <strong className="text-emerald-800">{money(p.amount)}</strong>
          </div>
          <p className="text-slate-600"><bdi>{p.date}</bdi> · {p.method || "طريقة غير محددة"}</p>
          {rows.map((row,i) => paymentPortion(p,row.id) > 0 && <span key={row.id} className="me-2 inline-block rounded-lg bg-indigo-50 p-1 text-indigo-900">
            القسط {i+1} · {money(paymentPortion(p,row.id))}</span>)}
          {p.notes && <p className="break-words">{p.notes}</p>}
          {!fixed && (editId === p.id ? <div className="flex flex-wrap items-center gap-3">
            <input aria-label="المبلغ الصحيح" className="w-32 rounded-lg border p-2" type="number" step="0.01"
              value={value} onChange={e => setValue(e.target.value)}/>
            <button type="button" disabled={!valid} className="text-blue-700 disabled:opacity-40"
              onClick={() => { onUpdate(payments.map(x => x.id === p.id ? {...x,amount} : x)); setEditId(""); }}>تطبيق التصحيح</button>
            <button type="button" onClick={() => setEditId("")}>رجوع</button>
            {!valid && <p role="alert">أدخل مبلغاً صحيحاً بحد أقصى {money(summary.balance+p.amount)}</p>}
          </div> : <div className="flex gap-5 font-bold">
            <button type="button" className="text-blue-700" onClick={() => { setEditId(p.id); setValue(String(p.amount)); }}>تعديل المبلغ</button>
            <button type="button" className="text-rose-700" onClick={() => {
              if (window.confirm("إلغاء وصل رقم " + receiptNumber(p) + " بمبلغ " + money(p.amount) + "؟"))
                onUpdate(payments.filter(x => x.id !== p.id));
            }}>إلغاء التسديد</button>
          </div>)}
        </article>;
      })}
    </div>}
    <p className="text-xs text-slate-600">لتثبيت التغييرات اضغط «حفظ التغييرات» أعلى الفاتورة.</p>
  </section>;
}
