import { useMemo, useState } from "react";
import { AlertTriangle, Barcode, MapPin, Search, Tags } from "lucide-react";
import type { Product } from "../types";
import { OPERATION_TITLES, replenishment, type OperationalRoute, type ProductOperationPatch } from "../lib/operationalModules";
import { formatThousands } from "../utils/numberFormatting";

const PAGE_SIZE = 40;
const inputStyle = "min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm";
const descriptions: Record<OperationalRoute, string> = {
  "stock-locations": "اعرف مكان كل صنف أو عدّل عنوان رفّه. هذه الشاشة لا تنقل الكميات بين المخازن.",
  "stock-replenishment": "قائمة تتحدّث تلقائياً من رصيد البضاعة والحد الأدنى. الكمية المقترحة ترفع الرصيد إلى الهدف؛ لا تنشئ أمر شراء.",
  "wholesale-prices": "سجّل سعر الجملة للصنف. تُستخدم هذه الأسعار في نقطة البيع وعروض الأسعار وطلبات العملاء عند البيع بالجملة.",
};
type Edit = { id: string; value: string; target: string };

export default function ProductOperationsView({ mode, products, currency, onSave }: {
  key?: string;
  mode: OperationalRoute;
  products: Product[];
  currency: string;
  onSave: (id: string, patch: ProductOperationPatch) => Promise<"local" | "synced" | "pending">;
}) {
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const stock = mode === "stock-replenishment", locations = mode === "stock-locations";
  const Icon = stock ? AlertTriangle : locations ? MapPin : Tags;
  const active = useMemo(() => products.filter((product) => !product.isDeleted), [products]);
  const rows = useMemo(() => {
    const q = search.toLocaleLowerCase().trim();
    return active.filter((p) => (!stock || showAll || replenishment(p)) &&
      (!q || [p.name, p.barcode, p.location, p.supplierName].some((v) => v?.toLocaleLowerCase().includes(q))))
      .sort((a, b) => stock ? a.quantity - b.quantity || a.name.localeCompare(b.name, "ar") : a.name.localeCompare(b.name, "ar"));
  }, [active, search, showAll, stock]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1));
  const start = (p: Product) => {
    setNotice("");
    setEdit({
      id: p.id,
      value: locations ? p.location || "" : stock ? String(p.minStock ?? 5) : p.wholesalePrice == null ? "" : String(p.wholesalePrice),
      target: stock && p.reorderTarget != null ? String(p.reorderTarget) : "",
    });
  };
  const save = async () => {
    if (!edit || busy) return;
    let patch: ProductOperationPatch;
    const raw = edit.value.trim(), value = Number(raw);
    if (locations) {
      if (raw.length > 160) { setNotice("اختصر وصف الموقع إلى 160 حرفاً."); return; }
      patch = { location: raw };
    } else {
      if ((!raw && stock) || (raw && (!Number.isFinite(value) || value < 0))) { setNotice("أدخل رقماً صحيحاً غير سالب."); return; }
      if (stock) {
        const targetText = edit.target.trim(), target = Number(targetText);
        if (targetText && (!Number.isFinite(target) || target <= value)) { setNotice("هدف التوريد لازم يكون أكبر من الحد الأدنى."); return; }
        patch = { minStock: value, reorderTarget: targetText ? target : null };
      } else {
        patch = { wholesalePrice: raw ? value : null };
      }
    }
    setBusy(true); setNotice("");
    try {
      const result = await onSave(edit.id, patch);
      setEdit(null);
      setNotice(result === "pending" ? "التعديل بانتظار تأكيد المزامنة." : "تم حفظ إعداد الصنف.");
    } catch {
      setNotice("تعذّر حفظ إعداد الصنف. راجع الاتصال أو أعد المحاولة.");
    } finally {
      setBusy(false);
    }
  };
  return <section dir="rtl" className="space-y-4">
    <header className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
      <h2 className="flex items-center gap-2 font-extrabold"><Icon className="h-5 w-5 text-blue-700" />{OPERATION_TITLES[mode]}</h2>
      <p className="mt-2 text-sm text-slate-600">{descriptions[mode]}</p>
    </header>
    <div className="flex flex-wrap gap-2">
      <label className="flex min-w-48 flex-1 items-center gap-2"><Search aria-hidden="true" className="h-4 w-4" /><input type="search" aria-label="ابحث في الأصناف" placeholder="الصنف، الباركود، المورد أو الموقع" className={inputStyle} value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></label>
      {stock && <button type="button" aria-pressed={showAll} onClick={() => { setShowAll(!showAll); setPage(0); }} className="rounded-lg border bg-white px-3 py-2 text-sm font-bold">{showAll ? "الأصناف الناقصة فقط" : "كل الأصناف وضبط الحدود"}</button>}
    </div>
    <p role="status" className="text-sm text-slate-600">{notice || `${rows.length} صنف`}</p>
    {!rows.length && <p className="rounded-xl bg-white p-4 text-sm text-slate-600">{active.length ? "لا توجد أصناف تطابق العرض الحالي." : "أضف بضاعتك من قائمة البضائع أولاً."}</p>}
    {rows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map((p) => {
      const low = stock ? replenishment(p) : null;
      const editing = edit?.id === p.id;
      return <article key={p.id} className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1"><h3 className="break-words font-bold">{p.name}</h3>{p.barcode && <small className="flex items-center gap-1 text-slate-500"><Barcode className="h-4 w-4" />{p.barcode}</small>}</div>
          {!editing && <button type="button" disabled={busy} onClick={() => start(p)} className="min-h-10 rounded-lg border px-3 text-sm font-bold text-blue-800">تعديل</button>}
        </div>
        <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          {locations ? <><span>الموقع: {p.location || "غير معيّن"}</span><span>المتوفر: {formatThousands(p.quantity)} {p.unitName}</span></>
            : stock ? <><span>المتوفر: {formatThousands(p.quantity)} {p.unitName} · الحد الأدنى: {formatThousands(p.minStock ?? 5)}</span><span>الكمية المقترحة: {low?.suggested == null ? (low ? "حدّد هدف التوريد" : "لا يحتاج توريد الآن") : `${formatThousands(low.suggested)} ${p.unitName ?? ""}`}{p.supplierName ? ` · ${p.supplierName}` : ""}</span></>
              : <><span>سعر المفرد: {formatThousands(p.salePrice)} {currency}</span><span>سعر الجملة: {p.wholesalePrice == null ? "غير مسجّل" : `${formatThousands(p.wholesalePrice)} ${currency}`}</span></>}
        </div>
        {editing && <form className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className="text-sm font-semibold">{locations ? "موقع الصنف" : stock ? "الحد الأدنى" : "سعر الجملة للوحدة (امسح القيمة لإلغائه)"}
            <input type={locations ? "text" : "number"} min={locations ? undefined : 0} step={locations ? undefined : "any"} className={inputStyle} value={edit.value} disabled={busy} onChange={(e) => setEdit({ ...edit, value: e.target.value })} /></label>
          {stock && <label className="text-sm font-semibold">الرصيد المستهدف بعد التوريد (اختياري)<input type="number" min={0} step="any" className={inputStyle} value={edit.target} disabled={busy} onChange={(e) => setEdit({ ...edit, target: e.target.value })} /></label>}
          <div className="flex gap-2"><button type="submit" disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 text-white">{busy ? "جارٍ الحفظ…" : "حفظ إعداد الصنف"}</button><button type="button" disabled={busy} onClick={() => setEdit(null)} className="rounded-lg border px-3 py-2">إلغاء</button></div>
        </form>}
      </article>;
    })}
    {rows.length > PAGE_SIZE && <div className="flex items-center justify-between gap-2 text-sm">
      <button disabled={currentPage === 0} type="button" onClick={() => setPage(currentPage - 1)} className="rounded-lg border px-3 py-2 disabled:opacity-50">السابق</button>
      <span>{currentPage + 1} / {Math.ceil(rows.length / PAGE_SIZE)}</span>
      <button disabled={(currentPage + 1) * PAGE_SIZE >= rows.length} type="button" onClick={() => setPage(currentPage + 1)} className="rounded-lg border px-3 py-2 disabled:opacity-50">التالي</button>
    </div>}
  </section>;
}
