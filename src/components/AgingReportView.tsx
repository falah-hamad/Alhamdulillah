import { useMemo, useState } from "react";
import { AGING_BUCKETS, AGING_PAGES, agingBucket, customerOpenBalances, supplierOpenBalances, type AgingBucket, type AgingPage, type OpenBalance } from "../lib/agingReports";
import { normalizeNavigationSearch } from "../lib/navigationSearch";
import type { Customer, Invoice, Supplier } from "../types";
import { formatThousands } from "../utils/numberFormatting";

const bucketIds = Object.keys(AGING_BUCKETS) as AgingBucket[];
const pageSize = 40;
const control = "min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal";
const button = "min-h-11 rounded-lg border border-blue-200 px-3 text-sm font-bold text-blue-800 disabled:opacity-40";

export default function AgingReportView({ page, customers, invoices, suppliers, currency, syncing, onOpen, onOpenLegacy }: {
  key?: string; page: AgingPage; customers: Customer[]; invoices: Invoice[]; suppliers: Supplier[];
  currency: string; syncing: boolean; onOpen: (row: OpenBalance) => void; onOpenLegacy: () => void;
}) {
  const receivable = page === "receivable-aging";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<AgingBucket | "">("");
  const [pageIndex, setPageIndex] = useState(0);
  const today = new Date().toLocaleDateString("en-CA");
  const balances = useMemo(() => receivable ? customerOpenBalances(customers, invoices) : supplierOpenBalances(suppliers), [receivable, customers, invoices, suppliers]);
  const search = normalizeNavigationSearch(query);
  const rows = useMemo(() => balances.filter(row => normalizeNavigationSearch(`${row.name} ${row.document}`).includes(search))
    .map(row => ({ ...row, bucket: agingBucket(row.dueDate, today) }))
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.amount - a.amount), [balances, search, today]);
  const buckets = Object.fromEntries(bucketIds.map(id => [id, 0])) as Record<AgingBucket, number>;
  for (const row of rows) buckets[row.bucket] += row.amount;
  const filtered = filter ? rows.filter(row => row.bucket === filter) : rows;
  const total = (filter ? buckets[filter] : rows.reduce((sum, row) => sum + row.amount, 0));
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const activePage = Math.min(pageIndex, lastPage);
  const money = (amount: number) => `${formatThousands(amount)} ${currency}`;
  return <section dir="rtl" className="space-y-4">
    <header className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-extrabold">{AGING_PAGES[page].title}</h2>
      <p className="text-sm text-slate-600">{receivable
        ? "الأرصدة المفتوحة من كشوف الديون والقوائم الحسابية. الأعمار حسب تاريخ الاستحقاق، مو تاريخ البيع."
        : "الأرصدة المتبقية على فواتير الشراء المعتمدة بعد طرح المرتجعات والمدفوعات. الأرصدة القديمة في سجل الموردين تُعرض منفصلة."}</p>
      {!receivable && <button type="button" className={button} onClick={onOpenLegacy}>فتح حسابات الموردين السابقة</button>}
      <p className="text-xs text-slate-600">أرصدة اليوم · <bdi>{today}</bdi></p>
      {syncing && <p role="status" className="text-sm text-amber-800">المزامنة جارية. الأرصدة تعرض البيانات المتاحة حالياً.</p>}
    </header>
    <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-bold">
          بحث بالاسم أو المستند
          <input className={control} type="search" value={query} onChange={e => { setQuery(e.target.value); setPageIndex(0); }} />
        </label>
        <label className="space-y-1 text-sm font-bold">
          مدة التأخير
          <select className={control} value={filter} onChange={e => { setFilter(e.target.value as AgingBucket | ""); setPageIndex(0); }}>
            <option value="">كل الأرصدة</option>
            {bucketIds.map(id => <option key={id} value={id}>{AGING_BUCKETS[id]}</option>)}
          </select>
        </label>
      </div>
      <ul aria-label="الأرصدة حسب مدة التأخير" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {bucketIds.map(id => <li key={id}><button type="button" aria-pressed={filter === id} onClick={() => { setFilter(filter === id ? "" : id); setPageIndex(0); }}
          className={`w-full rounded-lg border p-2 text-right ${filter === id ? "border-blue-500 bg-blue-100" : "border-slate-200 bg-slate-50"}`}>
          <span className="block text-xs">{AGING_BUCKETS[id]}</span><bdi className="text-sm font-extrabold">{money(buckets[id])}</bdi>
        </button></li>)}
      </ul>
      <p className="text-sm font-bold">إجمالي المعروض: <bdi>{money(total)}</bdi></p>
    </div>
    {!filtered.length ? <p className="rounded-xl bg-white p-4 text-sm text-slate-600">{rows.length || search ? "ماكو أرصدة مطابقة للبحث أو الفلتر." : "ماكو أرصدة مفتوحة من هذا المصدر حالياً."}</p> :
      <ul className="divide-y rounded-xl bg-white px-4 shadow-sm" aria-label="تفاصيل الأرصدة المفتوحة">
        {filtered.slice(activePage * pageSize, (activePage + 1) * pageSize).map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0 break-words"><p className="font-extrabold">{row.name}</p><p className="text-sm">{row.document}</p>
            <p className="text-xs text-slate-600">{AGING_BUCKETS[row.bucket]}{row.dueDate && <> · استحقاق <bdi>{row.dueDate}</bdi></>}</p></div>
          <div className="flex flex-wrap items-center gap-3"><bdi className="font-extrabold">{money(row.amount)}</bdi>
            <button type="button" className={button} onClick={() => onOpen(row)}>{!receivable ? "فتح فاتورة الشراء" : row.documentId ? "فتح الكشف" : "فتح القائمة الحسابية"}</button></div>
        </li>)}
      </ul>}
    {lastPage > 0 && <nav aria-label="صفحات التقرير" className="flex items-center gap-3">
      <button type="button" className={button} disabled={!activePage} onClick={() => setPageIndex(activePage - 1)}>السابق</button>
      <span>{activePage + 1} / {lastPage + 1}</span>
      <button type="button" className={button} disabled={activePage >= lastPage} onClick={() => setPageIndex(activePage + 1)}>التالي</button>
    </nav>}
  </section>;
}
