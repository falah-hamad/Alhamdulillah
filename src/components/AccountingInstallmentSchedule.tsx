import type { AccountingInvoiceInstallmentAgreement, AccountingInvoicePaymentEntry } from "../types";

const amountFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" });
const headers = ["القسط", "تاريخ الاستحقاق", "المستحق", "المسدّد لهذا القسط", "المتبقي عليه", "الحالة"];

export function AccountingInstallmentSchedule({ agreement, payments }: {
  agreement: AccountingInvoiceInstallmentAgreement;
  payments: AccountingInvoicePaymentEntry[];
}) {
  const toMinorUnits = (amount: number) => Math.round(amount * 100);
  const totalPayments = payments.reduce((total, payment) => total + toMinorUnits(payment.amount), 0);
  const today = dateFormat.format(new Date());
  // Payments belong to the invoice and cover installments in due-date order.
  let unallocated = totalPayments;
  const rows = [...agreement.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map(item => {
    const due = toMinorUnits(item.amount);
    const paid = Math.min(due, unallocated);
    unallocated -= paid;
    const remaining = due - paid;
    const overdue = item.dueDate < today;
    const status = remaining === 0 ? "مسدّد بالكامل" : paid > 0
      ? (overdue ? "مسدّد جزئياً ومتأخر" : "مسدّد جزئياً")
      : (overdue ? "متأخر" : "بانتظار التسديد");
    return { ...item, paid: paid / 100, remaining: remaining / 100, status };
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

  return (
    <div className="space-y-3 rounded-xl border border-indigo-100 bg-white p-3">
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table aria-label="جدول الأقساط" className="w-full min-w-[520px] border-collapse text-center text-xs sm:text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>{headers.map(header => <th key={header} scope="col" className="p-2">{header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} className="border-t border-slate-100">
                <th scope="row" className="p-2 font-normal">{index + 1}</th>
                <td className="whitespace-nowrap p-2" dir="ltr">{row.dueDate}</td>
                <td className="whitespace-nowrap p-2 font-bold">{amountFormat.format(row.amount)} د.ع</td>
                <td className="whitespace-nowrap p-2 text-emerald-800">{amountFormat.format(row.paid)} د.ع</td>
                <td className="whitespace-nowrap p-2">{amountFormat.format(row.remaining)} د.ع</td>
                <td className="p-2">{row.status}</td>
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
      <p className="text-xs text-slate-600">تُحتسب التسديدات على الأقساط بدءاً من أقدم تاريخ استحقاق.</p>
      <p className="text-xs text-slate-500">لتثبيت الاتفاقية والتسديدات، اضغط «حفظ التغييرات» أعلى القائمة.</p>
    </div>
  );
}
