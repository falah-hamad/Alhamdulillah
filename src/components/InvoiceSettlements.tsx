import { Printer, Download } from "lucide-react";
import { printElement, exportElementToPDF } from "../utils/printUtils";
import { ReceiptLedger } from "./ReceiptLedger";
import { money } from "../lib/receiptHistory";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
  priorCredit?:number;
  cash: boolean;
  cashWarning: string;
  saving: boolean;
  dirty:boolean; usingSavedTotal:boolean; onSave:()=>void; onCancel:()=>void;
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
  onPay: (id?:string,remaining?:number) => void;
  dueOptions:ReactNode;receiptDate:string;onReceiptDate:(date:string)=>void;
  method?:string; cashDate?:string; paymentOptions?:ReactNode;
  onMethod:(v:string)=>void;onCashDate:(v:string)=>void;
  onUpdate: (payments: Payment[]) => void;
  children: (history: (id: string) => void) => ReactNode;
};

export function InvoiceSettlements({
  title,dueOptions,receiptDate,onReceiptDate,priorCredit=0,method,cashDate,paymentOptions,onMethod,onCashDate,
  cash, cashWarning, saving, dirty, usingSavedTotal, onSave, onCancel, freeMode,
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
  const [target, setTarget] = useState<"cash" | "free" | "scheduled">("free");
  const fixed = (!!agreement && !freeMode) || editing;
  const [tab, setTab] = useState("");
  const [filter, setFilter] = useState("");

  const recorded = settlementSummary(total, discount, payments, agreement);
  recorded.paid+=priorCredit;recorded.balance=(cents(recorded.balance)-cents(priorCredit))/100;
  const pending = cash && !cashWarning && recorded.balance !== 0;
  const summary = pending ? { ...recorded, paid: recorded.net, balance: 0 } : recorded;
  const saleLabel = cash ? "البيع النقدي" : fixed ? "البيع بالتقسيط" : "البيع الآجل";
  const due=agreement?visibleInstallments(allocateInstallmentPayments(agreement,payments.filter(p=>!p.cancelledAt))).filter(r=>r.remaining>0):[];
  const next=due[0];
  const tabs = [
    ...(cash?[["full","تسديد كامل"]]:fixed?[["pay","تسديد قسط"],["schedule","جدول الأقساط"]]:[["add","إضافة تسديد"]]),
    ["method","طريقة الدفع"],
    ["date","تاريخ التسديد"],
    ...(!cash?[["due","تاريخ الاستحقاق"]]:[]),
    ["history","سجل التسديدات"],
    ...(fixed?[["manage","إدارة التقسيط"]]:[]),
    ["summary","ملخص الفاتورة"]
  ];
  const active=tabs.some(([id])=>id===tab)?tab:tabs[0][0];
  const strip=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const bar=strip.current;
    const button=bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if(!bar||!button)return;
    const box=bar.getBoundingClientRect(),edge=button.getBoundingClientRect();
    if(edge.left<box.left)bar.scrollLeft+=edge.left-box.left;
    else if(edge.right>box.right)bar.scrollLeft+=edge.right-box.right;
  },[active]);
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
  const mode=cash?"cash":fixed?"scheduled":"free";
  const labels={cash:"البيع النقدي",free:"البيع الآجل",scheduled:"البيع بالتقسيط"};
  const main="w-full rounded-xl bg-blue-600 p-3 text-base font-bold text-white disabled:opacity-50";
  function requestMode(value:typeof target){
    setTarget(value);
    modeDialog.current?.showModal();
  }
  return (
    <fieldset disabled={saving} dir="rtl" className="min-w-0 space-y-4 text-sm text-slate-900">
      <div className="grid grid-cols-3 divide-x divide-x-reverse rounded-xl bg-slate-50 py-4 text-center font-bold">
        {([["الإجمالي",recorded.net,"text-slate-900"],["المسدّد",recorded.paid,"text-emerald-700"],[recorded.balance<0?"زيادة":"المتبقي",Math.abs(recorded.balance),"text-red-600"]] as const).map(([label,n,color])=>
        <div key={label} className="min-w-0 px-1">{label}<bdi className={"mt-1 block break-words text-xs sm:text-lg "+color}>{money(n)}</bdi></div>)}
      </div>
      <label className="block font-bold">نوع البيع
        <select aria-label="نوع البيع" value={mode} disabled={saving||editing} onChange={e=>requestMode(e.target.value as typeof target)}
          className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-base">
          {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <dialog ref={modeDialog} dir="rtl" aria-label="تغيير نوع البيع" className="m-auto w-[92vw] max-w-sm space-y-4 rounded-2xl p-5 text-start shadow-xl backdrop:bg-slate-900/30">
        <h4 className="text-base font-bold">التحويل إلى {labels[target]}؟</h4>
        <p>المسدّد محفوظ {money(recorded.paid)}. المتبقي {money(recorded.balance)}.</p>
        {agreement&&target!=="scheduled"&&<p>سيُغلق الجدول وتبقى المقدمة والدفعات في السجل.</p>}
        {editing&&<p>ستُلغى تعديلات الجدول غير المطبّقة.</p>}
        {target==="cash"&&<p>{cashWarning||"عند الحفظ يُسجّل المتبقي فقط ويصبح الرصيد صفراً."}</p>}
        {cash&&<p>للتراجع عن دفعة، اخترها من سجل التسديدات بعد التحويل.</p>}
        {target==="scheduled"&&recorded.balance<=0&&<p>لا يوجد مبلغ للتقسيط. راجع سجل التسديدات أولاً.</p>}
        <div className="flex gap-2">
          <button type="button" className={main} disabled={(target==="cash"&&!!cashWarning)||(target==="scheduled"&&recorded.balance<=0)} onClick={()=>{
            modeDialog.current?.close();
            if(target!=="scheduled"||agreement)onMode(target);
            onEdit(target==="scheduled"&&!agreement);
            navigate(target==="scheduled"?"schedule":"");
          }}>تأكيد الانتقال</button>
          <button type="button" className="rounded-xl border px-4" onClick={()=>modeDialog.current?.close()}>إلغاء</button>
        </div>
      </dialog>
      <div ref={strip} role="tablist" aria-label="خيارات التسديد" dir="rtl"
        className="flex w-full min-w-0 overflow-x-auto border-b border-slate-200 bg-white [scrollbar-width:none]">
        {tabs.map(([id,label],index)=><button type="button" key={id} role="tab" aria-selected={active===id}
          tabIndex={active===id?0:-1}
          onKeyDown={e=>{
            const i=e.key==="ArrowLeft"?(index+1)%tabs.length:e.key==="ArrowRight"?(index+tabs.length-1)%tabs.length:e.key==="Home"?0:e.key==="End"?tabs.length-1:-1;
            if(i<0)return;
            e.preventDefault();navigate(tabs[i][0]);
            strip.current?.querySelectorAll("button")[i]?.focus();
          }}
          onClick={()=>navigate(id)}
          className={"relative shrink-0 whitespace-nowrap border-b-[3px] px-3 py-3 font-bold "+(active===id?"border-blue-600 text-blue-700":"border-transparent text-slate-700")}>
          {index>0&&<span aria-hidden="true" className="absolute right-0 top-1/4 h-1/2 border-r border-slate-200"/>}{label}
        </button>)}
      </div>
      {usingSavedTotal&&<p className="text-sm text-amber-800">التسديد على صافي الفاتورة المحفوظ قبل تعديلاتك الحالية.</p>}
      {editing ? active!=="schedule"&&<button type="button" className={main} onClick={()=>navigate("schedule")}>العودة لحفظ أو إلغاء تعديل الأقساط</button> :
        <div className="flex gap-2 text-sm font-bold">
          <button type="button" disabled={saving||(!dirty&&!pending)} onClick={onSave}
            className="flex-1 rounded-xl bg-emerald-600 py-3 text-white disabled:opacity-50">حفظ التسديد</button>
          <button type="button" disabled={saving} onClick={onCancel}
            className="flex-1 rounded-xl border border-rose-200 bg-white py-3 text-rose-700">إلغاء التغييرات</button>
        </div>}
      {active==="method"&&(cash?
        <label className="flex items-center justify-between">طريقة الدفع<select disabled={!pending} className="w-1/2 rounded-lg border bg-white p-2" value={method||"نقداً"} onChange={e=>onMethod(e.target.value)}><option>نقداً</option><option>تحويل</option><option>بطاقة</option></select></label>:paymentOptions)}
      {active==="date"&&<label className="flex items-center justify-between">تاريخ التسديد
        <input type="date" className="min-w-0 rounded-lg border p-2" disabled={cash&&!pending}
          value={cash?cashDate||payments.find(p=>p.directCash&&!p.cancelledAt)?.date||new Date().toLocaleDateString("sv-SE"):receiptDate}
          onChange={e=>cash?onCashDate(e.target.value):onReceiptDate(e.target.value)}/>
      </label>}
      {active==="due"&&<div className="space-y-3">{dueOptions}
        {fixed&&due.map(row=><div key={row.id} className="flex justify-between border-b py-2"><bdi>{row.dueDate}</bdi><bdi>{money(row.remaining)}</bdi></div>)}
      </div>}
      {active==="full"&&(cashWarning?<p role="alert">{cashWarning}</p>:pending?<div className="space-y-3 rounded-xl bg-blue-50 p-3">
        <p className="text-center font-bold">تسديد كامل المتبقي <bdi>{money(recorded.balance)}</bdi></p>
        <p className="flex justify-between"><span>{method||"نقداً"}</span><bdi>{cashDate||new Date().toLocaleDateString("sv-SE")}</bdi></p>
        <p>المتبقي بعد التسديد 0 د.ع</p>

      </div>:<p className="text-emerald-700">تم تسديد كامل الفاتورة</p>)}
      {active==="pay"&&(editing?<button type="button" className={main} onClick={()=>navigate("schedule")}>أكمل إعداد جدول الأقساط</button>:next?<div className="space-y-3">
        <div className="flex flex-wrap justify-between gap-2 font-bold"><span>القسط القادم</span><bdi>{money(next.remaining)}</bdi><bdi>{next.dueDate}</bdi><span>الأقساط المتبقية {due.length}</span></div>
        <button type="button" className={main} disabled={disabled||saving} onClick={()=>onPay(next.id,next.remaining)}>تسديد القسط القادم</button>
      </div>:<p>لا توجد أقساط مستحقة</p>)}
      {active==="add"&&<button type="button" className={main} disabled={disabled||saving||recorded.balance<=0} onClick={()=>onPay()}>＋ إضافة تسديد</button>}
      {active==="manage"&&fixed&&<div className="space-y-2">
        <button type="button" className={main} onClick={()=>{onEdit(true);navigate("schedule")}}>تعديل اتفاقية التقسيط</button>
        <button type="button" className="w-full p-2 text-red-700" onClick={()=>requestMode("free")}>إلغاء التقسيط والتحويل إلى آجل</button>
      </div>}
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
          onPay={()=>onPay()}
          onUpdate={onUpdate}
          disabled={disabled || editing || saving || pending}
        />
      )}

    </fieldset>
  );
}
