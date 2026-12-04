import { useState } from "react";
import type { Invoice, Payment, Product, Supplier } from "../types";
import { getInvoiceLedgerTotals } from "../lib/debtLedgerSources";
import { formatThousands } from "../utils/numberFormatting";
import { WORKSPACE_PAGES, type WorkspacePage } from "../lib/workspaceNavigation";

const isDay = (value: string, day: string) => {
  if (value.length === 10) return value === day;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && localDay(date) === day;
};
function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function WorkspaceOverview({ mode, invoices, payments, products, suppliers, currency }: {
  key?: string; mode: WorkspacePage; invoices: Invoice[]; payments: Payment[]; products: Product[]; suppliers: Supplier[]; currency: string;
}) {
  const [query, setQuery] = useState("");
  const [supplier, setSupplier] = useState("");
  const [page, setPage] = useState(0);
  const [day, setDay] = useState(() => localDay());
  const money = (amount: number) => `${formatThousands(amount)} ${currency}`;
  const q = query.trim().toLocaleLowerCase();
  const stock = mode === "stock-movements";
  const today = mode === "today";
  const rows = today ? [] : stock
    ? products.flatMap(p => (Array.isArray(p.stockMovements) ? p.stockMovements : []).map(m => ({
      key: `${p.id}:${m.id}`, date: String(m.createdAt || ""), title: p.name,
      amount: `${m.quantity > 0 ? "+" : ""}${formatThousands(m.quantity)} ${p.unitName || ""}`,
      detail: m.note || ({ opening: "رصيد افتتاحي", restock: "إضافة للمخزون", sale: "بيع", return: "مرتجع", damaged: "تالف", adjustment: "تسوية" }[m.type]),
    })))
    : suppliers.filter(s => !supplier || s.id === supplier).flatMap(s => (Array.isArray(s.transactions) ? s.transactions : []).filter(t => t.type === (mode === "supplier-purchases" ? "purchase" : "payment")).map(t => ({
      key: `${s.id}:${t.id}`, date: String(t.date || ""), title: s.name, amount: money(t.amount),
      detail: [t.reference, t.method, t.notes, ...((Array.isArray(t.items) ? t.items : []).map(item => item.details))].filter(Boolean).join(" · "),
    })));
  const visible = rows.filter(r => !q || `${r.title} ${r.detail || ""}`.toLocaleLowerCase().includes(q)).sort((a,b) => b.date.localeCompare(a.date));
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visible.length / 50) - 1));
  const dayInvoices = today ? invoices.filter(inv => isDay(inv.date || "", day)) : [];
  const dayPayments = today ? payments.filter(payment => isDay(payment.date || "", day)) : [];
  return <section dir="rtl" className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
    <h2 className="text-lg font-extrabold">{WORKSPACE_PAGES[mode]}</h2>
    {today ? <>
      <label className="text-sm">التاريخ <input type="date" value={day} onChange={e => setDay(e.target.value || localDay())} className="rounded-lg border px-2 py-1" /></label>
      <div className="grid gap-2 sm:grid-cols-3">{[
        ["عدد الفواتير والكشوف", String(dayInvoices.length)],
        ["مبالغ الفواتير والكشوف المؤرخة", money(dayInvoices.reduce((sum, inv) => sum + getInvoiceLedgerTotals(inv).sales, 0))],
        ["المقبوضات المسجّلة في هذا التاريخ", money(dayPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0))],
      ].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3"><p className="text-sm text-slate-600">{label}</p><b>{value}</b></div>)}</div>
      <p className="text-xs text-slate-600">المقبوضات تُعرض حسب تاريخها، ولو كانت لفاتورة أقدم. لا تُضاف إلى مبالغ الفواتير مرة ثانية.</p>
    </> : <>
      <p className="text-sm text-slate-600">{stock ? "الحركات المخزنية المسجّلة على الأصناف، بما فيها البيع والمرتجعات والتسويات." : "عرض من الحركات المسجّلة في حسابات الموردين. القائمة لا تنشئ أمر شراء أو استلاماً جديداً."}</p>
      <div className="flex flex-wrap gap-2">
       <input aria-label="بحث في السجل" type="search" className="min-h-10 rounded-lg border px-3" placeholder="بحث في السجل" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} />
       {!stock && <select aria-label="المورد" className="min-h-10 rounded-lg border px-3" value={supplier} onChange={e => { setSupplier(e.target.value); setPage(0); }}><option value="">كل الموردين</option>{suppliers.map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select>}
      </div>
      {visible.length === 0 ? <p role="status" className="rounded-lg bg-slate-50 p-4 text-slate-600">لا توجد حركات مطابقة.</p> : <ul className="divide-y rounded-lg border">{visible.slice(currentPage * 50, (currentPage + 1) * 50).map(row => <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-3" key={row.key}><div className="min-w-0"><b>{row.title}</b><p className="break-words text-xs text-slate-500">{row.date.slice(0,10)}{row.detail ? ` · ${row.detail}` : ""}</p></div><span className="self-center text-sm font-bold">{row.amount}</span></li>)}</ul>}
      {visible.length > 50 && <div className="flex gap-3"><button disabled={!currentPage} onClick={() => setPage(currentPage-1)} className="rounded-lg border px-3 py-2 disabled:opacity-50">السابق</button><button disabled={(currentPage+1)*50 >= visible.length} onClick={() => setPage(currentPage+1)} className="rounded-lg border px-3 py-2 disabled:opacity-50">التالي</button></div>}
    </>}
  </section>;
}
