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

export function changeInstallmentBalance(
  agreement: AccountingInvoiceInstallmentAgreement,
  payments: AccountingInvoicePaymentEntry[],
  adjustment: { action: "carry"; installmentId: string } | {
    action: "reschedule"; count: number; firstDate: string; frequency: "weekly" | "monthly"; id: string;
  },
) {
  const rows = allocateInstallmentPayments(agreement, payments);
  const sourceIndex = adjustment.action === "carry" ? rows.findIndex(row => row.id === adjustment.installmentId) : -1;
  const source = rows[sourceIndex];
  const next = rows.slice(sourceIndex + 1).find(row => row.remaining > 0);
  const total = rows.reduce((sum, row) => sum + toMinorUnits(row.remaining), 0);
  let installments = agreement.installments;
  if (adjustment.action === "carry") {
    if (!source?.remaining || !next) return null;
    installments = installments.map(item => {
      if (item.id === source.id) return { ...item, amount: source.allocated / 100, movedAmount: (toMinorUnits(item.movedAmount ?? 0) + toMinorUnits(source.remaining)) / 100, balanceAction: "carry" };
      if (item.id === next.id) return { ...item, amount: (toMinorUnits(item.amount) + toMinorUnits(source.remaining)) / 100 };
      return item;
    });
  } else {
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

export function groupInstallmentSchedule(
  agreement: AccountingInvoiceInstallmentAgreement,
  rows: ReturnType<typeof allocateInstallmentPayments>,
) {
  const groups = new Map<string, Array<(typeof rows)[number] & { number: number }>>();
  const groupKey = (id: string) => id.startsWith("rescheduled-") ? id.slice(0, id.lastIndexOf("-")) : "original";
  // A reschedule appends its new rows. The last stored row identifies the latest schedule.
  const lastRow = agreement.installments.at(-1);
  const currentKey = lastRow ? groupKey(lastRow.id) : "original";
  for (const row of rows) {
    const key = groupKey(row.id);
    const group = groups.get(key) ?? [];
    group.push({ ...row, number: group.length + 1 });
    groups.set(key, group);
  }
  return {
    current: groups.get(currentKey) ?? [],
    previous: [...groups]
      .filter(([key]) => key !== currentKey)
      .sort(([left], [right]) => left.localeCompare(right, "en", { numeric: true }))
      .map(([, group]) => group),
  };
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
  const rows = allocateInstallmentPayments(agreement, payments).map(item => {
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

  const { current, previous } = groupInstallmentSchedule(agreement, rows);
  const displayRows = new Map(rows.map(row => [row.id, row]));
  const previousOutstanding = previous.flat().filter(row => row.remaining > 0).length;
  const outstandingCount = current.filter(row => row.remaining > 0).length;
  const renderTable = (group: typeof current, label: string, historical = false) => {
    const schedule = group.map(({ id, number }) => ({ ...displayRows.get(id)!, number }));
    const showActions = !!onPay && (!historical || group.some(row => row.remaining > 0));
    return (
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table aria-label={label} className="w-full min-w-[480px] border-collapse text-center text-xs sm:text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>{(showActions ? [...headers, "التسديد"] : headers).map(header => <th key={header} scope="col" className="p-2">{header}</th>)}</tr>
          </thead>
          <tbody>
            {schedule.map(row => (
              <tr key={row.id} className="border-t border-slate-100">
                <th scope="row" className="p-2 font-normal">{row.number}</th>
                <td className="whitespace-nowrap p-2" dir="ltr">{row.dueDate}</td>
                <td className="whitespace-nowrap p-2 font-bold">{amountFormat.format(!historical || !row.balanceAction ? row.amount : row.amount + (row.movedAmount ?? 0))} د.ع</td>
                <td className="whitespace-nowrap p-2 text-emerald-800">{amountFormat.format(row.paid)} د.ع</td>
                <td className="whitespace-nowrap p-2">{amountFormat.format(row.remaining)} د.ع</td>
                <td className="p-2">
                  {(!row.balanceAction || row.remaining > 0) && row.status}
                  {!!row.movedAmount && <span className="block text-indigo-800">
                    {row.balanceAction === "carry" ? "مرحّل" : "معاد جدولته"} {amountFormat.format(row.movedAmount)} د.ع
                  </span>}
                </td>
                {showActions && <td className="p-2">
                  <button type="button" disabled={paymentDisabled || row.remaining <= 0}
                    aria-label={`تسديد القسط ${row.number}`}
                    onClick={() => onPay?.(row.id, row.remaining)}
                    className="whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 font-bold text-white disabled:bg-slate-100 disabled:text-slate-500">
                    تسديد
                  </button>
                  {onCarry && row.remaining > 0 && rows.slice(rows.findIndex(item => item.id === row.id) + 1).some(next => next.remaining > 0) && (
                    <details className="mt-1">
                      <summary className="cursor-pointer" aria-label={`خيارات القسط ${row.number}`}>⋮</summary>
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
    );
  };

  return (
    <div className="space-y-4 rounded-xl border border-indigo-100 bg-white p-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5 className="font-extrabold text-slate-800">جدول الأقساط الحالي</h5>
          <p className="text-xs text-slate-600">الأقساط المتبقية للتسديد: {outstandingCount}</p>
        </div>
        {onReschedule && (outstandingCount > 0 || previousOutstanding > 0) && (
          <button type="button" disabled={paymentDisabled} onClick={onReschedule}
            className="rounded-lg border border-indigo-200 px-3 py-2 text-sm font-bold text-indigo-800 disabled:opacity-50">
            إعادة جدولة الباقي
          </button>
        )}
      </div>
      {renderTable(current, "جدول الأقساط الحالي")}
      {previous.length > 0 && (
        <details open={previousOutstanding > 0 || undefined} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-bold text-slate-700">
            الأقساط السابقة ({previous.flat().length})
            {previousOutstanding > 0 && <span className="ms-2 text-amber-800">عليها مبالغ متبقية</span>}
          </summary>
          <div className="mt-3 space-y-3">
            {previous.map((group, index) => (
              <div key={group[0].id} className="space-y-1 bg-white">
                <h6 className="px-2 text-xs font-bold text-slate-600">
                  {index === 0 ? "الجدول الأصلي" : `الجدول السابق ${index}`}
                </h6>
                {renderTable(group, index === 0 ? "جدول الأقساط الأصلي" : `جدول الأقساط السابق ${index}`, true)}
              </div>
            ))}
          </div>
        </details>
      )}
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
