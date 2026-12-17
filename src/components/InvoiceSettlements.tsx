import { Printer, Download } from "lucide-react";
import { printElement, exportElementToPDF } from "../utils/printUtils";
import { ReceiptLedger } from "./ReceiptLedger";
import { money } from "../lib/receiptHistory";
import { useRef, useState, type ReactNode } from "react";
import type {
  AccountingInvoiceInstallmentAgreement as Agreement,
  AccountingInvoicePaymentEntry as Payment,
} from "../types";
import { allocateInstallmentPayments, visibleInstallments } from "./AccountingInstallmentSchedule";

const cents = (amount: number) => Math.round(amount * 100);
export function settlementSummary(
  total: number,
  discount: number,
  payments: Payment[],
  agreement?: Agreement,
) {
  payments = payments.filter(payment => !payment.cancelledAt);
  const rows = agreement ? visibleInstallments(allocateInstallmentPayments(agreement, payments)) : [];
  const paid = payments.reduce((sum, p) => sum + cents(p.amount), cents(agreement?.downPayment ?? 0));
  const net = cents(total - discount);
  return {
    net: net / 100,
    paid: paid / 100,
    balance: (net - paid) / 100,
    receipts: payments.length,
    count: rows.length,
    full: rows.filter((r) => !r.remaining).length,
    partial: rows.filter((r) => r.remaining && r.allocated).length,
    unpaid: rows.filter((r) => r.remaining && !r.allocated).length,
  };
}

export function invoiceSummaryRows(total: number, discount: number, summary: ReturnType<typeof settlementSummary>, referenceTotal = 0) {
  return [
    ["المجموع الكلي", referenceTotal ? summary.net : total],
    ["الخصم", discount],
    ["الصافي بعد الخصم", (cents(summary.net) - cents(referenceTotal)) / 100],
    ["المسدّد", summary.paid],
    [summary.balance < 0 ? "زيادة في التسديد" : "المتبقي", Math.abs(summary.balance)],
  ] as const;
}

type Props = {
  title: string;
  cash: boolean;
  cashWarning: string;
  saving: boolean;
  saveCash: () => void;
  freeMode: boolean;
  cancelled: Payment[];
  onMode: (mode: "cash" | "free" | "scheduled") => void;
  agreement?: Agreement;
  payments: Payment[];
  referenceTotal: number;
  total: number;
  discount: number;
  editing: boolean;
  disabled: boolean;
  onEdit: (open: boolean) => void;
  onPay: () => void;
  onUpdate: (payments: Payment[]) => void;
  children: (history: (id: string) => void) => ReactNode;
};

