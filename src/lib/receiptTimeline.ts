import type {AccountingInvoicePaymentEntry as Payment} from "../types";
import {receiptRows} from "./receiptHistory";

export function installmentReceipts(receipts:{entry:Payment;portion:number}[],amount:number){
  const parts=receipts.filter(r=>!r.entry.cancelledAt && r.portion>0);
  const entries=new Map(parts.map(r=>[r.entry.id,r.entry]));
  return receiptRows(parts.map(({entry,portion})=>({...entry,amount:portion})),amount)
    .map(({p,number,before,after})=>({entry:entries.get(p.id)!,portion:p.amount,number,before,after}));
}

export function paymentTiming(date:string,due:string){
  const delta=(Date.parse(date)-Date.parse(due))/86400000;
  if(!Number.isFinite(delta))return "غير محدد";
  if(!delta)return "في يوم الاستحقاق";
  const n=Math.abs(delta);
  const period=n===1?"يوم واحد":n===2?"يومين":n+" "+(n%100>=3&&n%100<=10?"أيام":"يوماً");
  return (delta<0?"قبل الاستحقاق بـ":"بعد الاستحقاق بـ")+period;
}
