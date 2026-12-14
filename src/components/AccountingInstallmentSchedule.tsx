import { Pencil, Trash2, Wallet, Coins, ChevronLeft, CalendarDays, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AccountingInvoiceInstallmentAgreement, AccountingInvoicePaymentEntry } from "../types";

const amountFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" });
const headers = ["القسط", "تاريخ الاستحقاق", "المستحق", "المسدّد لهذا القسط", "المتبقي عليه", "الحالة"];

const toMinorUnits = (amount: number) => Math.round(amount * 100);

export function allocateInstallmentPayments(
  agreement: AccountingInvoiceInstallmentAgreement,
  payments: AccountingInvoicePaymentEntry[],
) {
  const targeted = new Map(agreement.installments.map(item => [item.id, 0]));
  let unallocated = 0;
  for (const payment of payments) {
    const splits = payment.installmentAllocations ?? [{ installmentId: payment.installmentId, amount: payment.amount }];
    for (const split of splits) {
      const amount = toMinorUnits(split.amount);
      const allocated = split.installmentId ? targeted.get(split.installmentId) : undefined;
      if (allocated === undefined) unallocated += amount;
      else targeted.set(split.installmentId!, allocated + amount);
    }
  }

  const installments = [...agreement.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const item of installments) {
    unallocated += Math.max(0, (targeted.get(item.id) ?? 0) - toMinorUnits(item.amount));
  }

  return installments.map(item => {
    const due = toMinorUnits(item.amount);
    const direct = Math.min(due, targeted.get(item.id) ?? 0);
    const legacy = Math.min(due - direct, unallocated);
    unallocated -= legacy;
    return { ...item, allocated: direct + legacy, remaining: (due - direct - legacy) / 100 };
  });
}

// Split whole dinars when possible, assigning a one-unit rounding difference to the last rows.
export function splitInstallmentRemainder(amount: number, targets: { id: string }[]) {
  const additions = new Map<string, number>();
  if (!targets.length || amount <= 0) return additions;
  const total = toMinorUnits(amount);
  const unit = total % 100 === 0 ? 100 : 1;
  const share = Math.floor(total / unit / targets.length);
  const remainder = (total / unit) % targets.length;
  targets.forEach(({ id }, index) => {
    const extra = index >= targets.length - remainder ? 1 : 0;
    additions.set(id, (share + extra) * unit);
  });
  return additions;
}

