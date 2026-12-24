import { useEffect, useRef, useState } from "react";
import {
  Printer,
  Share2,
  Search,
  Columns3,
  History,
  Pencil,
  Copy,
  Receipt,
  Eye,
  Ban,
  X,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import type {
  AccountingInvoiceInstallmentAgreement as Agreement,
  AccountingInvoicePaymentEntry as Payment,
} from "../types";
import type { settlementSummary } from "./InvoiceSettlements";
import type { CashReceiptAction } from "./CashSettlementCard";
import {
  pinPayments,
  allocateInstallmentPayments,
  visibleInstallments,
  paymentPortion,
} from "./AccountingInstallmentSchedule";
import { money, receiptNumber, receiptRows, describe } from "../lib/receiptHistory";
import { printElement } from "../utils/printUtils";
import { FreeSettlementPaymentCard } from "./FreeSettlementCards";

const labels = [
  "ت",
  "رقم الوصل",
  "التاريخ",
  "الوقت",
  "القسط",
  "المسدّد",
  "الرصيد قبل",
  "المتبقي",
  "الطريقة",
  "المستلم",
  "الملاحظات",
  "الحالة",
];
const key = "master.receipts.columns.v1";
function columns() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (Array.isArray(saved) && saved.some((i: number) => Number.isInteger(i) && !!labels[i] && i !== 4))
      return saved as number[];
  } catch {}
  return [0, 2, 4, 5, 7, 11];
}
type Props = {
  title: string;
  ledgerRows?:import("../types").AccountingSheetRow[];
  agreement?: Agreement;
  fixed: boolean;
  payments: Payment[];
  cancelled: Payment[];
  summary: ReturnType<typeof settlementSummary>;
  priorCredit?:number;
  actionsOnly?:boolean;
  freeDetails?:boolean;
  onReceiptFiles?:(id:string,files:File[])=>Promise<void>;
  filter: string;
  requestedReceipt?:CashReceiptAction;
  clearFilter: () => void;
  onPay: () => void;
  onUpdate: (updated: Payment[]) => void;
  disabled: boolean;
};
const field = "min-w-0 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm";
const tool = "rounded-lg border border-slate-200 bg-white p-2.5 text-slate-700";
const action =
  "flex w-full items-center gap-3 px-3 py-3 text-start font-bold rounded-xl hover:bg-slate-50 [&>svg]:size-5";
