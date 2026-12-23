import { Lock } from "lucide-react";
import { money } from "../lib/receiptHistory";

export type InvoicePaymentFieldsValue = {
  amount: string;
  date: string;
  method: string;
  time: string;
  receivedBy: string;
  notes: string;
};
type Props = {
  value: InvoicePaymentFieldsValue;
  onChange: (key: keyof InvoicePaymentFieldsValue, value: string) => void;
  /** A full-settlement amount is a display-only card, never an input. */
  fixedAmount?: number;
  showReceiver?: boolean;
};

export const invoicePaymentDialogClass = "fixed inset-0 m-auto h-fit max-h-[85dvh] w-[94vw] max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-slate-900/50";

const field = "min-w-0 rounded-xl border border-slate-200 px-2 py-2.5 text-base";
const label = "grid min-w-0 gap-1 text-sm";

export function InvoicePaymentFields({value,onChange,fixedAmount,showReceiver=true}:Props) {
  return <>
    <div className="grid grid-cols-2 gap-3">
      {fixedAmount !== undefined ?
        <div className={label+" col-span-2"}>
          <span>مبلغ التسديد</span>
          <div role="group" aria-label="مبلغ التسديد الكامل" data-static-payment-amount="true"
            className={field+" h-12 flex items-center gap-2 border-blue-200 bg-[#e8f2ff] font-extrabold text-blue-950 cursor-default"}>
            <Lock size={16} className="shrink-0 text-blue-700" aria-hidden="true" />
            <bdi className="break-words">{money(fixedAmount)}</bdi>
          </div>
        </div> :
        <label className={label+" col-span-2"}>مبلغ التسديد
          <input id="accounting-invoice-payment-amount" aria-label="مبلغ التسديد" type="number" min="0" step="0.01"
            value={value.amount} onChange={e=>onChange("amount",e.target.value)} className={field+" h-12"}
            placeholder="مبلغ التسديد"/>
        </label>}
      <label className={label}>تاريخ التسديد
        <input aria-label="تاريخ التسديد" type="date" value={value.date} onChange={e=>onChange("date",e.target.value)} className={field}/>
      </label>
      <label className={label}>طريقة التسديد
        <input value={value.method} onChange={e=>onChange("method",e.target.value)} className={field} placeholder="طريقة التسديد"/>
      </label>
      {showReceiver&&<>
        <label className={label}>وقت التسديد
          <input className="min-w-0 rounded-xl border p-2" type="time" value={value.time} onChange={e=>onChange("time",e.target.value)}/>
        </label>
        <label className={label}>مستلم المبلغ
          <input className="min-w-0 rounded-xl border p-2" value={value.receivedBy} onChange={e=>onChange("receivedBy",e.target.value)}/>
        </label>
      </>}
    </div>
    <label className={label+" mt-3"}>ملاحظة (اختياري)
      <input value={value.notes} onChange={e=>onChange("notes",e.target.value)}
        className="w-full rounded-xl border border-slate-200 px-2 py-2.5 text-base" placeholder="ملاحظة (اختياري)"/>
    </label>
  </>;
}