export function changeInstallmentBalance(
  agreement: AccountingInvoiceInstallmentAgreement,
  payments: AccountingInvoicePaymentEntry[],
  adjustment: { action: "date"; installmentId: string; dueDate: string } | { action: "carry" | "distribute"; installmentId: string } | {
    action: "reschedule"; plan?: { amount: number; dueDate: string }[]; installmentId?: string; count: number; firstDate: string; frequency: "weekly" | "monthly"; id: string;
  },
) {
  const rows = visibleInstallments(allocateInstallmentPayments(agreement, payments));
  let installments = agreement.installments;
  if (adjustment.action === "date") {
    const source = rows.find(row => row.id === adjustment.installmentId);
    if (!source?.remaining || !adjustment.dueDate) return null;
    installments = installments.map(item => item.id === source.id ? { ...item, dueDate: adjustment.dueDate } : item);
    if (rows[0].id === source.id) {
      agreement = { ...agreement, firstDueDate: rows[1] && rows[1].dueDate < adjustment.dueDate ? rows[1].dueDate : adjustment.dueDate };
    }
  } else if (adjustment.action !== "reschedule") {
    const sourceIndex = rows.findIndex(row => row.id === adjustment.installmentId);
    const source = rows[sourceIndex];
    const following = rows.slice(sourceIndex + 1).filter(row => row.remaining > 0);
    if (!source?.allocated || !source.remaining || !following.length) return null;
    const targets = adjustment.action === "carry" ? following.slice(0, 1) : following;
    const additions = splitInstallmentRemainder(source.remaining, targets);
    installments = installments.map(item => {
      if (item.id === source.id) {
        return {
          ...item, amount: source.allocated / 100, balanceAction: adjustment.action,
          movedAmount: (toMinorUnits(item.movedAmount ?? 0) + toMinorUnits(source.remaining)) / 100,
        };
      }
      const extra = additions.get(item.id);
      return extra ? { ...item, amount: (toMinorUnits(item.amount) + extra) / 100 } : item;
    });
  } else {
    const selectedId = adjustment.installmentId;
    const selected = rows.find(row => row.id === selectedId);
    if (selectedId && !selected?.remaining) return null;
    const total = selected ? toMinorUnits(selected.remaining)
      : rows.reduce((sum, row) => sum + toMinorUnits(row.remaining), 0);
    const { count, firstDate, frequency, id } = adjustment;
    const first = new Date(firstDate + "T12:00:00");
    if (!Number.isInteger(count) || count < 1 || count > 60 || count > total ||
        !Number.isFinite(first.getTime()) || dateFormat.format(first) !== firstDate) return null;
    const unit = total % 100 === 0 && total >= count * 100 ? 100 : 1;
    const base = Math.floor(total / (count * unit)) * unit;
    const history = rows.map(({ allocated, remaining, ...item }) => remaining > 0 && (!selectedId || item.id === selectedId) ? {
      ...item, amount: allocated / 100, movedAmount: (toMinorUnits(item.movedAmount ?? 0) + toMinorUnits(remaining)) / 100,
      balanceAction: "reschedule" as const,
    } : item);
    if (adjustment.plan && (adjustment.plan.length !== count ||
        adjustment.plan.some(row => !row.dueDate || row.amount <= 0) ||
        adjustment.plan.reduce((sum, row) => sum + toMinorUnits(row.amount), 0) !== total)) return null;
    const renewed = Array.from({ length: count }, (_, index) => {
      if (adjustment.plan) return { ...adjustment.plan[index], id: id + "-" + (index + 1) };
      const due = new Date(first);
      if (frequency === "weekly") due.setDate(due.getDate() + index * 7);
      else {
        const day = first.getDate();
        due.setDate(1);
        due.setMonth(first.getMonth() + index);
        const end = new Date(due.getFullYear(), due.getMonth() + 1, 0).getDate();
        due.setDate(Math.min(day, end));
      }
      return { id: id + "-" + (index + 1), dueDate: dateFormat.format(due), amount: (index === count - 1 ? total - base * index : base) / 100 };
    });
    installments = [...history, ...renewed];
    agreement = selected
      ? { ...agreement, installmentCount: visibleInstallments(allocateInstallmentPayments({ ...agreement, installments }, payments)).length }
      : { ...agreement, installmentCount: count, firstDueDate: firstDate, frequency };
  }

  return { agreement: { ...agreement, installments }, payments: pinPayments(agreement, payments) };
}

// Preserve how older invoice-wide receipts were allocated before changing a row.
function pinPayments(agreement: AccountingInvoiceInstallmentAgreement, payments: AccountingInvoicePaymentEntry[]) {
  const rows = allocateInstallmentPayments(agreement, payments);
  const ids = new Set(rows.map(row => row.id));
  const alreadyPinned = payments.filter(payment => payment.installmentAllocations || (payment.installmentId && ids.has(payment.installmentId)));
  let preceding = allocateInstallmentPayments({ ...agreement, installments: rows }, alreadyPinned);
  return payments.map(payment => {
    if (alreadyPinned.includes(payment)) return payment;
    alreadyPinned.push(payment);
    const current = allocateInstallmentPayments({ ...agreement, installments: rows }, alreadyPinned);
    const allocations = current.flatMap((row, index) => {
      const amount = row.allocated - preceding[index].allocated;
      return amount > 0 ? [{ installmentId: row.id, amount: amount / 100 }] : [];
    });
    const assigned = allocations.reduce((sum, allocation) => sum + toMinorUnits(allocation.amount), 0);
    const excess = toMinorUnits(payment.amount) - assigned;
    if (excess > 0) allocations.push({ installmentId: "", amount: excess / 100 });
    preceding = current;
    return { ...payment, installmentAllocations: allocations };
  });

}

function paymentPortion(payment: AccountingInvoicePaymentEntry, installmentId: string) {
  if (!payment.installmentAllocations) return payment.installmentId === installmentId ? payment.amount : 0;
  return payment.installmentAllocations.find(split => split.installmentId === installmentId)?.amount ?? 0;
}

export function cancelInstallmentPayment(
  agreement: AccountingInvoiceInstallmentAgreement, payments: AccountingInvoicePaymentEntry[],
  installmentId: string, paymentId: string,
) {
  const pinned = pinPayments(agreement, payments);
  const receipt = pinned.find(entry => entry.id === paymentId);
  if (!receipt || paymentPortion(receipt, installmentId) <= 0) return null;
  return pinned.filter(entry => entry !== receipt);
}

