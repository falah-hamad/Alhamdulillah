import React, { useMemo, useState } from "react";
import { FilePlus2, Plus, RotateCcw, Scale } from "lucide-react";
import { ACCOUNT_TYPE_LABELS, AccountType, ChartAccount, getFinancialSummary, JournalEntry, JournalLine, validateJournalEntry } from "../lib/generalLedger";
import { useGeneralLedger } from "../hooks/useGeneralLedger";

import { FINANCE_PAGES, type FinanceTab } from "../lib/workspaceNavigation";

const tabs = Object.values(FINANCE_PAGES);
const money = (value: number, currency: string) => `${Math.round(value).toLocaleString("en-US")} ${currency}`;
const today = () => new Date().toISOString().slice(0, 10);

export default function GeneralLedgerView({ currency = "د.ع", page, onNavigate, initialEntryForm = false }: { key?: string; currency?: string; page?: FinanceTab; initialEntryForm?: boolean; onNavigate?: (tab: FinanceTab) => void }) {
  const { accounts, entries, loading, error, saveAccount, postEntry, reverseEntry } = useGeneralLedger();
  const [innerTab, setTab] = useState<FinanceTab>("accounts");
  const tab = page ?? innerTab;
  const [ledgerAccount, setLedgerAccount] = useState("");
  const [ledgerPage, setLedgerPage] = useState(0);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [showEntryForm, setShowEntryForm] = useState(initialEntryForm);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const summary = useMemo(() => getFinancialSummary(accounts, entries, from || undefined, to || undefined), [accounts, entries, from, to]);
  const asOfSummary = useMemo(() => getFinancialSummary(accounts, entries, undefined, to || undefined), [accounts, entries, to]);

  const periodEntries = useMemo(() => entries.filter(entry => (!from || entry.date >= from) && (!to || entry.date <= to)), [entries, from, to]);
  const ledgerRows = useMemo(() => periodEntries.flatMap(entry => entry.lines
    .filter(line => line.accountId === ledgerAccount)
    .map(line => [entry.date, String(entry.number), line.description || entry.description || "—", money(line.debit, currency), money(line.credit, currency)])),
    [periodEntries, ledgerAccount, currency]);
  const currentLedgerPage = Math.min(ledgerPage, Math.max(0, Math.ceil(ledgerRows.length / 50) - 1));

  const accountById = (id: string) => accounts.find((account) => account.id === id);
  const handleAccountSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code") || "").trim();
    const name = String(form.get("name") || "").trim();
    const type = String(form.get("type") || "asset") as AccountType;
    if (!code || !name) return;
    if (accounts.some((account) => account.code === code)) { setMessage("رمز الحساب مستخدم من قبل."); return; }
    setBusy(true); setMessage("");
    try {
      await saveAccount({ id: code, code, name, type, isActive: true, createdAt: new Date().toISOString() });
      setShowAccountForm(false);
      setMessage("تمت إضافة الحساب.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "تعذرت إضافة الحساب."); }
    finally { setBusy(false); }
  };

  const handleEntrySave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const lines: JournalLine[] = Array.from(event.currentTarget.querySelectorAll("[data-journal-line]") as NodeListOf<HTMLFieldSetElement>).map((group) => {
      const accountId = group.querySelector<HTMLSelectElement>("[name=account]")?.value || "";
      const debit = Number(group.querySelector<HTMLInputElement>("[name=debit]")?.value || 0);
      const credit = Number(group.querySelector<HTMLInputElement>("[name=credit]")?.value || 0);
      const description = group.querySelector<HTMLInputElement>("[name=lineDescription]")?.value || "";
      return { accountId, debit, credit, description };
    });
    const validation = validateJournalEntry(lines, accounts);
    if (validation) { setMessage(validation); return; }
    setBusy(true); setMessage("");
    try {
      await postEntry({ date: String(form.get("date") || today()), reference: String(form.get("reference") || ""), description: String(form.get("description") || "").trim(), lines });
      setShowEntryForm(false);
      setMessage("تم ترحيل القيد وحفظه.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "تعذر حفظ القيد."); }
    finally { setBusy(false); }
  };

  const reverse = async (entry: JournalEntry) => {
    if (!window.confirm(`تأكيد إنشاء قيد عكسي للقيد رقم ${entry.number}؟`)) return;
    try { await reverseEntry(entry); setMessage("تم إنشاء القيد العكسي مع الحفاظ على القيد الأصلي."); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "تعذر عكس القيد."); }
  };

  return <div dir="rtl" className="space-y-4">
    <header className="rounded-2xl bg-gradient-to-l from-blue-950 to-blue-800 p-5 text-white shadow-sm">
      <div className="flex items-center gap-3"><div className="rounded-xl bg-white/10 p-2.5"><Scale className="h-6 w-6" /></div><div><h2 className="text-xl font-extrabold">الحسابات والمالية</h2><p className="mt-1 text-sm text-blue-100">دليل الحسابات والقيود والتقارير المحاسبية المبنية على القيود المرحلة.</p></div></div>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Metric label="الإيرادات" value={money(summary.revenue, currency)} />
        <Metric label="المصروفات" value={money(summary.expenses, currency)} />
        <Metric label="صافي الربح" value={money(summary.netIncome, currency)} />
      </div>
    </header>

    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex gap-2 overflow-x-auto pb-1">{tabs.map(([id, label]) => <button key={id} aria-pressed={tab === id} onClick={() => onNavigate ? onNavigate(id) : setTab(id)} className={`shrink-0 rounded-xl px-3 py-2 text-sm font-bold ${tab === id ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{label}</button>)}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-xs font-semibold text-slate-500">من <input aria-label="من تاريخ" type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mr-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-700" /></label>
        <label className="text-xs font-semibold text-slate-500">إلى <input aria-label="إلى تاريخ" type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mr-1 rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-700" /></label>
        {tab === "accounts" && <button onClick={() => { setMessage(""); setShowAccountForm(true); }} className="mr-auto inline-flex items-center gap-2 rounded-xl bg-blue-700 px-3 py-2 text-sm font-bold text-white"><Plus className="h-4 w-4" />حساب جديد</button>}
        {tab === "journals" && <button onClick={() => { setMessage(""); setShowEntryForm(true); }} className="mr-auto inline-flex items-center gap-2 rounded-xl bg-blue-700 px-3 py-2 text-sm font-bold text-white"><FilePlus2 className="h-4 w-4" />قيد جديد</button>}
      </div>
    </div>

    {message && <div role="status" className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800">{message}</div>}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">تعذر مزامنة الحسابات: {error}</div>}
    {loading ? <div className="rounded-2xl bg-white p-8 text-center text-slate-500">جاري تحميل الحسابات والقيود…</div> : <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {tab === "accounts" && <Table headers={["الرمز", "اسم الحساب", "النوع", "الرصيد حتى التاريخ المحدد", "الحالة"]} rows={accounts.map((account) => { const movement = asOfSummary.movements.find((item) => item.accountId === account.id); return [account.code, account.name, ACCOUNT_TYPE_LABELS[account.type], money(movement?.balance || 0, currency), account.isActive ? "فعال" : "متوقف"]; })} />}
      {tab === "journals" && <div className="divide-y divide-slate-100">{periodEntries.length ? periodEntries.map((entry) => <article key={entry.id} className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="font-extrabold text-slate-800">قيد رقم {entry.number} {entry.reference && <span className="text-sm font-medium text-slate-500">· {entry.reference}</span>}</div><p className="mt-1 text-xs text-slate-500">{entry.date} · {entry.description}</p></div>{!entries.some((item) => item.reversedEntryId === entry.id) && <button onClick={() => void reverse(entry)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600"><RotateCcw className="h-3.5 w-3.5" />قيد عكسي</button>}</div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2 text-right">الحساب</th><th className="p-2 text-right">البيان</th><th className="p-2 text-left">مدين</th><th className="p-2 text-left">دائن</th></tr></thead><tbody>{entry.lines.map((line, index) => <tr key={`${entry.id}-${index}`} className="border-t border-slate-100"><td className="p-2 font-semibold">{accountById(line.accountId)?.name || line.accountId}</td><td className="p-2 text-slate-500">{line.description || "—"}</td><td className="p-2 text-left">{line.debit ? money(line.debit, currency) : "—"}</td><td className="p-2 text-left">{line.credit ? money(line.credit, currency) : "—"}</td></tr>)}</tbody></table></div>
      </article>) : <Empty text="ماكو قيود مرحلة بعد. سجّل أول قيد حتى تظهر التقارير." />}</div>}
      {tab === "summary" && <div className="grid gap-3 p-4 sm:grid-cols-2">
        <div className="rounded-lg bg-slate-50 p-3">القيود خلال الفترة: <b>{periodEntries.length}</b></div>
        <div className="rounded-lg bg-slate-50 p-3">صافي الربح خلال الفترة: <b>{money(summary.netIncome, currency)}</b></div>
        <div className="rounded-lg bg-slate-50 p-3">الأصول في نهاية الفترة: <b>{money(asOfSummary.assets, currency)}</b></div>
        <div className="rounded-lg bg-slate-50 p-3">الالتزامات في نهاية الفترة: <b>{money(asOfSummary.liabilities, currency)}</b></div>
      </div>}
      {tab === "ledger" && <>
        <label className="block p-4 text-sm font-bold">حساب دفتر الأستاذ<select className={fieldClass} value={ledgerAccount} onChange={e => { setLedgerAccount(e.target.value); setLedgerPage(0); }}>
          <option value="">اختر الحساب</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
        </select></label>
        {ledgerAccount ? <><Table headers={["التاريخ", "رقم القيد", "البيان", "مدين", "دائن"]} rows={ledgerRows.slice(currentLedgerPage * 50, (currentLedgerPage + 1) * 50)} />
        {ledgerRows.length > 50 && <div className="flex gap-3 p-3"><button type="button" disabled={!currentLedgerPage} onClick={() => setLedgerPage(currentLedgerPage - 1)}>السابق</button><button type="button" disabled={(currentLedgerPage + 1) * 50 >= ledgerRows.length} onClick={() => setLedgerPage(currentLedgerPage + 1)}>التالي</button></div>}</> : <Empty text="اختر حساباً لعرض حركاته من القيود المرحلة." />}
      </>}
      {tab === "trial" && <><Table headers={["الرمز", "الحساب", "مدين", "دائن", "الرصيد"]} rows={accounts.map((account) => { const movement = asOfSummary.movements.find((item) => item.accountId === account.id); const balance = movement?.balance || 0; const debitNormal = account.type === "asset" || account.type === "expense"; const debitBalance = debitNormal ? Math.max(balance, 0) : Math.max(-balance, 0); const creditBalance = debitNormal ? Math.max(-balance, 0) : Math.max(balance, 0); return [account.code, account.name, money(debitBalance, currency), money(creditBalance, currency), money(balance, currency)]; })} /><div className="border-t border-slate-200 bg-slate-50 p-4 text-sm font-extrabold">إجمالي المدين: {money(accounts.reduce((sum, account) => { const balance = asOfSummary.movements.find((item) => item.accountId === account.id)?.balance || 0; const debitNormal = account.type === "asset" || account.type === "expense"; return sum + (debitNormal ? Math.max(balance, 0) : Math.max(-balance, 0)); }, 0), currency)} <span className="mx-2 text-slate-300">|</span> إجمالي الدائن: {money(accounts.reduce((sum, account) => { const balance = asOfSummary.movements.find((item) => item.accountId === account.id)?.balance || 0; const debitNormal = account.type === "asset" || account.type === "expense"; return sum + (debitNormal ? Math.max(-balance, 0) : Math.max(balance, 0)); }, 0), currency)}</div></>}
      {tab === "income" && <ReportSection title="الأرباح والخسائر" rows={accounts.filter((item) => item.type === "revenue" || item.type === "expense").map((account) => [ACCOUNT_TYPE_LABELS[account.type], account.name, money(summary.movements.find((m) => m.accountId === account.id)?.balance || 0, currency)])} totalLabel="صافي الربح" total={money(summary.netIncome, currency)} />}
      {tab === "balance" && <ReportSection title="الميزانية العمومية" rows={accounts.filter((item) => ["asset", "liability", "equity"].includes(item.type)).map((account) => [ACCOUNT_TYPE_LABELS[account.type], account.name, money(asOfSummary.movements.find((m) => m.accountId === account.id)?.balance || 0, currency)]).concat([["حقوق الملكية", "صافي الربح المتراكم", money(asOfSummary.netIncome, currency)]])} totalLabel="الأصول = الالتزامات + حقوق الملكية" total={`${money(asOfSummary.assets, currency)} = ${money(asOfSummary.liabilities + asOfSummary.equity, currency)}`} balanced={Math.abs(asOfSummary.balanceDifference) < 0.01} />}
    </div>}
    <p className="text-xs leading-5 text-slate-500">هذا الجزء يعرض القيود التي تُسجّل هنا فقط. معاملات سجل الديون والمبيعات والمشتريات الحالية لم تُرحّل تلقائياً بعد.</p>

    {showAccountForm && <Modal title="إضافة حساب" onClose={() => setShowAccountForm(false)}><form onSubmit={(event) => void handleAccountSave(event)} className="space-y-3"><Field label="رمز الحساب"><input name="code" required inputMode="numeric" className={fieldClass} placeholder="مثال: 6400" /></Field><Field label="اسم الحساب"><input name="name" required className={fieldClass} placeholder="مثال: صيانة" /></Field><Field label="نوع الحساب"><select name="type" className={fieldClass}>{Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><button disabled={busy} className="w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ الحفظ…" : "حفظ الحساب"}</button></form></Modal>}
    {showEntryForm && !loading && <JournalModal accounts={accounts.filter((account) => account.isActive)} busy={busy} onClose={() => { setShowEntryForm(false); if (initialEntryForm) onNavigate?.("journals"); }} onSubmit={handleEntrySave} />}
  </div>;
}

const fieldClass = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-xl bg-white/10 px-3 py-2.5"><div className="text-xs text-blue-100">{label}</div><div className="mt-1 font-extrabold tabular-nums">{value}</div></div>; }
function Table({ headers, rows }: { headers: string[]; rows: string[][] }) { return <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm"><thead className="bg-slate-50 text-xs font-bold text-slate-500"><tr>{headers.map((header) => <th key={header} className="whitespace-nowrap px-3 py-3 text-right">{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-t border-slate-100 hover:bg-slate-50/70">{row.map((cell, column) => <td key={column} className="whitespace-nowrap px-3 py-3 text-slate-700">{cell}</td>)}</tr>)}</tbody></table>{!rows.length && <Empty text="لا توجد بيانات ضمن الفترة المختارة." />}</div>; }
function Empty({ text }: { text: string }) { return <div className="p-8 text-center text-sm text-slate-500">{text}</div>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-sm font-bold text-slate-700">{label}{children}</label>; }
function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) { return <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h3 className="text-lg font-extrabold">{title}</h3><button onClick={onClose} className="rounded-lg px-2 py-1 text-slate-500">إغلاق</button></div>{children}</div></div>; }
function JournalModal({ accounts, busy, onClose, onSubmit }: { accounts: ChartAccount[]; busy: boolean; onClose: () => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) {
  const [lineCount, setLineCount] = useState(2);
  return <Modal title="تسجيل قيد يومي" onClose={onClose}><form onSubmit={onSubmit} className="space-y-3"><div className="grid grid-cols-2 gap-2"><Field label="التاريخ"><input name="date" type="date" defaultValue={today()} required className={fieldClass} /></Field><Field label="المرجع"><input name="reference" className={fieldClass} placeholder="اختياري" /></Field></div><Field label="بيان القيد"><input name="description" required className={fieldClass} placeholder="سبب تسجيل القيد" /></Field>
    <div className="max-h-[42vh] space-y-2 overflow-y-auto">{Array.from({ length: lineCount }, (_, index) => <fieldset key={index} data-journal-line className="rounded-xl border border-slate-200 p-3"><legend className="px-1 text-xs font-bold text-slate-500">السطر {index + 1}</legend><select name="account" required defaultValue={accounts[index % Math.max(accounts.length, 1)]?.id || ""} className={fieldClass}><option value="" disabled>اختر الحساب</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select><input name="lineDescription" className={fieldClass} placeholder="بيان السطر (اختياري)" /><div className="mt-2 grid grid-cols-2 gap-2"><Field label="مدين"><input name="debit" type="number" min="0" step="1" defaultValue="0" className={fieldClass} /></Field><Field label="دائن"><input name="credit" type="number" min="0" step="1" defaultValue="0" className={fieldClass} /></Field></div></fieldset>)}</div>
    <button type="button" onClick={() => setLineCount((count) => count + 1)} className="w-full rounded-xl border border-dashed border-blue-300 py-2 text-sm font-bold text-blue-700">+ إضافة سطر للقيد</button><button disabled={busy} className="w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ الترحيل…" : "تحقق من التوازن وترحيل القيد"}</button></form></Modal>;
}
function ReportSection({ title, rows, totalLabel, total, balanced }: { title: string; rows: string[][]; totalLabel: string; total: string; balanced?: boolean }) { return <div><div className="border-b border-slate-100 p-4 font-extrabold text-slate-800">{title}</div><Table headers={["التصنيف", "الحساب", "الرصيد"]} rows={rows} /><div className={`border-t border-slate-200 p-4 text-sm font-extrabold ${balanced === false ? "bg-amber-50 text-amber-800" : "bg-slate-50 text-slate-800"}`}>{totalLabel}: {total}{balanced === false && <span className="mr-2 text-xs font-semibold">· الفرق ناتج عن القيود الحالية</span>}</div></div>; }