const stamp = (date: string) => new Date(date).toLocaleString("en-GB");
export function ReceiptLedger({
  title,ledgerRows,
  agreement,
  fixed,
  payments,
  cancelled,
  summary, priorCredit=0, actionsOnly=false, freeDetails=false, onReceiptFiles,
  filter, requestedReceipt,
  clearFilter,
  onPay,
  onUpdate,
  disabled,
}: Props) {
  const [shown, setShown] = useState(columns);
  const [panel, setPanel] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("old");
  const [view, setView] = useState("");
  const [notice, setNotice] = useState("");
  const [id, setId] = useState("");
  const [position,setPosition]=useState("auto");
  const [edit, setEdit] = useState({ amount: "", date: "", time: "", method: "", receivedBy: "", notes: "" });
  const dialog = useRef<HTMLDialogElement>(null);
  const printedRequest=useRef<CashReceiptAction|undefined>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout>>();
  function stop() {
    clearTimeout(hold.current);
  }
  useEffect(() => stop, []);
  const plans = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, payments)) : [];
  const pinned = agreement ? pinPayments(agreement, payments) : payments;
  const selected = plans.findIndex((r) => r.id === filter);
  const rows = receiptRows([...pinned, ...cancelled], (Math.round(summary.net*100)-Math.round((agreement?.downPayment||0)*100)-Math.round(priorCredit*100))/100).map(
    (row) => {
      const { p } = row;
      const parts = plans.flatMap((r, i) => {
        const amount = paymentPortion(p, r.id);
        return amount > 0 ? [{ n: i + 1, amount }] : [];
      });
      const cells = [
        String(row.number),
        receiptNumber(p),
        p.date,
        p.time,
        parts.map((a) => a.n).join("، "),
        p.amount.toLocaleString("en-US"),
        row.before.toLocaleString("en-US"),
        row.after.toLocaleString("en-US"),
        p.method,
        p.receivedBy,
        p.notes,
        p.cancelledAt ? "ملغاة" : "مسجّلة",
      ];
      return { ...row, parts, cells };
    },
  );
  const results = rows.filter(
    ({ p, cells }) =>
      (selected < 0 || paymentPortion(p, filter) > 0) &&
      (!status || (status === "void") === !!p.cancelledAt) &&
      (!from || p.date >= from) &&
      (!to || p.date <= to) &&
      cells
        .join(" ")
        .replaceAll(",", "")
        .toLowerCase()
        .includes(query.trim().replaceAll(",", "").toLowerCase()),
  );
  if (sort === "new") results.reverse();
  if (sort === "high") results.sort((a, b) => b.p.amount - a.p.amount);
  if (sort === "low") results.sort((a, b) => a.p.amount - b.p.amount);
  const current = rows.find((r) => r.p.id === id);
  const payment = current?.p;
  const ratio = summary.net > 0 ? Math.min(100, Math.round((summary.paid * 10000) / summary.net) / 100) : 0;
  const available = labels.map((_, i) => i).filter((i) => fixed || i !== 4);
  const visible = available.filter((i) => shown.includes(i));
  function open(p: Payment, section = "actions") {
    stop();
    setId(p.id);
    setView(section);
    setNotice("");
    setPosition(p.ledgerAfterRowId===undefined?"auto":p.ledgerAfterRowId===null?"start":"row:"+p.ledgerAfterRowId);
    setEdit({
      amount: String(p.amount),
      date: p.date,
      time: p.time || "",
      method: p.method || "",
      receivedBy: p.receivedBy || "",
      notes: p.notes || "",
    });
    dialog.current?.showModal();
  }
  useEffect(()=>{
    if(!requestedReceipt)return;
    const entry=rows.find(r=>r.p.id===requestedReceipt.id);
    if(entry)open(entry.p,requestedReceipt.section==="print"?"receipt":requestedReceipt.section);
  },[requestedReceipt]);
  const receipt =
    current && payment
      ? [
          payment.cancelledAt ? "وصل ملغى" : "وصل استلام",
          title,
          "رقم الوصل " + receiptNumber(payment),
          "المبلغ " + money(payment.amount),
          payment.date + " " + (payment.time || ""),
          ...current.parts.map((a) => "القسط " + a.n + " · " + money(a.amount)),
          "طريقة التسديد " + (payment.method || "—"),
          "مستلم المبلغ " + (payment.receivedBy || "—"),
          "الرصيد بعد العملية " + money(current.after),
          payment.notes,
        ]
          .filter(Boolean)
          .join("\n")
      : "";
  async function output(kind: string) {
    try {
      if (kind === "print") await printElement("master-receipt", { title: "وصل استلام" });
      else if (kind === "share" && navigator.share)
        await navigator.share({ title: "وصل استلام", text: receipt });
      else {
        await navigator.clipboard.writeText(receipt);
        setNotice(kind === "share" ? "المشاركة غير متاحة. نُسخت التفاصيل للمشاركة." : "تم نسخ التفاصيل");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setNotice("تعذّرت العملية على هذا الجهاز. افتح الوصل لنسخ النص.");
    }
  }
  useEffect(()=>{
    if(requestedReceipt?.section!=="print"||printedRequest.current===requestedReceipt||id!==requestedReceipt.id||view!=="receipt"||!payment||payment.cancelledAt)return;
    printedRequest.current=requestedReceipt;
    void output("print");
  },[requestedReceipt,id,view,payment]);
  function save() {
    if (!payment || disabled || payment.cancelledAt) return;
    const amount = Number(edit.amount);
    if(payment.directCash && amount!==payment.amount){setNotice("مبلغ التسديد الكامل ثابت. ألغِ التسديد لتصحيح المبلغ.");return;}
    const target = plans.find((r) => r.id === payment.installmentId);
    const max = payment.amount + Math.min(summary.balance, target?.remaining ?? summary.balance);
    if (
      !edit.date ||
      !(amount > 0) ||
      Math.round(amount * 100) / 100 !== amount ||
      Math.round(amount * 100) > Math.round(max * 100)
    ) {
      setNotice("تحقق من التاريخ والمبلغ. الحد الأعلى " + money(max));
      return;
    }
    const next: Payment = { ...payment, ...edit, amount };
    if(edit.date!==payment.date)delete next.ledgerDateUnknown;
    if (amount !== payment.amount && payment.installmentAllocations) {
      delete next.installmentAllocations;
      delete next.installmentId;
    }
    const updated = pinned.map((p) => (p.id === id ? next : p));
    onUpdate(agreement ? pinPayments(agreement, updated) : updated);
    dialog.current?.close();
  }
  const cards = [
    ["صافي الفاتورة", money(summary.net), "bg-blue-50 text-blue-900"],
    ["المسدّد مع المقدمة", money(summary.paid), "bg-emerald-50 text-emerald-900"],
    [
      summary.balance < 0 ? "زيادة بالتسديد" : "المتبقي",
      money(Math.abs(summary.balance)),
      "bg-rose-50 text-rose-900",
    ],
    ["عدد التسديدات", summary.receipts, "bg-violet-50 text-violet-900"],
  ];
  return (
    <div className={actionsOnly?"contents":"min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-2 text-sm text-slate-800 sm:p-4"}>
      {!actionsOnly&&<>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {cards.map(([name, value, color]) => (
          <div key={name} className={"rounded-xl p-2.5 " + color}>
            <div className="text-xs">{name}</div>
            <strong className="mt-1 block text-sm sm:text-base">{value}</strong>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-xs font-bold">
        <span>نسبة التسديد</span>
        <bdi>{ratio}%</bdi>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: ratio + "%" }} />
      </div>
      {selected >= 0 && (
        <div className="flex justify-between rounded-lg bg-indigo-50 p-2 text-indigo-800">
          <b>
            تسديدات القسط {selected + 1} · {money(plans[selected].allocated / 100)}
          </b>
          <button type="button" onClick={clearFilter}>
            عرض الكل
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {selected < 0 && (
          <button
            type="button"
            className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2.5 text-xs font-bold text-white disabled:opacity-50"
            disabled={disabled || summary.balance <= 0}
            onClick={onPay}
          >
            <Plus size={16} />
            {fixed ? "إضافة تسديد عام" : "إضافة تسديد"}
          </button>
        )}
        {(
          [
            ["بحث", Search],
            ["الفرز والتصفية", SlidersHorizontal],
            ["تخصيص الأعمدة", Columns3],
          ] as const
        ).map(([name, Icon]) => (
          <button
            type="button"
            key={name}
            className={tool + (panel === name ? " !bg-indigo-100" : "")}
            title={name}
            aria-label={name}
            onClick={() => setPanel(panel === name ? "" : name)}
          >
            <Icon size={17} />
          </button>
        ))}
        <button
          type="button"
          className={tool}
          aria-label="طباعة السجل"
          title="طباعة السجل"
          onClick={() => printElement("master-receipt-list", { title: "سجل التسديدات" })}
        >
          <Printer size={17} />
        </button>
      </div>
      {panel === "بحث" && (
        <input
          className={field}
          placeholder="بحث برقم الوصل أو المبلغ أو التفاصيل"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {panel === "الفرز والتصفية" && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label>
            الترتيب
            <select className={field} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="old">الأقدم أولاً</option>
              <option value="new">الأحدث أولاً</option>
              <option value="high">الأعلى مبلغاً</option>
              <option value="low">الأقل مبلغاً</option>
            </select>
          </label>
          <label>
            الحالة
            <select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">الكل</option>
              <option value="active">مسجّلة</option>
              <option value="void">ملغاة</option>
            </select>
          </label>
          <label>
            من
            <input className={field} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            إلى
            <input className={field} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      )}
      {panel === "تخصيص الأعمدة" && (
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2">
          {available.map((i) => (
            <label key={i} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={shown.includes(i)}
                disabled={shown.length === 1 && shown.includes(i)}
                onChange={() => {
                  const next = shown.includes(i) ? shown.filter((j) => j !== i) : [...shown, i];
                  if (!next.some((j) => j !== 4)) return;
                  setShown(next);
                  try {
                    localStorage.setItem(key, JSON.stringify(next));
                  } catch {}
                }}
              />
              {labels[i]}
            </label>
          ))}
        </div>
      )}
      {(query || status || from || to) && (
        <button
          type="button"
          className="text-indigo-700"
          onClick={() => {
            setQuery("");
            setFrom("");
            setTo("");
            setStatus("");
          }}
        >
          مسح التصفية · {results.length} نتيجة
        </button>
      )}
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <div id="master-receipt-list" dir="rtl">
          <h3 className="hidden print:block">
            سجل التسديدات بالدينار العراقي · {title} {selected >= 0 ? "· القسط " + (selected + 1) : ""}
          </h3>
          <table
            className="w-full border-collapse whitespace-nowrap text-center text-xs print:whitespace-normal print:text-[9px]"
            aria-label="سجل التسديدات"
          >
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                {visible.map((i) => (
                  <th key={i} className="px-1.5 py-3 sm:px-3">
                    {labels[i]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.map(({ p, cells, parts }) => (
                <tr
                  key={p.id}
                  tabIndex={0}
                  aria-haspopup="dialog"
                  className={
                    "cursor-pointer select-none border-t border-slate-100 hover:bg-indigo-50 " +
                    (p.cancelledAt ? "bg-rose-50 text-rose-700" : "")
                  }
                  style={{ WebkitTouchCallout: "none" }}
                  onPointerDown={(e) => {
                    stop();
                    if (e.isPrimary && !e.button) hold.current = setTimeout(() => open(p), 550);
                  }}
                  onPointerCancel={stop}
                  onPointerLeave={stop}
                  onPointerUp={stop}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    open(p);
                  }}
                  onClick={() => open(p)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      open(p);
                    }
                  }}
                >
                  {visible.map((i) => (
                    <td
                      key={i}
                      className={
                        "px-1.5 py-3 sm:px-3 print:p-1 " +
                        (i === 5 && !p.cancelledAt ? "font-bold text-emerald-700" : "")
                      }
                    >
                      <bdi>{cells[i] || "—"}</bdi>
                      {i === visible[0] && p.cancelledAt && !visible.includes(11) && " (ملغاة)"}
                      {i === 5 && selected >= 0 && parts.length > 1 && (
                        <small className="block">للقسط {money(paymentPortion(p, filter))}</small>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!results.length && <p className="p-4 text-center text-slate-500">لا توجد تسديدات للعرض</p>}
        </div>
      </div>
      <p className="text-xs text-slate-500">
        المبالغ بالدينار العراقي. اضغط على أي تسديد لعرض الوصل والإجراءات. الأرصدة حسب تاريخ التسديد قبل
        التصفية.
      </p>
      </>}
      <dialog
        dir="rtl"
        ref={dialog}
        aria-label="إجراءات التسديد"
        className="m-auto max-h-[88dvh] w-[95vw] max-w-md overflow-y-auto rounded-3xl p-4 text-right text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/30"
      >
        {payment && current && (
          <>
            <div className="mb-2 flex items-center justify-between gap-2 border-b pb-3">
              <div className="break-all">
                <p className="text-xs text-slate-500">
                  وصل رقم <bdi>{receiptNumber(payment)}</bdi>
                </p>
                <strong>
                  {money(payment.amount)} {payment.cancelledAt && "· ملغاة"}
                </strong>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                className="p-2"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            <div className={view === "receipt" ? "" : "hidden"}>
              <div
                id="master-receipt"
                dir="rtl"
                className="whitespace-pre-line break-words rounded-xl border p-4 text-center leading-8"
              >
                {receipt}
              </div>
            </div>
            {view === "receipt" && <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={tool+" flex items-center gap-2"} onClick={()=>output("print")}><Printer size={16}/>طباعة الوصل</button>
              <button type="button" className={tool+" flex items-center gap-2"} onClick={()=>output("share")}><Share2 size={16}/>مشاركة الوصل</button>
            </div>}
            {view === "actions" && (
              <>
                <button type="button" className={action} onClick={() => setView("details")}>
                  <Eye className="text-indigo-600" />
                  عرض تفاصيل التسديد
                </button>
                {!payment.cancelledAt && (
                  <button
                    type="button"
                    disabled={disabled}
                    className={action}
                    onClick={() => setView("edit")}
                  >
                    <Pencil className="text-blue-600" />
                    تعديل التسديد
                  </button>
                )}
                {ledgerRows&&!payment.cancelledAt&&<button type="button" className={action} disabled={disabled} onClick={()=>setView("position")}>
                  <SlidersHorizontal className="text-teal-600"/>موضع التسديد في الكشف
                </button>}
                <button type="button" className={action} onClick={() => setView("receipt")}>
                  <Receipt className="text-teal-600" />
                  عرض وصل الاستلام
                </button>
                <button type="button" className={action} onClick={() => output("print")}>
                  <Printer className="text-sky-700" />
                  طباعة الوصل
                </button>
                <button type="button" className={action} onClick={() => output("share")}>
                  <Share2 className="text-emerald-600" />
                  مشاركة الوصل
                </button>
                <button type="button" className={action} onClick={() => output("copy")}>
                  <Copy className="text-amber-600" />
                  نسخ التفاصيل
                </button>
                <button type="button" className={action} onClick={() => setView("log")}>
                  <History className="text-purple-600" />
                  سجل تعديلات التسديد
                </button>
                {!payment.cancelledAt && (
                  <button
                    type="button"
                    disabled={disabled}
                    className={action + " text-rose-700"}
                    onClick={() => setView("cancel")}
                  >
                    <Ban />
                    إلغاء التسديد
                  </button>
                )}
              </>
            )}
            {view==="position"&&ledgerRows&&<div className="space-y-3 py-2">
              <h4 className="font-bold text-slate-900">موضع التسديد في الكشف</h4>
              <p className="rounded-xl bg-blue-50 p-3 text-xs text-blue-900">حدّد آخر بضاعة أخذها العميل قبل هذا التسديد. هذا يعدّل ترتيب العرض والطباعة فقط، ولا يغيّر مبلغ التسديد أو تاريخه أو المخزون.</p>
              <label className="block space-y-1">ضع التسديد<select className={field} value={position} onChange={e=>setPosition(e.target.value)}>
                <option value="auto">حسب التاريخ إذا كان الموضع مؤكداً</option>
                <option value="start">قبل أول بند</option>
                {ledgerRows.filter(r=>!r.isSeparator).map((r,i)=><option key={r.id} value={"row:"+r.id}>بعد البند {i+1}: {r.details||"بدون بيان"}</option>)}
                {position.startsWith("row:")&&!ledgerRows.some(r=>"row:"+r.id===position)&&<option value={position} disabled>الموضع القديم لم يعد موجوداً</option>}
              </select></label>
              <button type="button" disabled={disabled||position.startsWith("row:")&&!ledgerRows.some(r=>!r.isSeparator&&"row:"+r.id===position)} className="w-full rounded-xl bg-indigo-700 p-3 font-bold text-white" onClick={()=>{
                const next=pinned.map(p=>{
                  if(p.id!==payment.id)return p;
                  const copy={...p};
                  if(position==="auto")delete copy.ledgerAfterRowId;else copy.ledgerAfterRowId=position==="start"?null:position.slice(4);
                  return copy
                });
                onUpdate(next);dialog.current?.close();
              }}>تطبيق الموضع</button>
              <p className="text-xs text-slate-500">اضغط حفظ التغييرات بعد تطبيق الموضع لتثبيته.</p>
            </div>}
            {view === "details" && (freeDetails&&onReceiptFiles?
              <FreeSettlementPaymentCard row={current} disabled={disabled||!!payment.cancelledAt}
                onNote={(id,note)=>{if(!disabled&&!payment.cancelledAt)onUpdate(pinned.map(p=>p.id===id?{...p,notes:note}:p))}}
                onFiles={onReceiptFiles}/>
              :<dl>
                {current.cells.map((value, i) => (
                  <div key={i} className="flex justify-between gap-3 border-b p-2">
                    <dt>{labels[i]}</dt>
                    <dd className="min-w-0 break-words font-bold">
                      <bdi>{value || "—"}</bdi>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {view === "log" && (
              <div className="space-y-2">
                <p>تسجيل التسديد · {payment.recordedAt ? stamp(payment.recordedAt) : payment.date}</p>
                {payment.revisions?.map((r, i) => (
                  <div key={i} className="rounded-lg bg-slate-50 p-3">
                    <bdi>{stamp(r.at)}</bdi>
                    <p>قبل التعديل · {r.before}</p>
                    <p>بعد التعديل · {r.after}</p>
                  </div>
                ))}
                {payment.cancelledAt && (
                  <p className="text-rose-700">إلغاء التسديد · {stamp(payment.cancelledAt)}</p>
                )}
                <p className="text-xs text-slate-500">تظهر التعديلات المسجلة منذ تفعيل السجل.</p>
              </div>
            )}
            {view === "edit" && (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["amount", "المبلغ", "number"],
                    ["date", "التاريخ", "date"],
                    ["time", "الوقت", "time"],
                    ["method", "الطريقة", "text"],
                    ["receivedBy", "المستلم", "text"],
                    ["notes", "الملاحظات", "text"],
                  ] as const
                ).map(([k, label, type]) => (
                  <label key={k} className="min-w-0">
                    {label}
                    <input
                      className={field}
                      type={type}
                      readOnly={k==="amount"&&!!payment.directCash}
                      step={k === "amount" ? "0.01" : undefined}
                      value={edit[k]}
                      onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
                    />
                  </label>
                ))}
                {payment.installmentAllocations && (
                  <p className="col-span-2">تغيير مبلغ الدفعة العامة يعيد احتسابها من أقدم استحقاق متاح.</p>
                )}
                <button
                  type="button"
                  className="col-span-2 rounded-xl bg-blue-600 p-3 font-bold text-white"
                  onClick={save}
                >
                  تطبيق التعديل
                </button>
              </div>
            )}
            {view === "cancel" && (
              <div className="space-y-3">
                <p>{title}</p>
                <p>{describe(payment)}</p>
                <p>
                  هل تريد إلغاء كامل هذه الدفعة من الفاتورة وكل الأقساط المرتبطة بها؟ سيبقى الوصل في السجل
                  بحالة ملغاة.
                </p>
                <button
                  type="button"
                  className="w-full rounded-xl bg-rose-700 p-3 font-bold text-white disabled:opacity-50"
                  disabled={disabled||!!payment.cancelledAt}
                  onClick={() => {
                    if(disabled||payment.cancelledAt)return;
                    dialog.current?.close();
                    onUpdate(pinned.filter((p) => p.id !== id));
                  }}
                >
                  تأكيد إلغاء التسديد
                </button>
              </div>
            )}
            {notice && (
              <p role="status" className="p-2 text-indigo-700">
                {notice}
              </p>
            )}
            {view !== "actions" && (
              <button
                type="button"
                className={action}
                onClick={() => {
                  setNotice("");
                  setView("actions");
                }}
              >
                رجوع
              </button>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