export function correctInstallmentPayment(
  agreement: AccountingInvoiceInstallmentAgreement, payments: AccountingInvoicePaymentEntry[],
  installmentId: string, paymentId: string, amount: number,
) {
  const pinned = pinPayments(agreement, payments);
  const row = allocateInstallmentPayments(agreement, pinned).find(item => item.id === installmentId);
  const payment = pinned.find(entry => entry.id === paymentId);
  if (!row || !payment || !Number.isFinite(amount) || amount <= 0 || amount !== toMinorUnits(amount) / 100) return null;
  const previous = paymentPortion(payment, installmentId);
  const delta = toMinorUnits(amount) - toMinorUnits(previous);
  if (previous <= 0 || delta > toMinorUnits(row.remaining) || delta === 0) return null;
  const updated = pinned.map(entry => {
    if (entry !== payment) return entry;
    const corrected = { ...entry, amount: (toMinorUnits(entry.amount) + delta) / 100 };
    if (entry.installmentAllocations) {
      corrected.installmentAllocations = entry.installmentAllocations.map(split =>
        split.installmentId === installmentId ? { ...split, amount } : split);
    }
    return corrected;
  });
  const after = allocateInstallmentPayments(agreement, updated).find(item => item.id === installmentId);
  return after?.allocated === row.allocated + delta ? updated : null;
}

// Older agreements retain zero-value placeholders for replaced installments.
// Keep paid portions in sequence, even if the new plan starts on an earlier date.
export function visibleInstallments<T extends ReturnType<typeof allocateInstallmentPayments>[number]>(rows: T[]) {
  const generation = (id: string) => Number(/^rescheduled-(\d+)-/.exec(id)?.[1] ?? 0);
  return rows
    .filter(row => row.balanceAction !== "reschedule" || row.amount > 0)
    .sort((left, right) => generation(left.id) - generation(right.id) || left.dueDate.localeCompare(right.dueDate));
}

