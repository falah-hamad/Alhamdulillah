import type {InvoiceInstallment} from "../types";
const cents=(n:number)=>Math.round(n*100);
export function invoiceInstallmentRemaining(i:InvoiceInstallment):number{
 return Math.max(0,cents(i.amount)-cents(i.paidAmount)-cents(i.returnCreditApplied||0))/100;
}
export function allocateReturnAgainstInstallments(plan:InvoiceInstallment[],debtBefore:number,debtReduction:number){
 const total=plan.reduce((n,i)=>n+cents(invoiceInstallmentRemaining(i)),0);
 if(total!==cents(debtBefore))throw Error("مجموع الأقساط المفتوحة لا يطابق دين الفاتورة. راجع التسديدات قبل إرجاع البضاعة.");
 let remainder=cents(debtReduction);
 // Relieve the latest outstanding commitments first, without modifying original amounts,
 // dates, payment history, or sequence, including partially settled installments.
 const next=plan.map(i=>({...i}));
 const ordered=[...next].sort((a,b)=>b.dueDate.localeCompare(a.dueDate)||next.indexOf(b)-next.indexOf(a));
 for(const i of ordered){
   const applied=Math.min(remainder,cents(invoiceInstallmentRemaining(i)));
   if(applied>0)i.returnCreditApplied=(cents(i.returnCreditApplied||0)+applied)/100;
   remainder-=applied;
 }
 if(remainder!==0)throw Error("تجاوزت التسوية قيمة الأقساط غير المسددة.");
 return next;
}
