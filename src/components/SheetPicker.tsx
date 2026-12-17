import { type ReactNode, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Search, X } from "lucide-react";
import type { AccountingSheetRow, Customer, Invoice, InvoiceItem } from "../types";
import { getCustomerAccountingCategories } from "../lib/accountingSheets";
import {
  statementCategories,
  customerSources,
  sourceBalance,
  isStatementKey,
  referenceOptions,
  referenceRow,
  sheetLineAmount,
} from "../lib/sheetReferences";
import { formatThousands } from "../utils/numberFormatting";

const panel =
  "m-auto w-[95vw] max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl bg-white text-right text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/40";
const fmt = (amount: number) => formatThousands(amount, { maximumFractionDigits: 2 });

export function SheetPicker({
  statements,
  customer,
  rows,
  target,
  currency,
  onInsert,
}: {
  statements: Invoice[];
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
  const [type, setType] = useState("all");
  const categories = [
    ...getCustomerAccountingCategories(customer).map((c) => ({ ...c, type: "sheet" })),
    ...statementCategories(customer).map((c) => ({ ...c, type: "statement" })),
  ];
  const kind = (id: string) => (isStatementKey(id) ? "statement" : "sheet");
  const categoryKey = (id: string, categoryId?: string) => kind(id) + ":" + categoryId;
  const [placement, setPlacement] = useState<"summary" | "items">("items");
  const vertical = target && isStatementKey(target);
  const sources = () => customerSources(customer, statements).sources;
  const options = open ? referenceOptions(sources(), rows, target) : [];
  const selected = chosen.flatMap((id) => options.filter((o) => o.sheet.id === id && !o.reason));
  const selectedIds = new Set(selected.flatMap((o) => o.ids));
  const shown = options.filter(
    ({ sheet }) =>
      (type === "all" || type === kind(sheet.id)) &&
      (!category || categoryKey(sheet.id, sheet.categoryId) === category) &&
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
          setPlacement("items");
          setType("all");
          setQuery("");
          setCategory("");
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <ClipboardList className="me-1 inline size-4" />
        إدراج كشف أو قائمة
      </button>
      {createPortal(
        <dialog
          dir="rtl"
          ref={dialog}
          className={panel}
          aria-label="إدراج كشف أو قائمة"
          onClose={() => setOpen(false)}
        >
          <div className="space-y-3 border-b bg-white p-4">
            <div className="flex items-center justify-between">
              <strong>إدراج كشف أو قائمة · {customer.name}</strong>
              <button type="button" aria-label="إغلاق" onClick={() => dialog.current?.close()}>
                <X size={20} />
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-xl border p-2">
              <Search size={17} />
              <input
                className="min-w-0 flex-1 outline-none"
                placeholder="ابحث باسم الكشف أو القائمة"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs">
              {[
                ["all", "الكل"],
                ["statement", "كشوف الحساب"],
                ["sheet", "القوائم الحسابية"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={type === id}
                  onClick={() => {
                    setType(id);
                    setCategory("");
                  }}
                  className={
                    "flex-1 rounded-lg py-2 font-bold " + (type === id ? "bg-sky-700 text-white" : "")
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              aria-label="التصنيف"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border p-2"
            >
              <option value="">كل التصنيفات</option>
              {categories
                .filter((c) => type === "all" || type === c.type)
                .map((c) => (
                  <option key={c.type + ":" + c.id} value={c.type + ":" + c.id}>
                    {c.name} · {c.type === "statement" ? "كشف" : "قائمة"}
                  </option>
                ))}
            </select>
            <fieldset>
              <legend className="mb-1 font-bold">مكان الإدراج</legend>
              <div className="grid grid-cols-2 gap-2">
                {(["items", "summary"] as const).map((place) => (
                  <label
                    key={place}
                    className={
                      "flex cursor-pointer items-center gap-1 rounded-lg border p-2 text-xs " +
                      (placement === place ? "border-blue-500 bg-blue-50 text-blue-900" : "")
                    }
                  >
                    <input
                      type="radio"
                      name="placement"
                      checked={placement === place}
                      onChange={() => setPlacement(place)}
                    />
                    {place === "items"
                      ? vertical
                        ? "ضمن بنود الكشف"
                        : "ضمن بنود الفاتورة"
                      : vertical
                        ? "ضمن ملخص الكشف"
                        : "ضمن ملخص الفاتورة"}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-xs text-slate-600">
              يُدرج المتبقي بذمة العميل فقط بعد الخصم والتسديدات. يثبت المبلغ وقت الإدراج.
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
                      {isStatementKey(sheet.id) ? "كشف حساب" : "قائمة حسابية"} ·{" "}
                      {categories.find((c) => c.type === kind(sheet.id) && c.id === sheet.categoryId)?.name ||
                        "بدون تصنيف"}
                    </small>
                    {blocked && <small className="block text-amber-900">{blocked}</small>}
                  </span>
                  <strong className="text-sky-800">
                    {fmt(amount)} {currency}
                  </strong>
                </label>
              );
            })}
            {!shown.length && (
              <p className="py-8 text-center">لا توجد كشوف أو قوائم أخرى مطابقة لهذا العميل.</p>
            )}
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
                onInsert(selected.map((o) => referenceRow(o.sheet, placement)));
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
  children,
  statements,
  customer,
  row,
  currency,
}: {
  statements: Invoice[];
  customer: Customer;
  children: ReactNode;
  row: AccountingSheetRow | InvoiceItem;
  currency: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const source =
    open && customerSources(customer, statements).sources.find((s) => s.id === row.sheetReference!.id);
  return (
    <>
      <span
        role="button"
        tabIndex={0}
        className="block w-full min-w-0 cursor-pointer"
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
        {children}
      </span>
      {createPortal(
        <dialog
          dir="rtl"
          ref={dialog}
          className={panel + " p-4"}
          aria-label="تفاصيل الأصل"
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
                المتبقي الحالي {fmt(sourceBalance(source))} {currency}
              </p>
            </>
          ) : (
            <p className="py-3">المصدر الأصلي غير متاح.</p>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}

export function ReferenceNotice({
  customer,
  statements,
  rows,
  target,
  currency,
}: {
  customer: Customer;
  statements: Invoice[];
  rows: (AccountingSheetRow | InvoiceItem)[];
  target: string;
  currency: string;
}) {
  const refs = rows.filter((row) => row.sheetReference);
  if (!refs.length) return null;
  const current = new Map(
    customerSources(customer, statements, target).sources.map((s) => [s.id, sourceBalance(s)]),
  );
  return (
    <>
      {refs.map((row) => {
        const ref = row.sheetReference!;
        const balance = current.get(ref.id);
        if (balance === ref.amount) return null;
        return (
          <p
            key={row.id}
            role="status"
            className="no-print print:hidden rounded-lg bg-amber-50 p-2 text-xs text-amber-900"
          >
            {row.details} —{" "}
            {balance === undefined
              ? "تعذّر العثور على الأصل"
              : `تغيّر المتبقي في الأصل إلى ${fmt(balance)} ${currency}`}
            . المبلغ المدرج ثابت عند {fmt(ref.amount)} {currency}.
          </p>
        );
      })}
    </>
  );
}

export function ReferenceSummaryRow({
  row,
  customer,
  statements,
  currency,
  editing,
  select,
  rename,
  active,
}: {
  key?: string;
  row: AccountingSheetRow | InvoiceItem;
  customer: Customer;
  statements: Invoice[];
  currency: string;
  editing: boolean;
  select: () => void;
  rename: (value: string) => void;
  active: boolean;
}) {
  const style = {
    color: row.rowFontColor,
    fontSize: row.rowFontSize,
    fontWeight: row.rowFontBold === undefined ? undefined : row.rowFontBold ? 800 : 400,
    fontStyle: row.rowFontItalic ? "italic" : undefined,
    textDecoration:
      [row.rowFontUnderline ? "underline" : "", row.rowFontStrike ? "line-through" : ""].join(" ").trim() ||
      undefined,
  };
  return (
    <div
      onClick={() => editing && select()}
      className={
        "flex items-center justify-between gap-2 border-b border-blue-900/15 px-3 py-1.5 " +
        (editing && active ? "ring-1 ring-inset ring-blue-500" : "")
      }
      style={{ backgroundColor: row.rowBackgroundColor, ...style }}
    >
      <dt className="invoice-summary-label min-w-0 flex-1 break-words text-[#C2185B] [&_span]:!min-h-0 [&_span]:!p-0" style={style}>
        {editing ? (
          <input
            aria-label="اسم الحساب المدرج في الملخص"
            className="w-full min-w-0 rounded border border-slate-300 bg-transparent px-1 text-right"
            style={style}
            value={row.details}
            onFocus={select}
            onChange={(e) => rename(e.target.value)}
          />
        ) : (
          <SheetName statements={statements} customer={customer} row={row} currency={currency}>
            {row.details || "حساب سابق"}
          </SheetName>
        )}
      </dt>
      <dd className="whitespace-nowrap tabular-nums text-[#0018A8]" style={style}>
        <bdi>{fmt(row.sheetReference!.amount)}</bdi> {currency}
      </dd>
    </div>
  );
}
