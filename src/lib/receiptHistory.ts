import type { AccountingInvoiceExtras, AccountingInvoicePaymentEntry as Payment } from "../types";

export const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " د.ع";
export const receiptNumber = (p: Payment) => p.id.replace(/^invoice-payment-/, "");
export const describe = (p: Payment) =>
  [money(p.amount), p.date, p.time, p.method, p.receivedBy, p.notes].filter(Boolean).join(" · ");

// Keep voids outside the live payments collection so older readers also exclude them.
export function recordReceiptChanges(
  extras: AccountingInvoiceExtras,
  next: Payment[],
  at: string,
): AccountingInvoiceExtras {
  const previous = extras.installmentPayments || [];
  const ids = new Set(next.map((p) => p.id));
  const removed = previous.filter((p) => !ids.has(p.id)).map((p) => ({ ...p, cancelledAt: at }));
  const installmentPayments = next.map((p) => {
    const old = previous.find((x) => x.id === p.id);
    if (!old || describe(old) === describe(p)) return p;
    return { ...p, revisions: [...(old.revisions || []), { at, before: describe(old), after: describe(p) }] };
  });
  return {
    ...extras,
    installmentPayments,
    cancelledPayments: [...(extras.cancelledPayments || []), ...removed],
  };
}

// Compute balances in chronological order before any filtering or display sorting.
export function receiptRows(entries: Payment[], opening: number) {
  let balance = Math.round(opening * 100);
  const stamp = (p: Payment) => p.date + (p.time || "") + (p.recordedAt || "");
  return [...entries]
    .sort((a, b) => stamp(a).localeCompare(stamp(b)))
    .map((p, i) => {
      const before = balance / 100;
      if (!p.cancelledAt) balance -= Math.round(p.amount * 100);
      return { p, number: i + 1, before, after: balance / 100 };
    });
}

// Keep the plan for audit and turn its advance into exactly one ordinary receipt.
export function changeSaleMode(x:AccountingInvoiceExtras, mode:"cash"|"free"|"scheduled",at:string):AccountingInvoiceExtras{
 const plan=x.installmentAgreement;
 const closing=plan&&mode!=="scheduled";
 const entries=(x.installmentPayments||[]).map(p=>{
   const copy={...p};
   if(closing){delete copy.installmentId;delete copy.installmentAllocations}
   if(mode!=="cash")delete copy.directCash;
   return copy;
 });
 if(closing&&plan.downPayment>0) entries.unshift({id:"advance-"+plan.id+"-"+at,amount:plan.downPayment,date:(plan.createdAt||at).slice(0,10),notes:"مقدمة التقسيط",recordedAt:at});
 const next={...x,settlementMode:mode,installmentPayments:entries};
 if(closing){
   next.closedPlans=[...(x.closedPlans||[]),plan];
   delete next.installmentAgreement;
 }
 if(mode==="cash"){next.paymentMethod="نقداً";next.cashDate=new Date(at).toLocaleDateString("sv-SE")}
 return next;
}
export function cashBlockReason(extras:AccountingInvoiceExtras, net:number){
 if(!Number.isFinite(net)||net<=0)return "أضف بنوداً بمبلغ أكبر من صفر.";
 const paid=(extras.installmentPayments||[]).reduce((n,p)=>n+(p.cancelledAt?0:Math.round(p.amount*100)),Math.round((extras.installmentAgreement?.downPayment||0)*100));
 return paid>Math.round(net*100)?"المسدّد يتجاوز الصافي. راجع التسديدات قبل الحفظ.":"";
}
export function settleCash(extras:AccountingInvoiceExtras,net:number,at:string,receivedBy:string){
 const reason=cashBlockReason(extras,net);
 if(reason)throw new Error(reason);
 const x=extras.installmentAgreement?changeSaleMode(extras,"cash",at):extras;
 const entries=x.installmentPayments||[];
 const due=entries.reduce((balance,p)=>balance-(p.cancelledAt?0:Math.round(p.amount*100)),Math.round(net*100));
 const now=new Date(at);
 const method=x.paymentMethod||"نقداً";
 const receipt:Payment={directCash:true,id:"invoice-payment-"+crypto.randomUUID(),amount:due/100,
 date:x.cashDate||now.toLocaleDateString("sv-SE"),time:now.toTimeString().slice(0,5),recordedAt:at,receivedBy,method,notes:"تسديد كامل المتبقي"};
 return recordReceiptChanges({...x,settlementMode:"cash",paymentMethod:method,paymentStatus:"مدفوعة",dueDate:""},due>0?[...entries,receipt]:entries,at);
}
export function leaveCash(extras:AccountingInvoiceExtras,at:string){
 return changeSaleMode(extras,"free",at);
}
