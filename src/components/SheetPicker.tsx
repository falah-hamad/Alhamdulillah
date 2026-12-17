import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Search, X } from "lucide-react";
import type { AccountingSheetRow, Customer, InvoiceItem } from "../types";
import { getCustomerAccountingCategories, getCustomerAccountingSheets } from "../lib/accountingSheets";
import { referenceOptions, referenceRow, sheetLineAmount, sheetNet } from "../lib/sheetReferences";
import { formatThousands } from "../utils/numberFormatting";

const panel =
  "m-auto w-[95vw] max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl bg-white text-right text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/40";
const fmt = (amount: number) => formatThousands(amount, { maximumFractionDigits: 2 });

export function SheetPicker({
  customer,
  rows,
  target,
  currency,
  onInsert,
}: {
  customer: Customer;
  rows: (AccountingSheetRow | InvoiceItem)[];
  target?: string;
  currency: string;
  onInsert: (items: AccountingSheetRow[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const categories = getCustomerAccountingCategories(customer);
  const options = open ? referenceOptions(getCustomerAccountingSheets(customer), rows, target) : [];
  const selected = chosen.flatMap((id) => options.filter((o) => o.sheet.id === id && !o.reason));
  const selectedIds = new Set(selected.flatMap((o) => o.ids));
  const shown = options.filter(
    ({ sheet }) =>
      (!category || sheet.categoryId === category) &&
      sheet.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const sum = selected.reduce((n, o) => n + Math.round(o.amount * 100), 0) / 100;
  return (
    <>
      <button
        type="button"
        className="rounded-lg bg-sky-700 px-3 py-2 text-[11px] font-bold text-white"
        onClick={() => {
          setChosen([]);
          setQuery("");
          setCategory("");
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <ClipboardList className="me-1 inline size-4" />
        إدراج قائمة حسابية
      </button>
      {createPortal(
        <dialog
          dir="rtl"
          ref={dialog}
          className={panel}
          aria-label="إدراج قائمة حسابية"
          onClose={() => setOpen(false)}
        >
          <div className="sticky top-0 z-10 space-y-3 border-b bg-white p-4">
            <div className="flex items-center justify-between">
              <strong>إدراج قائمة حسابية · {customer.name}</strong>
              <button type="button" aria-label="إغلاق" onClick={() => dialog.current?.close()}>
                <X size={20} />
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-xl border p-2">
              <Search size={17} />
              <input
                className="min-w-0 flex-1 outline-none"
                placeholder="ابحث باسم القائمة"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              aria-label="تصنيف القائمة"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border p-2"
            >
              <option value="">كل التصنيفات</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-600">
              يُدرج الصافي بعد الخصم وقت الاختيار. يبقى المبلغ ثابتاً ولا يُسجّل كدين جديد.
            </p>
          </div>
          <div className="divide-y divide-slate-100 px-4">
            {shown.map(({ sheet, reason, amount, ids }) => {
              const checked = chosen.includes(sheet.id);
              const blocked =
                reason || (!checked && ids.some((id) => selectedIds.has(id)) ? "تتداخل مع اختيار آخر" : "");
              return (
                <label
                  key={sheet.id}
                  className={"flex items-center gap-3 py-4 " + (blocked ? "opacity-60" : "cursor-pointer")}
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    disabled={!!blocked}
                    checked={checked}
                    onChange={() =>
                      setChosen(checked ? chosen.filter((id) => id !== sheet.id) : [...chosen, sheet.id])
                    }
                  />
                  <span className="min-w-0 flex-1 break-words font-bold">
                    {sheet.name}
                    <small className="block font-normal text-slate-600">
                      {categories.find((c) => c.id === sheet.categoryId)?.name || "بدون تصنيف"}
                    </small>
                    {blocked && <small className="block text-amber-900">{blocked}</small>}
                  </span>
                  <strong className="text-sky-800">
                    {fmt(amount)} {currency}
                  </strong>
                </label>
              );
            })}
            {!shown.length && <p className="py-8 text-center">لا توجد قوائم أخرى مطابقة لهذا العميل.</p>}
          </div>
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-white p-4">
            <strong>
              المجموع {fmt(sum)} {currency}
            </strong>
            <button
              type="button"
              disabled={!selected.length || selected.length !== chosen.length}
              className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-40"
              onClick={() => {
                onInsert(selected.map((o) => referenceRow(o.sheet)));
                dialog.current?.close();
              }}
            >
              إدراج المحدد ({selected.length})
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}

export function SheetName({
  customer,
  row,
  currency,
}: {
  customer: Customer;
  row: AccountingSheetRow | InvoiceItem;
  currency: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const source = open && getCustomerAccountingSheets(customer).find((s) => s.id === row.sheetReference?.id);
  return (
    <>
      <span
        role="button"
        tabIndex={0}
        className="flex w-full cursor-pointer items-center gap-1 break-words py-1 text-right font-bold text-sky-900"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.currentTarget.click();
          }
        }}
      >
        <ClipboardList className="size-4 shrink-0" />
        {row.details}
      </span>
      {createPortal(
        <dialog
          dir="rtl"
          ref={dialog}
          className={panel + " p-4"}
          aria-label="تفاصيل القائمة الأصلية"
          onClose={() => setOpen(false)}
        >
          <div className="mb-3 flex justify-between">
            <strong>{source ? source.name : row.details}</strong>
            <button type="button" aria-label="إغلاق" onClick={() => dialog.current?.close()}>
              <X size={20} />
            </button>
          </div>
          <p className="rounded-lg bg-sky-50 p-3">
            المبلغ عند الإدراج {fmt(row.sheetReference!.amount)} {currency}
          </p>
          {source ? (
            <>
              {source.rows
                .filter((r) => !r.isSeparator && (r.details || sheetLineAmount(r)))
                .map((r) => (
                  <div className="flex justify-between gap-2 border-b py-3" key={r.id}>
                    <span>{r.details}</span>
                    <b>
                      {fmt(sheetLineAmount(r))} {currency}
                    </b>
                  </div>
                ))}
              <p className="pt-3 font-bold">
                الصافي الحالي {fmt(sheetNet(source))} {currency}
              </p>
            </>
          ) : (
            <p className="py-3">القائمة الأصلية غير متاحة.</p>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
