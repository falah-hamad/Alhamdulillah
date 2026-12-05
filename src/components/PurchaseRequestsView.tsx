import { useEffect, useState, type FormEvent } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../lib/firebase";
import { PROCUREMENT_TITLE, quoteValue, readLocalRequests, type PurchaseRequest, type RequestAction } from "../lib/purchaseRequests";
import type { Product, Supplier } from "../types";
import { formatThousands } from "../utils/numberFormatting";

const input = "min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal";
const button = "min-h-11 rounded-lg border border-blue-200 px-3 text-sm font-bold text-blue-800 disabled:opacity-40";
const key = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export default function PurchaseRequestsView({ products, suppliers, currency, save, onOpenOrder }: {
  products: Product[]; suppliers: Supplier[]; currency: string;
  save: (action: RequestAction) => Promise<PurchaseRequest>; onOpenOrder: (supplierId: string, orderId: string) => void;
}) {
  const uid = useAuth().currentUser?.uid;
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [selectedId, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(30);
  const [pending, setPending] = useState(true);
  const [cached, setCached] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [title, setTitle] = useState("");
  const [productId, setProduct] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [lines, setLines] = useState<{ productId: string; quantity: number }[]>([]);
  const [supplierId, setSupplier] = useState("");
  const [reference, setReference] = useState("");
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [confirmId, setConfirmId] = useState("");
  const [shareText, setShareText] = useState("");
  useEffect(() => {
    setRequests([]); setSelected(""); setPending(true); setCached(false); setLoadError("");
    if (!uid) {
      try { setRequests(readLocalRequests()); } catch (cause) { setLoadError((cause as Error).message); }
      setPending(false); return;
    }
    return onSnapshot(collection(db, "users", uid, "purchaseRequests"), { includeMetadataChanges: true }, snapshot => {
      setRequests(snapshot.docs.map(s => ({ ...s.data(), id: s.id } as PurchaseRequest)).sort((a,b) => b.at.localeCompare(a.at)));
      setCached(snapshot.metadata.fromCache); setPending(false);
    }, () => { setLoadError("تعذّر تحميل الطلبات من الحساب."); setPending(false); });
  }, [uid]);
  const request = requests.find(r => r.id === selectedId);
  const activeProducts = products.filter(p => !p.isDeleted);
  const activeSuppliers = suppliers.filter(p => !p.isDeleted);
  const money = (n: number) => `${formatThousands(n)} ${currency}`;
  const resetQuote = () => { setSupplier(""); setReference(""); setPrices({}); setConfirmId(""); setShareText(""); };
  const invoke = async (action: RequestAction, success: string) => {
    if (busy || pending || loadError) return false;
    setBusy(true); setStatus("");
    try {
      const next = await save(action);
      setRequests(old => [next, ...old.filter(r => r.id !== next.id)].sort((a,b) => b.at.localeCompare(a.at)));
      setSelected(next.id); setStatus(success); return true;
    } catch (error) { setStatus(error instanceof Error ? error.message : "تعذّر حفظ العملية."); return false; }
    finally { setBusy(false); }
  };
  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (await invoke({ id: key("rfq"), at: new Date().toISOString(), type: "create", title, lines }, "انحفظ طلب عروض الأسعار.")) {
      setTitle(""); setLines([]); resetQuote();
    }
  };
  const addQuote = async (e: FormEvent) => {
    e.preventDefault();
    if (!request || request.lines.some(l => (prices[l.productId] ?? "").trim() === "")) return;
    if (await invoke({ id: request.id, at: new Date().toISOString(), type: "quote", quoteId: key("quote"), supplierId, reference,
      prices: request.lines.map(l => Number(prices[l.productId])) }, "انحفظ عرض المورد.")) resetQuote();
  };
  const compare = request?.quotes.map(q => ({ ...q, total: quoteValue(request.lines,q.prices) })).sort((a,b) => a.total-b.total) ?? [];
  const filtered = requests.filter(r => r.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <section dir="rtl" className="space-y-4">
    <header className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-extrabold">{PROCUREMENT_TITLE}</h2>
      <p className="text-sm text-slate-600">جهّز قائمة الأصناف، سجّل أسعار الموردين اللي وصلتك، وقارن نفس الكميات. هذا القسم ما يرسل رسائل للموردين ولا يغيّر المخزون.</p>
      {pending && <p role="status">جارٍ تحميل الطلبات…</p>}
      {cached && <p role="status" className="text-sm text-amber-800">المعروض من البيانات المحفوظة على الجهاز؛ حفظ طلبات الحساب وتأكيدها يحتاج اتصالاً.</p>}
      {loadError && <p role="alert" className="text-sm text-red-800">{loadError}</p>}
    </header>
    <details className="rounded-xl bg-white p-4 shadow-sm">
      <summary className="cursor-pointer font-bold">إنشاء طلب عروض أسعار</summary>
      <form className="mt-3 space-y-3" onSubmit={e=>void create(e)}>
        <label className="block text-sm font-bold">عنوان الطلب<input className={input} required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)} /></label>
        <div className="grid gap-2 sm:grid-cols-[2fr_1fr_auto]">
          <label className="text-sm font-bold">الصنف<select className={input} value={productId} onChange={e=>setProduct(e.target.value)}>
            <option value="">اختر صنفاً</option>{activeProducts.filter(p=>!lines.some(l=>l.productId===p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="text-sm font-bold">الكمية<input className={input} type="number" min="0.001" max="1000000" step="0.001" value={quantity} onChange={e=>setQuantity(e.target.value)} /></label>
          <button type="button" className={`${button} self-end`} disabled={busy||!productId||!Number.isFinite(Number(quantity))||Number(quantity)<=0||lines.length>=25}
            onClick={()=>{setLines([...lines,{productId,quantity:Number(quantity)}]);setProduct("");setQuantity("1");}}>إضافة صنف</button>
        </div>
        {!!lines.length && <ul className="divide-y">{lines.map(l=><li key={l.productId} className="flex items-center justify-between gap-2 py-2 text-sm">
          <span>{activeProducts.find(p=>p.id===l.productId)?.name} · {l.quantity}</span><button type="button" className={button} onClick={()=>setLines(lines.filter(x=>x.productId!==l.productId))}>حذف البند</button>
        </li>)}</ul>}
        <button className={button} disabled={busy||pending||Boolean(loadError)||!lines.length}>حفظ طلب العروض</button>
      </form>
    </details>
    {status && <p role="status" className="rounded-lg bg-white p-3 text-sm">{status}</p>}
    {!pending && <div className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
      <label className="block text-sm font-bold">بحث في طلبات العروض<input className={input} type="search" value={search} onChange={e=>{setSearch(e.target.value);setLimit(30);}} /></label>
      <label className="block text-sm font-bold">الطلب<select className={input} value={filtered.slice(0,limit).some(r=>r.id===selectedId)?selectedId:""} disabled={busy} onChange={e=>{setSelected(e.target.value);resetQuote();setStatus("");}}>
        <option value="">{filtered.length ? "اختر طلباً لعرض التفاصيل" : "لا توجد طلبات مطابقة"}</option>{filtered.slice(0,limit).map(r=><option key={r.id} value={r.id}>{r.title} · {r.at.slice(0,10)}{r.choice?" · محوّل":""}</option>)}</select></label>
      {filtered.length>limit && <button type="button" className={button} onClick={()=>setLimit(limit+30)}>عرض طلبات أكثر</button>}
    </div>}
    {request && <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <h3 className="font-extrabold">{request.title}</h3>
      <ul className="list-inside list-disc text-sm">{request.lines.map(l=><li key={l.productId}>{l.name}: {l.quantity} {l.unit}</li>)}</ul>
      {!request.choice && <div>
        <button type="button" className={button} onClick={async () => {
          const content = ["طلب عرض أسعار: " + request.title, ...request.lines.map(l => `${l.name}: ${l.quantity} ${l.unit}`), "يرجى ذكر سعر الوحدة لكل صنف."].join("\n");
          try { await navigator.clipboard.writeText(content); setStatus("تم نسخ الطلب. تگدر ترسله للمورد بنفسك."); }
          catch { setShareText(content); }
        }}>نسخ نص الطلب</button>
        {shareText && <textarea className={input} aria-label="نص الطلب للنسخ" rows={4} readOnly value={shareText} onFocus={e=>e.target.select()} />}
      </div>}
      {request.choice ? <button type="button" className={button} onClick={()=>request.choice && onOpenOrder(request.choice.supplierId,request.choice.orderId)}>فتح أمر الشراء المرتبط</button> : <details>
        <summary className="cursor-pointer font-bold">تسجيل عرض من مورد</summary>
        <form className="mt-3 space-y-2" onSubmit={e=>void addQuote(e)}>
          <label className="block text-sm font-bold">المورد<select className={input} required value={supplierId} onChange={e=>setSupplier(e.target.value)}>
            <option value="">اختر المورد</option>{activeSuppliers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="block text-sm font-bold">مرجع العرض<input className={input} required maxLength={100} value={reference} onChange={e=>setReference(e.target.value)} /></label>
          {request.lines.map(l=><label key={l.productId} className="block text-sm font-bold">سعر {l.name} لكل {l.unit}
            <input className={input} type="number" min="0" max="1000000000000" step="1" required value={prices[l.productId]??""} onChange={e=>setPrices({...prices,[l.productId]:e.target.value})} /></label>)}
          <button className={button} disabled={busy||Boolean(loadError)}>حفظ عرض المورد</button>
        </form>
      </details>}
      <h4 className="font-bold">مقارنة العروض حسب إجمالي السعر</h4>
      {!compare.length && <p className="text-sm text-slate-500">ماكو عروض مسجلة بعد.</p>}
      {compare.map(q=><article key={q.id} className="space-y-2 rounded-lg border p-3">
        <div className="flex flex-wrap justify-between gap-2 text-sm"><b>{q.supplierName} · {q.reference}</b><bdi className="font-extrabold">{money(q.total)}</bdi></div>
        <ul className="text-sm text-slate-600">{request.lines.map((l,i)=><li key={l.productId}>{l.name}: {l.quantity} × {money(q.prices[i])}</li>)}</ul>
        {request.choice?.quoteId===q.id && <p className="text-sm font-bold text-green-800">العرض المختار</p>}
        {!request.choice && (confirmId===q.id ? <div className="space-y-1 rounded-lg bg-amber-50 p-2">
          <p className="text-sm">تأكيد إنشاء أمر شراء من هذا العرض؟ ما ينضاف مخزون إلا عند الاستلام.</p>
          <button type="button" className={button} disabled={busy} onClick={()=>void invoke({id:request.id,at:new Date().toISOString(),type:"convert",quoteId:q.id},"انحفظ أمر الشراء المرتبط.")}>تأكيد إنشاء أمر الشراء</button>
          <button type="button" className={button} disabled={busy} onClick={()=>setConfirmId("")}>إلغاء</button>
        </div> : <button type="button" className={button} disabled={busy||Boolean(confirmId)} onClick={()=>setConfirmId(q.id)}>تحويل إلى أمر شراء</button>)}
      </article>)}
    </div>}
  </section>;
}