export function InvoiceSettlements({
  title,
  cash, cashWarning, saving, saveCash, freeMode,
  cancelled,
  onMode,
  agreement,
  payments,
  total,
  referenceTotal,
  discount,
  editing,
  disabled,
  onEdit,
  onPay,
  onUpdate,
  children,
}: Props) {
  const modeDialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<"free" | "scheduled">("free");
  const fixed = (!!agreement && !freeMode) || editing;
  const [tab, setTab] = useState(cash ? "summary" : "schedule");
  const [filter, setFilter] = useState("");
  const active = !fixed && tab === "schedule" ? "history" : tab;
  const recorded = settlementSummary(total, discount, payments, agreement);
  const pending = cash && !cashWarning && recorded.balance !== 0;
  const summary = pending ? { ...recorded, paid: recorded.net, balance: 0 } : recorded;
  const saleLabel = cash ? "البيع النقدي" : fixed ? "البيع بالتقسيط" : "البيع الآجل";
  const tabs = [
    ...(fixed ? [["schedule", "جدول الأقساط"]] : []),
    ["history", "سجل التسديدات"],
    ["summary", "ملخص الفاتورة"],
  ];
  const paper = useRef<HTMLElement>(null);
  const [output, setOutput] = useState<"print" | "pdf" | null>(null);
  const [outputError, setOutputError] = useState("");
  const lines = invoiceSummaryRows(total, discount, summary, referenceTotal);
  const amounts = referenceTotal ? [
    ["المجموع", (cents(total) - cents(referenceTotal)) / 100] as const,
    lines[1], lines[2], ["الأرصدة المدرجة", referenceTotal] as const,
    lines[0], lines[3], lines[4],
  ] : lines;
  async function issueSummary(kind: "print" | "pdf") {
    if (!paper.current || output) return;
    const name = "الملخص المالي للفاتورة - " + title;
    setOutput(kind);
    setOutputError("");
    try {
      if (kind === "print") await printElement(paper.current, { title: name });
      else await exportElementToPDF(paper.current, { filename: name });
    } catch {
      setOutputError(kind === "print" ? "تعذّرت طباعة الملخص. حاول مجدداً." : "تعذّر تنزيل الملف. يمكنك اختيار الحفظ من نافذة الطباعة.");
    } finally {
      setOutput(null);
    }
  }
  function navigate(next: string, id = "") {
    setTab(next);
    setFilter(id);
  }
  function switchMode(mode: "free" | "scheduled") {
    const schedule = mode === "scheduled";
    onMode(schedule && agreement ? "scheduled" : "free");
    onEdit(schedule && !agreement);
    navigate(schedule ? "schedule" : "history");
  }
  const style = (current: boolean) =>
    "rounded-lg px-1 py-2 font-bold " +
    (current ? "bg-indigo-700 text-white shadow-sm" : "text-slate-700 hover:bg-white");
  return (
    <section
      dir="rtl"
      className="min-w-0 space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-2 sm:p-4"
    >
      <h4 className="font-extrabold text-indigo-950">نوع البيع</h4>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-sm">
        {(["cash", "free", "scheduled"] as const).map((mode, i) => {
          const selected = mode === "cash" ? cash : mode === "scheduled" ? fixed : !cash && !fixed;
          return <button key={mode} type="button" aria-pressed={selected}
            disabled={saving || (mode === "cash" && !!cashWarning && !cash)}
            className={"rounded-lg px-1 py-3 font-bold disabled:opacity-50 " + (selected
              ? ["bg-emerald-700 text-white", "bg-blue-700 text-white", "bg-violet-700 text-white"][i]
              : "bg-white text-slate-700")}
            onClick={() => {
              if (selected) return;
              if (mode === "cash") {
                onEdit(false);
                onMode("cash");
                navigate("summary");
              } else if (agreement || (cash && payments.some(p => p.directCash))) {
                setTarget(mode);
                modeDialog.current?.showModal();
              } else {
                switchMode(mode);
              }
            }}>{["البيع النقدي", "البيع الآجل", "البيع بالتقسيط"][i]}</button>;
        })}
      </div>
      {cashWarning && <p role="status" className="text-xs text-amber-800">البيع النقدي غير متاح. {cashWarning}</p>}
      {pending && <button type="button" disabled={saving} onClick={saveCash}
        className="w-full rounded-xl bg-emerald-700 px-2 py-3 text-sm font-bold text-white disabled:opacity-60">
        {saving ? "جارٍ الحفظ…" : <>حفظ الفاتورة وتسديد <bdi>{money(recorded.net)}</bdi> نقداً</>}
      </button>}
      <dialog
        ref={modeDialog}
        dir="rtl"
        aria-label="تغيير طريقة التسديد"
        className="m-auto w-[92vw] max-w-sm space-y-4 rounded-2xl p-5 text-start text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/30"
      >
        <h4 className="text-base font-bold">الانتقال إلى {target === "free" ? "البيع الآجل" : "البيع بالتقسيط"}؟</h4>
        <p>{cash
          ? "عند الحفظ سيُلغى الوصل النقدي ويعود المبلغ مستحقاً. سيبقى الوصل في سجل التسديدات الملغاة."
          : target === "free"
            ? "يبقى جدول الأقساط محفوظاً. كل دفعة جديدة تغطّي أقدم قسط غير مكتمل أولاً. ستُغلق أي تعديلات لم تُطبّق على الجدول."
            : "سيظهر جدولك السابق مع جميع الدفعات المسجلة."}</p>
        <div className="flex gap-3">
          <button
            type="button"
            className="rounded-lg bg-indigo-700 px-4 py-2 font-bold text-white"
            onClick={() => {
              modeDialog.current?.close();
              switchMode(target);
            }}
          >
            تأكيد الانتقال
          </button>
          <button
            type="button"
            className="rounded-lg border px-4 py-2"
            onClick={() => modeDialog.current?.close()}
          >
            إلغاء
          </button>
        </div>
      </dialog>
      <p className="text-xs text-slate-600">
        {cash
          ? pending ? "عند الحفظ سيُسجّل كامل المبلغ نقداً في وصل واحد." : cashWarning ? "" : "تم تسديد كامل الفاتورة نقداً."
          : agreement
          ? fixed
            ? "اختر القسط من الجدول أو سجّل دفعة عامة من السجل."
            : "الجدول محفوظ. الدفعات الحرّة تغطّي أقدم الأقساط غير المكتملة أولاً."
          : editing
            ? "حدّد مبالغ الأقساط ومواعيدها ثم اضغط «تطبيق الجدول»."
            : "سجّل أي دفعة على الفاتورة بدون مواعيد محددة."}
      </p>
      <div className="grid auto-cols-fr grid-flow-col rounded-xl bg-slate-100 p-1 text-xs sm:text-sm">
        {tabs.map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={active === id}
            className={style(active === id)}
            onClick={() => navigate(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {fixed && (
        <div hidden={active !== "schedule"} className="space-y-3">
          {children((id) => navigate("history", id))}
        </div>
      )}
      {active === "summary" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-sm font-bold">
            <button type="button" disabled={!!output || pending || (cash && !!cashWarning)} onClick={() => issueSummary("print")}
              className="flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-white disabled:opacity-60">
              <Printer size={17} />{output === "print" ? "جارٍ التحضير" : "طباعة الملخص"}
            </button>
            <button type="button" disabled={!!output || pending || (cash && !!cashWarning)} onClick={() => issueSummary("pdf")}
              className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-4 py-2.5 text-indigo-800 disabled:opacity-60">
              <Download size={17} />{output === "pdf" ? "جارٍ التنزيل" : "تنزيل PDF"}
            </button>
          </div>
          {outputError && <p role="alert" className="text-sm text-rose-700">{outputError}</p>}
          <article ref={paper} dir="rtl" aria-label="الملخص المالي للفاتورة"
            className="mx-auto max-w-xl break-inside-avoid rounded-xl border border-slate-200 bg-white p-3 text-slate-900 sm:p-6">
            <header className="border-b-2 border-indigo-700 pb-4 text-center">
              <p className="text-sm font-bold text-emerald-700">{saleLabel}{pending && " · معاينة قبل الحفظ"}</p>
              <h3 className="text-lg font-extrabold text-indigo-950">الملخص المالي للفاتورة</h3>
              <p className="mt-1 break-words text-sm text-slate-600">{title}</p>
            </header>
            <table className="w-full border-collapse text-sm sm:text-base">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr><th className="p-2 text-right">البيان</th><th className="p-2 text-left">المبلغ</th></tr>
              </thead>
              <tbody>
                {amounts.map(([label, amount], index) => (
                  <tr key={label} className={index === amounts.length - 1
                    ? "border-t-2 border-indigo-700 bg-indigo-50 font-extrabold text-indigo-950"
                    : "border-t border-slate-200"}>
                    <th scope="row" className="px-2 py-3 text-right">{label}</th>
                    <td className="whitespace-nowrap px-2 py-3 text-left tabular-nums"><bdi>{money(amount)}</bdi></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        </div>
      )}
      {active === "history" && pending && <p className="text-sm">يعرض السجل الوصولات المحفوظة فقط. احفظ التغييرات لتحديثه.</p>}
      {active === "history" && (
        <ReceiptLedger
          title={title}
          agreement={agreement}
          fixed={fixed}
          payments={payments}
          cancelled={cancelled}
          filter={filter}
          clearFilter={() => navigate("history")}
          summary={recorded}
          onPay={onPay}
          onUpdate={onUpdate}
          disabled={disabled || editing || cash}
        />
      )}
      {!cash && <p className="text-xs text-slate-600">لتثبيت التغييرات اضغط «حفظ التغييرات» أعلى الفاتورة.</p>}
    </section>
  );
}
