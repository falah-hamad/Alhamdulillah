import {customerEmbeddedReturnInvoices} from "../lib/embeddedReturnInvoice";
import { useMemo, useState } from "react";
import type { Customer, Invoice, Product, Supplier } from "../types";
import { inventoryReportRows, purchaseReportRows, REPORT_ROUTES, saleReportRows, type OperationReport } from "../lib/sidebarOperations";
import { normalizeNavigationSearch } from "../lib/navigationSearch";
import { formatThousands } from "../utils/numberFormatting";

const windowSize = 40;
const field = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal";
const button = "min-h-11 rounded-lg border border-blue-200 px-3 text-sm font-bold text-blue-800 disabled:opacity-40";

export default function OperationReportView({ page, customers, invoices, suppliers, products, currency, syncing, canOpenDocument, onOpenDocument, onManage }: {
  key?: string; page: OperationReport; customers: Customer[]; invoices: Invoice[]; suppliers: Supplier[]; products: Product[];
  currency: string; syncing: boolean; canOpenDocument: boolean; onOpenDocument: (ownerId: string, id: string) => void; onManage: () => void;
}) {
  const inventory = page === "inventory-report";
  const purchase = page === "purchases-report";
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [index, setIndex] = useState(0);
  const documents = useMemo(() => inventory ? [] : purchase ? purchaseReportRows(suppliers) : saleReportRows(customers, [...invoices,...customerEmbeddedReturnInvoices(customers)]), [inventory, purchase, suppliers, customers, invoices]);
  const stock = useMemo(() => inventory ? inventoryReportRows(products) : [], [inventory, products]);
  const query = normalizeNavigationSearch(search);
  const invalid = Boolean(from && to && from > to);
  const docRows = invalid ? [] : documents.filter(r => normalizeNavigationSearch(`${r.name} ${r.label}`).includes(query)
    && (!from || Boolean(r.date && r.date >= from)) && (!to || Boolean(r.date && r.date <= to)))
    .sort((a,b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const stockRows = stock.filter(r => normalizeNavigationSearch(`${r.name} ${r.category}`).includes(query));
  const totals = docRows.reduce((s,r) => [s[0]+r.amount,s[1]+r.paid,s[2]+r.remaining], [0,0,0]);
  const stockValue = stockRows.reduce((s,r) => s + (r.estimate ?? 0), 0);
  const count = inventory ? stockRows.length : docRows.length;
  const pageCount = Math.max(1, Math.ceil(count / windowSize));
  const current = Math.min(index, pageCount - 1);
  const money = (n: number) => `${formatThousands(n)} ${currency}`;
  const caption = inventory ? "الكميات من رصيد الأصناف الحالي. القيمة تقديرية بالسعر الشرائي المحفوظ للصنف وليست تقييماً محاسبياً للمخزون."
    : purchase ? "فواتير الشراء المعتمدة في مسار المشتريات. البحث بالتاريخ يحدد الفواتير، والأرقام هي أرصدتها الحالية بعد المدفوعات والمرتجعات."
    : "من كشوف البيع والديون المسجّلة، حسب تاريخ الكشف. المقبوض والمتبقي هما الرصيد الحالي لكل كشف، بما فيها فواتير الدفتر المحفوظة، ويظهر صافيها بعد المرتجعات.";
  return <section dir="rtl" className="space-y-4">
    <header className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-extrabold">{REPORT_ROUTES[page].title}</h2>
      <p className="text-sm text-slate-600">{caption}</p>
      <button className={button} type="button" onClick={onManage}>{inventory ? "إدارة المنتجات" : purchase ? "إدارة فواتير الشراء" : "إدارة فواتير البيع"}</button>
      {syncing && <p role="status" className="text-sm text-amber-800">المزامنة جارية. التقرير يعرض البيانات المتاحة حالياً.</p>}
    </header>
    <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <div className={inventory ? "" : "grid gap-2 sm:grid-cols-3"}>
        <label className="block text-sm font-bold">{inventory ? "بحث باسم الصنف أو التصنيف" : "بحث بالاسم أو رقم المستند"}
          <input className={field} type="search" value={search} onChange={e => { setSearch(e.target.value); setIndex(0); }} /></label>
        {!inventory && <>
          <label className="block text-sm font-bold">تاريخ المستند من<input className={field} type="date" value={from} onChange={e => { setFrom(e.target.value); setIndex(0); }} /></label>
          <label className="block text-sm font-bold">تاريخ المستند إلى<input className={field} type="date" value={to} onChange={e => { setTo(e.target.value); setIndex(0); }} /></label>
        </>}
      </div>
      {invalid ? <p role="alert" className="text-sm font-bold text-red-700">تاريخ البداية لازم يسبق تاريخ النهاية أو يساويه.</p> :
        <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {(inventory ? [[ "عدد الأصناف", String(count) ], ["قيمة المخزون التقديرية", money(stockValue)], ["أصناف بلا قيمة تقديرية", String(stockRows.filter(r => r.estimate == null).length)]]
            : [["عدد المستندات", String(count)], [purchase ? "المفوتر بعد المرتجعات" : "المبيعات المسجّلة", money(totals[0])], [purchase ? "المدفوع" : "المقبوض", money(totals[1])], ["المتبقي", money(totals[2])]])
          .map(([label,value]) => <li key={label} className="rounded-lg border border-slate-100 bg-slate-50 p-2"><span className="block text-xs">{label}</span><bdi className="font-extrabold">{value}</bdi></li>)}
        </ul>}
    </div>
    {!invalid && (count ? <ul className="divide-y rounded-xl bg-white px-4 shadow-sm">
      {inventory ? stockRows.slice(current*windowSize,(current+1)*windowSize).map(r => <li key={r.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
        <div><p className="font-extrabold">{r.name}</p><p className="text-xs text-slate-600">{r.category || "بلا تصنيف"}</p></div>
        <div><p>الكمية: <bdi>{r.quantity == null ? "غير متاحة" : formatThousands(r.quantity)}</bdi> {r.unit}</p><p>القيمة: <bdi>{r.estimate == null ? "بلا تقدير" : money(r.estimate)}</bdi></p></div>
      </li>) : docRows.slice(current*windowSize,(current+1)*windowSize).map(r => <li key={`${r.ownerId}:${r.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div className="min-w-0 break-words"><p className="font-extrabold">{r.name}</p><p>{r.label} · <bdi>{r.date ?? "بلا تاريخ محفوظ"}</bdi></p></div>
        <div><p>المبلغ: <bdi>{money(r.amount)}</bdi></p><p>المتبقي: <bdi>{money(r.remaining)}</bdi></p></div>
        {canOpenDocument && <button className={button} type="button" onClick={() => onOpenDocument(r.ownerId, r.id)}>{purchase ? "فتح فاتورة الشراء" : "فتح كشف البيع"}</button>}
      </li>)}
    </ul> : <p className="rounded-xl bg-white p-4 text-sm text-slate-600">ماكو سجلات مطابقة.</p>)}
    {pageCount > 1 && <nav className="flex items-center gap-3" aria-label="صفحات التقرير">
      <button className={button} type="button" disabled={!current} onClick={() => setIndex(current - 1)}>السابق</button>
      <span>{current+1} / {pageCount}</span>
      <button className={button} type="button" disabled={current+1 >= pageCount} onClick={() => setIndex(current + 1)}>التالي</button>
    </nav>}
  </section>;
}