export function AccountingInstallmentSchedule({ agreement, payments, onPay, paymentDisabled, onBalanceChange, onReschedule, onDateChange, customerName, onPaymentChange }: {
  agreement: AccountingInvoiceInstallmentAgreement;
  payments: AccountingInvoicePaymentEntry[];
  onPay?: (id: string, remaining: number) => void;
  paymentDisabled?: boolean;
  customerName?: string;
  onPaymentChange?: (updated: AccountingInvoicePaymentEntry[], action: "correct" | "cancel") => void;
  onBalanceChange?: (updated: { agreement: AccountingInvoiceInstallmentAgreement; payments: AccountingInvoicePaymentEntry[] }) => void;
  onDateChange?: (id: string, date: string) => void;
  onReschedule?: () => void;
}) {
  const totalPayments = payments.reduce((total, payment) => total + toMinorUnits(payment.amount), 0);
  const today = dateFormat.format(new Date());
  const rows = visibleInstallments(allocateInstallmentPayments(agreement, payments)).map(item => {
    const paid = item.allocated / 100;
    const remaining = item.remaining;
    const overdue = item.dueDate < today;
    const status = remaining === 0 ? "مسدّد بالكامل" : paid > 0
      ? (overdue ? "مسدّد جزئياً ومتأخر" : "مسدّد جزئياً")
      : (overdue ? "متأخر" : "بانتظار التسديد");
    return { ...item, paid, status, isPartial: paid > 0 && remaining > 0 };
  });
  const totalPaid = toMinorUnits(agreement.downPayment) + totalPayments;
  const summary = [
    ["إجمالي البنود", agreement.invoiceTotal],
    ["الخصم", agreement.discountAmount],
    ["الصافي بعد الخصم", agreement.netTotal],
    ["الدفعة المقدمة", agreement.downPayment],
    ["المبلغ المقسط", agreement.financedAmount],
    ["إجمالي المسدّد للفاتورة", totalPaid / 100],
    ["المتبقي على الفاتورة", Math.max(0, toMinorUnits(agreement.netTotal) - totalPaid) / 100],
  ] as const;

  const dialog = useRef<HTMLDialogElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClick = useRef(false);
  const [selectedId, setSelectedId] = useState("");
  const [correction, setCorrection] = useState<{ id: string; amount: string; cancel?: boolean } | null>(null);
  const [splitDate, setSplitDate] = useState("");
  const [choice, setChoice] = useState<"keep" | "carry" | "distribute" | "split" | null>(null);
  const lastDue = rows.reduce((last, row) => row.dueDate > last ? row.dueDate : last, "");
  const [newDate, setNewDate] = useState("");
  const selectedIndex = rows.findIndex(row => row.id === selectedId);
  const selected = rows[selectedIndex];
  const receipts = selected?.paid ? pinPayments(agreement, payments)
    .map(entry => ({ entry, portion: paymentPortion(entry, selectedId) }))
    .filter(receipt => receipt.portion > 0) : [];
  const receipt = receipts.find(item => item.entry.id === correction?.id);
  const cancellation = correction?.cancel && receipt && !paymentDisabled
    ? cancelInstallmentPayment(agreement, payments, selectedId, receipt.entry.id) : null;
  const revised = correction && !correction.cancel && receipt && selected && !paymentDisabled
    ? correctInstallmentPayment(agreement, payments, selectedId, correction.id, Number(correction.amount)) : null;
  const following = rows.slice(selectedIndex + 1).filter(row => row.remaining > 0);
  const targets = choice === "carry" ? following.slice(0, 1) : choice === "distribute" ? following : [];
  const additions = selected && targets.length ? splitInstallmentRemainder(selected.remaining, targets) : null;
  const canApply = selected?.isPartial && !paymentDisabled && (choice === "keep" ||
    (choice === "split" ? splitDate > lastDue : targets.length > 0));
  const applyBalance = () => {
    if (!canApply || !selected || !choice || !onBalanceChange) return;
    if (choice !== "keep") {
      const result = changeInstallmentBalance(agreement, payments, choice === "split" ? {
        action: "reschedule", installmentId: selected.id, count: 1, firstDate: splitDate,
        frequency: "monthly", id: "rescheduled-" + Date.now(),
      } : { action: choice, installmentId: selected.id });
      if (!result) return;
      onBalanceChange(result);
    }
    dialog.current?.close();
  };
  const returnToActions = () => { setChoice(null); setSplitDate(""); };
  useEffect(() => {
    if (dialog.current?.open) {
      dialog.current.scrollTop = 0;
      dialog.current.querySelector<HTMLElement>(choice ? "input:checked" : "[data-balance]")?.focus({ preventScroll: true });
    }
  }, [!!choice]);
  const stopHold = () => {
    if (hold.current !== null) clearTimeout(hold.current);
    hold.current = null;
  };
  useEffect(() => stopHold, []);
  const openActions = (row: typeof rows[number]) => {
    stopHold();
    setCorrection(null);
    setSplitDate("");
    setChoice(null);
    setSelectedId(row.id);
    setNewDate(row.dueDate);
    dialog.current?.showModal();
  };
  const actionStyle = "w-full flex items-center gap-2 px-4 py-3 text-start text-sm font-bold rounded-xl hover:bg-slate-100 text-slate-700 [&>svg]:size-5 [&>svg]:shrink-0";
  const outstandingCount = rows.filter(row => row.remaining > 0).length;
  return (
    <div className="space-y-4 rounded-xl border border-indigo-100 bg-white p-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5 className="font-extrabold text-slate-800">جدول الأقساط الحالي</h5>
          <p className="text-xs text-slate-600">الأقساط المتبقية للتسديد: {outstandingCount}</p>
        </div>
        {onReschedule && outstandingCount > 0 && (
          <button type="button" disabled={paymentDisabled} onClick={onReschedule}
            className="rounded-lg border border-indigo-200 px-3 py-2 text-sm font-bold text-indigo-800 disabled:opacity-50">
            إعادة جدولة الباقي
          </button>
        )}
      </div>
      <dialog ref={dialog} dir="rtl" onClick={event => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) event.currentTarget.close();
      }} onClose={() => setSelectedId("")}
        onCancel={event => { if (choice) { event.preventDefault(); returnToActions(); } }}
        aria-label={choice ? "إجراءات المبلغ المتبقي" : "إجراءات القسط"} className="m-auto max-h-[85dvh] overflow-y-auto overscroll-contain w-[96%] max-w-sm rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 text-right font-sans text-sm shadow-2xl backdrop:bg-slate-900/20">
        {selected && choice && <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h5 className="text-base font-extrabold">إجراءات المبلغ المتبقي</h5>
            <button type="button" aria-label="إغلاق" className="p-2" onClick={returnToActions}><X size={18} /></button>
          </div>
          <div className="rounded-xl bg-violet-100 p-3 text-center text-violet-950">
            المتبقي من القسط {selectedIndex + 1}
            <strong className="block text-lg">{amountFormat.format(selected.remaining)} د.ع</strong>
          </div>
          <fieldset className="min-w-0 divide-y divide-slate-100">
            <legend className="sr-only">اختر إجراءً واحداً</legend>
            {([
              ["keep", "إبقاء الباقي على نفس القسط"],
              ["carry", "ترحيل الباقي للقسط التالي"],
              ["distribute", "توزيع الباقي على الأقساط المتبقية الأخرى"],
              ["split", "تحويل الباقي إلى قسط جديد"],
            ] as const).map(([value, label]) => {
              const disabled = !following.length && (value === "carry" || value === "distribute");
              return <label key={value} className={`flex items-center gap-3 rounded-xl px-3 py-3 font-semibold ${choice === value ? "bg-violet-50 text-violet-950" : ""} ${disabled ? "text-slate-400" : "cursor-pointer"}`}>
                <input type="radio" name="remainder-choice" className="size-5 shrink-0 accent-violet-700" disabled={disabled}
                  checked={choice === value} onChange={() => setChoice(value)} />{label}
              </label>;
            })}
          </fieldset>
          {!following.length && <p className="text-xs text-slate-600">لا توجد أقساط لاحقة غير مسدّدة للترحيل أو التوزيع.</p>}
          {additions && <div className="rounded-xl bg-slate-50 p-3">
            <strong>المبالغ بعد {choice === "carry" ? "الترحيل" : "التوزيع"}</strong>
            {targets.map(row => <p key={row.id} className="flex justify-between gap-2 py-1">
              <span>القسط {rows.indexOf(row) + 1}</span>
              <b>{amountFormat.format((toMinorUnits(row.amount) + (additions.get(row.id) ?? 0)) / 100)} د.ع</b>
            </p>)}
          </div>}
          {choice === "split" && <label className="block">موعد القسط الجديد بعد آخر استحقاق <bdi>{lastDue}</bdi>
            <input type="date" min={lastDue} value={splitDate} onChange={e => setSplitDate(e.target.value)} className="mt-1 block w-full min-w-0 rounded-lg border p-2" />
            {splitDate && splitDate <= lastDue && <span role="alert">اختر تاريخاً بعد آخر قسط.</span>}
          </label>}
          <div className="flex gap-2">
            <button type="button" className="flex-1 rounded-xl bg-indigo-700 py-3 font-bold text-white disabled:opacity-40" disabled={!canApply} onClick={applyBalance}>تطبيق الإجراء</button>
            <button type="button" className="flex-1 rounded-xl border border-indigo-700 py-3 font-bold" onClick={returnToActions}>إلغاء</button>
          </div>
        </div>}
        {selected && !choice && <div className="space-y-1.5">
          <div className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold">إجراءات القسط</span>
                <h5 className="font-black text-slate-800">القسط {selectedIndex + 1} · <bdi>{selected.dueDate}</bdi></h5>
              </div>
              <button type="button" aria-label="إغلاق" className="rounded-xl p-2 hover:bg-slate-100" onClick={() => dialog.current?.close()}><X size={18} /></button>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <span>المسدّد {amountFormat.format(selected.paid)} د.ع</span>
              <strong className="text-slate-800">المتبقي {amountFormat.format(selected.remaining)} د.ع</strong>
            </div>
            {!!selected.movedAmount && <p>المبلغ المنقول من القسط {amountFormat.format(selected.movedAmount)} د.ع</p>}
          </div>
          {receipts.length > 0 && onPaymentChange && !paymentDisabled && (
            correction ? <div className="space-y-3">
              <h6 className="font-bold">{correction.cancel ? "إلغاء التسديد" : "إعادة التسديد"}</h6>
              {receipts.length > 1 && <label className="block">اختر الدفعة
                <select className="mt-1 w-full rounded-lg border p-2" value={correction.id}
                  onChange={event => {
                    const choice = receipts.find(item => item.entry.id === event.target.value);
                    if (choice) setCorrection({ ...correction, id: choice.entry.id, amount: String(choice.portion) });
                  }}>
                  {correction.cancel && <option value="" disabled>اختر الدفعة المراد إلغاؤها</option>}
                  {receipts.map(({ entry, portion }, index) => (
                    <option key={entry.id} value={entry.id}>{index + 1} · {entry.date} · {amountFormat.format(portion)} د.ع {entry.method} {entry.notes}</option>
                  ))}
                </select>
              </label>}
              {correction.cancel && receipt && cancellation && (
                <div className="space-y-2 rounded-xl bg-rose-50 p-3 text-rose-950">
                  <p>العميل <strong>{customerName}</strong></p>
                  <p>تاريخ التسديد <bdi>{receipt.entry.date}</bdi> {receipt.entry.method}</p>
                  {receipt.entry.notes && <p>{receipt.entry.notes}</p>}
                  <p>هل تريد إلغاء الدفعة كاملة بمبلغ <strong>{amountFormat.format(receipt.entry.amount)} د.ع</strong>؟</p>
                  {receipt.entry.amount !== receipt.portion && <p>هذه الدفعة موزّعة. يشمل الإلغاء كامل الدفعة على كل الأقساط المرتبطة بها.</p>}
                  {visibleInstallments(allocateInstallmentPayments(agreement, cancellation)).map((row, index) =>
                    row.remaining !== rows[index]?.remaining && (
                      <p key={row.id}>المتبقي على القسط {index + 1} بعد الإلغاء <strong>{amountFormat.format(row.remaining)} د.ع</strong></p>
                    ))}
                  <p>يثبت الإلغاء عند الضغط على «حفظ التغييرات».</p>
                  <button type="button" className="w-full rounded-xl bg-rose-700 p-3 font-bold text-white"
                    onClick={() => {
                      dialog.current?.close();
                      onPaymentChange(cancellation, "cancel");
                    }}>تأكيد إلغاء التسديد</button>
                </div>
              )}
              {!correction.cancel && receipt && <>
                <p>الدفعة المسجّلة لهذا القسط يوم <bdi>{receipt.entry.date}</bdi> · {amountFormat.format(receipt.portion)} د.ع</p>
                <label className="block">المبلغ الصحيح لهذه الدفعة (د.ع)
                  <input type="number" inputMode="decimal" min="0.01" step="0.01" value={correction.amount}
                    className="mt-1 w-full rounded-lg border p-3" onFocus={event => event.target.select()}
                    onChange={event => setCorrection({ ...correction, amount: event.target.value })} />
                </label>
                <p>أقصى مبلغ لهذه الدفعة {amountFormat.format(receipt.portion + selected.remaining)} د.ع</p>
                {revised && <p className="font-bold text-indigo-800">المتبقي بعد التصحيح {amountFormat.format(selected.remaining + receipt.portion - Number(correction.amount))} د.ع</p>}
                <p>أدخل المبلغ الكامل للدفعة. يثبت التصحيح عند حفظ التغييرات.</p>
                <button type="button" disabled={!revised} className="w-full rounded-xl bg-blue-600 p-3 font-bold text-white disabled:opacity-50"
                  onClick={() => {
                    if (!revised) return;
                    dialog.current?.close();
                    onPaymentChange(revised, "correct");
                  }}>تطبيق التصحيح</button>
              </>}
              <button type="button" className={actionStyle} onClick={() => setCorrection(null)}>{correction.cancel ? "رجوع" : "إلغاء التصحيح"}</button>
            </div> : <>
              <button type="button" className={actionStyle} onClick={() => {
                const last = receipts[receipts.length - 1];
                setCorrection({ id: last.entry.id, amount: String(last.portion) });
              }}><Pencil aria-hidden="true" className="text-blue-600" />إعادة التسديد</button>
              <button type="button" className={actionStyle + " !text-rose-600"}
                onClick={() => setCorrection({ id: receipts.length === 1 ? receipts[0].entry.id : "", amount: "", cancel: true })}>
                <Trash2 aria-hidden="true" className="text-rose-600" />إلغاء التسديد
              </button>
            </>
          )}
          {!correction && selected.remaining > 0 && !paymentDisabled && <>
            {onPay && <button type="button" className={actionStyle + " !text-blue-600"}
              onClick={() => { dialog.current?.close(); onPay(selected.id, selected.remaining); }}><Wallet aria-hidden="true" className="text-blue-600" />{selected.isPartial ? "إكمال التسديد" : "تسجيل تسديد"}</button>}
            {selected.isPartial && onBalanceChange && (
              <button type="button" data-balance className={actionStyle + " bg-violet-50 !text-violet-900"} onClick={() => setChoice("keep")}>
                <Coins className="text-violet-600" aria-hidden="true" />
                <span>إجراءات المبلغ المتبقي<small className="block text-slate-600">{amountFormat.format(selected.remaining)} د.ع</small></span>
                <ChevronLeft className="ms-auto text-violet-600" aria-hidden="true" />
              </button>
            )}
            {onDateChange && <details>
              <summary className={actionStyle + " cursor-pointer list-none [&::-webkit-details-marker]:hidden"}><CalendarDays aria-hidden="true" className="text-indigo-600" />تغيير موعد الاستحقاق</summary>
              <label className="block px-4"><span className="sr-only">موعد الاستحقاق</span>
                <input type="date" value={newDate} onChange={event => setNewDate(event.target.value)}
                  className="mt-1 block w-full rounded-lg border p-2" />
              </label>
              {newDate && newDate !== selected.dueDate && <button type="button" className={actionStyle}
                onClick={() => { dialog.current?.close(); onDateChange(selected.id, newDate); }}>تطبيق الموعد على القسط</button>}
            </details>}
          </>}
        </div>}
      </dialog>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table aria-label="جدول الأقساط الحالي" className="w-full min-w-[480px] border-collapse text-center text-xs sm:text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>{(onPay ? [...headers, "التسديد"] : headers).map(header => <th key={header} scope="col" className="p-2">{header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} tabIndex={0} aria-haspopup="dialog"
                className="select-none border-t border-slate-100 focus-visible:bg-blue-50"
                style={{ WebkitTouchCallout: "none" }}
                onPointerDown={event => {
                  stopHold();
                  suppressClick.current = false;
                  if (!event.isPrimary || event.button !== 0) return;
                  hold.current = setTimeout(() => {
                    suppressClick.current = true;
                    openActions(row);
                  }, 550);
                }}
                onPointerLeave={stopHold} onPointerCancel={stopHold} onPointerUp={stopHold}
                onContextMenu={event => {
                  event.preventDefault();
                  if (!dialog.current?.open) openActions(row);
                }}
                onClickCapture={event => {
                  if (suppressClick.current && event.detail) event.stopPropagation();
                  suppressClick.current = false;
                }}
                onKeyDown={event => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    openActions(row);
                  }
                }}>
                <th scope="row" className="p-2 font-normal">{index + 1}</th>
                <td className="whitespace-nowrap p-2" dir="ltr">{row.dueDate}</td>
                <td className="whitespace-nowrap p-2 font-bold">{amountFormat.format(row.amount)} د.ع</td>
                <td className="whitespace-nowrap p-2 text-emerald-800">{amountFormat.format(row.paid)} د.ع</td>
                <td className="whitespace-nowrap p-2">{amountFormat.format(row.remaining)} د.ع</td>
                <td className="p-2">
                  {(!row.balanceAction || row.remaining > 0) && row.status}
                  {!!row.movedAmount && <span className="block text-indigo-800">
                    {row.balanceAction === "distribute" ? "وُزّع على الأقساط اللاحقة" : row.balanceAction === "carry" ? "مرحّل" : "أُعيدت جدولة الباقي"} {amountFormat.format(row.movedAmount)} د.ع
                  </span>}
                </td>
                {onPay && <td className="p-2">
                  <button type="button" disabled={paymentDisabled || row.remaining <= 0}
                    aria-label={`${row.isPartial ? "إكمال التسديد للقسط" : "تسديد القسط"} ${index + 1}`}
                    onClick={() => onPay(row.id, row.remaining)}
                    className="disabled:pointer-events-none whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 font-bold text-white disabled:bg-slate-100 disabled:text-slate-500">
                    {row.isPartial ? "إكمال التسديد" : "تسديد"}
                  </button>
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h5 className="mb-2 text-sm font-extrabold text-slate-800">ملخص الفاتورة</h5>
        <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {summary.map(([label, amount]) => (
            <div key={label} className="rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs text-slate-600">{label}</dt>
              <dd className="mt-1 whitespace-nowrap font-bold text-slate-900">{amountFormat.format(amount)} د.ع</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="text-xs text-slate-600">تُوزّع التسديدات العامة بدءاً من أقدم تاريخ استحقاق.</p>
      <p className="text-xs text-slate-500">لتثبيت الاتفاقية والتسديدات، اضغط «حفظ التغييرات» أعلى القائمة.</p>
    </div>
  );
}
