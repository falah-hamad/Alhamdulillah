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
  // Return-generated movements are maintained by the return workspace, not editable receipts.
  next=[...next.filter(p=>!p.returnSettlement),...previous.filter(p=>p.returnSettlement)];
  const ids = new Set(next.map((p) => p.id));
  const removed = previous.filter((p) => !ids.has(p.id)).map((p) => ({ ...p, cancelledAt: at }));
  const installmentPayments = next.map((p) => {
    const old = previous.find((x) => x.id === p.id);
    if (!old) return p;
    const moved=old.ledgerAfterRowId!==p.ledgerAfterRowId;
    if(describe(old)===describe(p)&&!moved)return p;
    const placement=(v:Payment)=>v.ledgerAfterRowId===undefined?"حسب التاريخ":v.ledgerAfterRowId===null?"قبل أول بند":"بعد بند "+v.ledgerAfterRowId;
    return {...p,revisions:[...(old.revisions||[]),{at,before:describe(old)+(moved?" · موضع الكشف: "+placement(old):""),after:describe(p)+(moved?" · موضع الكشف: "+placement(p):"")} ]};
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
export type CashReceiptDetails = {
  expectedAmount: number;
  date: string;
  time: string;
  method: string;
  receivedBy: string;
  notes: string;
};

export function settleCash(extras:AccountingInvoiceExtras,net:number,at:string,receivedBy:string,details?:CashReceiptDetails){
 const reason=cashBlockReason(extras,net);
 if(reason)throw new Error(reason);
 const x=extras.installmentAgreement?changeSaleMode(extras,"cash",at):extras;
 const entries=x.installmentPayments||[];
 const due=entries.reduce((balance,p)=>balance-(p.cancelledAt?0:Math.round(p.amount*100)),Math.round(net*100));
 const now=new Date(at);
 if(details && (Math.round(details.expectedAmount*100)!==due || !details.date || !details.time || !details.method.trim() || !details.receivedBy.trim())) {
   throw new Error("راجع مبلغ التسديد وبيانات الوصل قبل الحفظ.");
 }
 const method=details?.method||x.paymentMethod||"نقداً";
 const receipt:Payment={directCash:true,id:"invoice-payment-"+crypto.randomUUID(),amount:due/100,
 date:details?.date||x.cashDate||now.toLocaleDateString("sv-SE"),time:details?.time||now.toTimeString().slice(0,5),recordedAt:at,receivedBy:details?.receivedBy??receivedBy,method,notes:details?.notes??"تسديد كامل المتبقي"};
 return recordReceiptChanges({...x,settlementMode:"cash",paymentMethod:method,paymentStatus:"مدفوعة",...(details?{cashDate:details.date}:{}),dueDate:""},due>0?[...entries,receipt]:entries,at);
}
export function leaveCash(extras:AccountingInvoiceExtras,at:string){
 return changeSaleMode(extras,"free",at);
}


// Editing receipt details is not a change in the original sale terms.
// A void or amount correction may leave an outstanding balance.
export function updateCashReceipts(extras:AccountingInvoiceExtras,next:Payment[],at:string):AccountingInvoiceExtras {
  const previous=extras.installmentPayments||[];
  const unchangedAmounts=previous.length===next.length && previous.every(p=>next.some(n=>
    n.id===p.id && Math.round(n.amount*100)===Math.round(p.amount*100) && n.cancelledAt===p.cancelledAt));
  const updated=recordReceiptChanges(extras,next,at);
  if(extras.settlementMode!=="cash"||unchangedAmounts)return updated;
  return changeSaleMode(updated,"free",at);
}
