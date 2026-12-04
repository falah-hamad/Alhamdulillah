import { useMemo, useState, type FormEvent } from "react";
import { useGeneralLedger } from "../hooks/useGeneralLedger";
import { calendarDate } from "../lib/calendarDate";
import { expenseJournalLines } from "../lib/sidebarOperations";
import { formatThousands } from "../utils/numberFormatting";

export default function ExpenseRegisterView({ currency, onJournals }: { currency: string; onJournals: () => void }) {
  const { accounts, entries, loading, error, postEntry } = useGeneralLedger();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [formVersion, setFormVersion] = useState(0);
  const [limit, setLimit] = useState(40);
  const expenseAccounts = accounts.filter(a => a.isActive && a.type === "expense");
  const paymentAccounts = accounts.filter(a => a.isActive && a.type === "asset" && ["1000","1010"].includes(a.id));
  const rows = useMemo(() => {
    const byId = new Map(accounts.filter(a => a.type === "expense").map(a => [a.id, a.name]));
    return entries.flatMap(entry => entry.lines.flatMap((line,index) => {
      const name = byId.get(line.accountId);
      return name ? [{ key: `${entry.id}:${index}`, name, entry, amount: line.debit - line.credit }] : [];
    }));
  }, [accounts, entries]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || loading || error) return;
    const data = new FormData(event.currentTarget);
    const date = calendarDate(String(data.get("date") || ""));
    try {
      if (!date) throw new Error("اختر تاريخاً صالحاً.");
      const amount = Number(data.get("amount"));
      const description = String(data.get("description") || "").trim();
      const lines = expenseJournalLines(accounts, String(data.get("expense")), String(data.get("payment")), amount, description);
      if (!window.confirm(`ترحيل مصروف بقيمة ${formatThousands(amount)} ${currency} إلى القيود اليومية؟`)) return;
      setBusy(true); setMessage("");
      await postEntry({ date, reference: String(data.get("reference") || "").trim(), description, lines });
      setFormVersion(v => v+1); setMessage("انحفظ المصروف كقيد متوازن في القيود اليومية.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "تعذر ترحيل المصروف."); }
    finally { setBusy(false); }
  };
  const input = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";
  const action = "min-h-11 rounded-lg border border-blue-200 px-3 text-sm font-bold text-blue-800 disabled:opacity-50";
  return <section className="space-y-4" dir="rtl">
    <header className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-extrabold">المصروفات</h2>
      <p className="text-sm text-slate-600">سجّل مبلغاً دفعته فعلاً. التطبيق يرحّل قيد المصروف من الصندوق أو الحساب البنكي المختار؛ ما يحوّل فلوس.</p>
      <button type="button" className={action} onClick={onJournals}>فتح القيود اليومية</button>
    </header>
    {error && <p role="alert" className="rounded-xl bg-white p-3 text-sm text-rose-800">تعذر تحميل الحسابات: {error}</p>}
    {loading ? <p role="status" className="rounded-xl bg-white p-3 text-sm">جارٍ تحميل الحسابات…</p> : <form key={formVersion} onSubmit={submit} className="grid gap-3 rounded-xl bg-white p-4 shadow-sm sm:grid-cols-2">
      <label className="text-sm font-bold">حساب المصروف<select className={input} name="expense" required><option value="">اختر الحساب</option>{expenseAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label className="text-sm font-bold">الدفع من<select className={input} name="payment" required><option value="">اختر المصدر</option>{paymentAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label className="text-sm font-bold">المبلغ<input className={input} required name="amount" type="number" min="0.01" max="1000000000000" step="0.01" /></label>
      <label className="text-sm font-bold">تاريخ الدفع<input className={input} name="date" type="date" defaultValue={new Date().toLocaleDateString("en-CA")} required /></label>
      <label className="text-sm font-bold">البيان<input className={input} name="description" maxLength={180} required /></label>
      <label className="text-sm font-bold">رقم المرجع (اختياري)<input className={input} name="reference" maxLength={100} /></label>
      <button className={action} disabled={busy || Boolean(error) || !expenseAccounts.length || !paymentAccounts.length}>{busy ? "جارٍ الحفظ…" : "ترحيل المصروف"}</button>
      {message && <p role="status" className="my-auto text-sm">{message}</p>}
    </form>}
    {!loading && <div className="rounded-xl bg-white p-4 shadow-sm">
      <h3 className="font-extrabold">المصروفات المرحّلة</h3>
      <p className="mt-1 text-sm">صافي القيود: <bdi className="font-extrabold">{formatThousands(rows.reduce((sum, row) => sum + row.amount,0))} {currency}</bdi></p>
      {rows.length ? <ul className="divide-y">{rows.slice(0,limit).map(row => <li key={row.key} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
        <div><p className="font-bold">{row.name} · {row.entry.description || "بلا بيان"}</p><p className="text-xs text-slate-600">قيد {row.entry.number} · {row.entry.date}{row.entry.reference ? ` · ${row.entry.reference}` : ""}</p></div>
        <bdi>{formatThousands(row.amount)} {currency}</bdi>
      </li>)}</ul> : <p className="mt-3 text-sm text-slate-600">ماكو قيود مصروفات مرحّلة حالياً.</p>}
      {rows.length > limit && <button type="button" className={action} onClick={() => setLimit(v => v + 40)}>عرض المزيد</button>}
    </div>}
  </section>;
}
