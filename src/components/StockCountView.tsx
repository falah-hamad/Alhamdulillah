import { useState, type FormEvent } from "react";
import type { Product } from "../types";
import { formatThousands } from "../utils/numberFormatting";

export default function StockCountView({ products, save, onHistory }: {
  products: Product[]; save: (id: string, expected: number, counted: number, reason: string) => Promise<void>; onHistory: () => void;
}) {
  const active = products.filter(p => !p.isDeleted);
  const [selected, setSelected] = useState<{ id: string; expected: number }>();
  const [count, setCount] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const product = active.find(p => p.id === selected?.id);
  const difference = selected && count.trim() ? Math.round((Number(count) - selected.expected) * 1000) / 1000 : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !product || !count.trim() || !reason.trim() || busy) return;
    setMessage(""); setConfirming(true);
  };
  const confirmSave = async () => {
    if (!selected || !product || busy) return;
    setBusy(true);
    try {
      await save(product.id, selected.expected, Number(count), reason);
      setMessage("انحفظت الكمية وتَسجّلت التسوية في حركة المخزون.");
      setSelected(undefined); setCount(""); setReason("");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "تعذر حفظ الجرد.");
    } finally { setConfirming(false); setBusy(false); }
  };
  const input = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";
  const button = "min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50";
  return <section dir="rtl" className="space-y-4">
    <header className="rounded-xl bg-white p-4 shadow-sm"><h2 className="text-lg font-extrabold">إدارة الجرد والتسويات</h2>
      <p className="mt-2 text-sm text-slate-600">عدّ الصنف واكتب الكمية الموجودة فعلاً. بعد التأكيد يتحدّث رصيده وينحفظ الفرق والسبب في حركة المخزون.</p>
      <button className="mt-2 min-h-11 rounded-lg border px-3 text-sm font-bold" type="button" onClick={onHistory}>عرض حركة المخزون</button>
    </header>
    <form onSubmit={submit} className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <label className="block text-sm font-bold">الصنف<select className={input} value={selected?.id ?? ""} required disabled={busy || confirming} onChange={e => {
        const next = active.find(item => item.id === e.target.value);
        setSelected(next ? { id: next.id, expected: Number(next.quantity) } : undefined); setCount(""); setReason(""); setMessage("");
      }}><option value="">{active.length ? "اختر الصنف" : "أضف بضاعة أولاً"}</option>{active.map(item => <option key={item.id} value={item.id}>{item.name}{item.barcode ? ` · ${item.barcode}` : ""}</option>)}</select></label>
      {product && selected && <>
        <p className="text-sm">الرصيد المسجّل: <bdi className="font-bold">{formatThousands(selected.expected)}</bdi> {product.unitName || "قطعة"}</p>
        {Number(product.quantity) !== selected.expected && <p role="alert" className="text-sm text-amber-800">الرصيد تغيّر. اختَر الصنف من جديد قبل التسوية.</p>}
        <label className="block text-sm font-bold">الكمية اللي عدّيتها<input className={input} type="number" min="0" max="1000000000" step="0.001" required disabled={busy || confirming} value={count} onChange={e => setCount(e.target.value)} /></label>
        <label className="block text-sm font-bold">سبب التسوية<input className={input} type="text" maxLength={180} required disabled={busy || confirming} value={reason} onChange={e => setReason(e.target.value)} /></label>
        {difference !== null && <p className="text-sm">الفرق: <bdi className="font-bold">{difference > 0 ? "+" : ""}{formatThousands(difference)}</bdi></p>}
        {!confirming && <button className={button} type="submit" disabled={!difference || !reason.trim() || Number(product.quantity) !== selected.expected}>مراجعة التسوية</button>}
        {confirming && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-bold">تأكيد تغيير رصيد {product.name} إلى {count}؟</p>
          <button className={button} type="button" disabled={busy} onClick={() => void confirmSave()}>{busy ? "جارٍ الحفظ…" : "تأكيد التسوية"}</button>
          <button className="mr-2 min-h-11 px-3 text-sm" type="button" disabled={busy} onClick={() => setConfirming(false)}>رجوع</button>
        </div>}
      </>}
      {message && <p role="status" className="rounded-lg bg-slate-50 p-3 text-sm">{message}</p>}
    </form>
  </section>;
}
