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
  adjustment: { action: "carry" | "distribute"; installmentId: string } | {
    action: "reschedule"; count: number; firstDate: string; frequency: "weekly" | "monthly"; id: string;
  },
) {
  const rows = visibleInstallments(allocateInstallmentPayments(agreement, payments));
  let installments = agreement.installments;
  if (adjustment.action !== "reschedule") {
    const sourceIndex = rows.findIndex(row => row.id === adjustment.installmentId);
    const source = rows[sourceIndex];
    const following = rows.slice(sourceIndex + 1).filter(row => row.remaining > 0);
    if (!source?.remaining || !following.length) return null;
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
    const total = rows.reduce((sum, row) => sum + toMinorUnits(row.remaining), 0);
    const { count, firstDate, frequency, id } = adjustment;
    const first = new Date(firstDate + "T12:00:00");
    if (!Number.isInteger(count) || count < 1 || count > 60 || count > total ||
        !Number.isFinite(first.getTime()) || dateFormat.format(first) !== firstDate) return null;
    const unit = total % 100 === 0 && total >= count * 100 ? 100 : 1;
    const base = Math.floor(total / (count * unit)) * unit;
    const history = rows.map(({ allocated, remaining, ...item }) => remaining > 0 ? {
      ...item, amount: allocated / 100, movedAmount: (toMinorUnits(item.movedAmount ?? 0) + toMinorUnits(remaining)) / 100,
      balanceAction: "reschedule" as const,
    } : item);
    const renewed = Array.from({ length: count }, (_, index) => {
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
    agreement = { ...agreement, installmentCount: count, firstDueDate: firstDate, frequency };
  }

  // Pin existing general payments to their original rows before moving any balances.
  const ids = new Set(rows.map(row => row.id));
  const alreadyPinned = payments.filter(payment => payment.installmentAllocations || (payment.installmentId && ids.has(payment.installmentId)));
  let preceding = allocateInstallmentPayments({ ...agreement, installments: rows }, alreadyPinned);
  const pinnedPayments = payments.map(payment => {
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
  return { agreement: { ...agreement, installments }, payments: pinnedPayments };
}

// Older agreements retain zero-value placeholders for replaced installments.
// Keep paid portions in sequence, even if the new plan starts on an earlier date.
export function visibleInstallments<T extends ReturnType<typeof allocateInstallmentPayments>[number]>(rows: T[]) {
  const generation = (id: string) => Number(/^rescheduled-(\d+)-/.exec(id)?.[1] ?? 0);
  return rows
    .filter(row => row.balanceAction !== "reschedule" || row.amount > 0)
    .sort((left, right) => generation(left.id) - generation(right.id) || left.dueDate.localeCompare(right.dueDate));
}

export function AccountingInstallmentSchedule({ agreement, payments, onPay, paymentDisabled, onCarry, onReschedule }: {
  agreement: AccountingInvoiceInstallmentAgreement;
  payments: AccountingInvoicePaymentEntry[];
  onPay?: (id: string, remaining: number) => void;
  paymentDisabled?: boolean;
  onCarry?: (id: string) => void;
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
    return { ...item, paid, status };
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
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table aria-label="جدول الأقساط الحالي" className="w-full min-w-[480px] border-collapse text-center text-xs sm:text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>{(onPay ? [...headers, "التسديد"] : headers).map(header => <th key={header} scope="col" className="p-2">{header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} className="border-t border-slate-100">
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
                    aria-label={`تسديد القسط ${index + 1}`}
                    onClick={() => onPay(row.id, row.remaining)}
                    className="whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 font-bold text-white disabled:bg-slate-100 disabled:text-slate-500">
                    تسديد
                  </button>
                  {onCarry && row.remaining > 0 && rows.slice(index + 1).some(next => next.remaining > 0) && (
                    <details className="mt-1">
                      <summary className="cursor-pointer" aria-label={`خيارات القسط ${index + 1}`}>⋮</summary>
                      <button type="button" disabled={paymentDisabled} onClick={() => onCarry(row.id)}
                        className="mt-1 whitespace-nowrap rounded-lg border px-2 py-1 text-indigo-800 disabled:opacity-50">
                        ترحيل المتبقي
                      </button>
                    </details>
                  )}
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
