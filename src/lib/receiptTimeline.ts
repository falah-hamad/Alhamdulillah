import type {AccountingInvoicePaymentEntry as Payment} from "../types";
import {receiptRows} from "./receiptHistory";

export function installmentReceipts(receipts:{entry:Payment;portion:number}[],amount:number){
  const parts=receipts.filter(r=>!r.entry.cancelledAt && r.portion>0);
  const entries=new Map(parts.map(r=>[r.entry.id,r.entry]));
  return receiptRows(parts.map(({entry,portion})=>({...entry,amount:portion})),amount)
    .map(({p,number,before,after})=>({entry:entries.get(p.id)!,portion:p.amount,number,before,after}));
}

function dayCount(n:number){
  return n===1?"يوم واحد":n===2?"يومان":n+" "+(n%100>=3&&n%100<=10?"أيام":n%100>=11?"يوما":"يوم");
}

export function paymentTiming(date:string,due:string){
  const delta=(Date.parse(date)-Date.parse(due))/86400000;
  if(!Number.isFinite(delta))return "غير محدد";
  if(!delta)return "تم السداد في تاريخ الاستحقاق.";
  const n=Math.abs(delta);
  const distance=n===1?"بيوم واحد":n===2?"بيومين":"بـ "+dayCount(n);
  return "تم السداد "+(delta<0?"مبكرا (قبل":"متأخر (بعد")+" موعد الاستحقاق "+distance+")";
}

export function installmentSummary(remaining:number,paid:number,due:string,today:string,dates:string[]){
  const complete=remaining===0;
  const count=dates.length;
  const last=dates[count-1]||"";
  const days=(Date.parse(due)-Date.parse(today))/86400000;
  const prefix=paid>0?"لم يكتمل السداد، ":"لم يتم السداد، ";
  const waiting=!Number.isFinite(days)?"غير محدد":prefix+(days===0?"موعد الاستحقاق اليوم":
    (days>0?"تبقى لموعد الاستحقاق ":"تجاوز موعد الاستحقاق ")+dayCount(Math.abs(days)));
  return {
    status:complete?"سداد مكتمل":paid>0?"سداد جزئي":"بانتظار السداد",
    pattern:count===0?"لم يُسدّد بعد":count===1?"دفعة واحدة":count===2?"دفعتان":
      count+(count%100>=3&&count%100<=10?" دفعات":" دفعة"),
    dateLabel:!count?"":!complete?"تاريخ آخر سداد":count===1?"تاريخ السداد":"تاريخ اكتمال السداد",
    last,timing:complete?paymentTiming(last,due):waiting,
    late:complete?!!last&&last>due:days<0,
  };
}

// Use whole invoice receipts here. A shared receipt can settle more than one installment.
export function invoiceWindow(payments:Payment[],financed:number,ids:string[]){
  if(!ids.length)return null;
  const selected=new Set(ids);
  const matches=receiptRows(payments.filter(p=>!p.cancelledAt),financed).filter(r=>selected.has(r.p.id));
  if(!matches.length)return null;
  const first=matches[0],last=matches[matches.length-1];
  return {before:first.before,after:last.after,otherReceipts:last.number-first.number+1>matches.length};
}
