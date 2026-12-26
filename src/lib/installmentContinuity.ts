import type {AccountingInvoiceExtras,AccountingInvoicePaymentEntry as Payment,AccountingInvoiceInstallmentAgreement as Agreement} from "../types";

const cents=(x:number)=>Math.round(x*100);
type Row=Agreement["installments"][number];

// Only undo an identifiable legacy split. Never combine ordinary same-day installments.
export function restoreSplitInstallments(extras:AccountingInvoiceExtras):AccountingInvoiceExtras {
  const plan=extras.installmentAgreement;
  if(!plan?.installments?.some(r=>r.balanceAction==="reschedule" && r.amount>0))return extras;
  let rows=plan.installments.slice();
  const aliases=new Map<string,string>();
  for(const original of plan.installments){
    const row=rows.find(r=>r.id===original.id);
    if(!row || row.balanceAction!=="reschedule" || !(row.amount>0 && Number(row.movedAmount)>0))continue;
    const matches=rows.filter(r=>r.id!==row.id && /^rescheduled-\d+-\d+$/.test(r.id)
      && !r.balanceAction && r.dueDate===row.dueDate && cents(r.amount)===cents(row.movedAmount!));
    if(matches.length!==1 || rows.filter(r=>r.balanceAction==="reschedule" && r.amount>0 &&
      r.dueDate===row.dueDate && cents(r.movedAmount||0)===cents(row.movedAmount!)).length!==1) continue;
    const tail=matches[0];
    const {movedAmount,balanceAction,...base}=row;
    rows=rows.filter(r=>r!==tail).map(r=>r===row?{...base,amount:(cents(row.amount)+cents(tail.amount))/100}:r);
    aliases.set(tail.id,row.id);
  }
  if(!aliases.size)return extras;
  const remap=(p:Payment):Payment=>{
    const id=p.installmentId && aliases.get(p.installmentId);
    if(!id && !p.installmentAllocations?.some(a=>aliases.has(a.installmentId)))return p;
    const copy={...p};
    if(id)copy.installmentId=id;
    if(p.installmentAllocations){
      const sums=new Map<string,number>();
      for(const a of p.installmentAllocations){
        const key=aliases.get(a.installmentId)??a.installmentId;
        sums.set(key,(sums.get(key)??0)+cents(a.amount));
      }
      copy.installmentAllocations=Array.from(sums,([installmentId,n])=>({installmentId,amount:n/100}));
    }
    return copy;
  };
  const active=rows.filter(r=>r.amount>0&&!r.id.startsWith("previous-"));
  return {...extras,installmentAgreement:{...plan,installments:rows,installmentCount:active.length,
    firstDueDate:active.map(r=>r.dueDate).sort()[0]||plan.firstDueDate},
    installmentPayments:(extras.installmentPayments||[]).map(remap),
    ...(extras.cancelledPayments?{cancelledPayments:extras.cancelledPayments.map(remap)}:{})};
}

// Payments stay pinned to the same IDs. Only the user-edited open rows can change.
export function editedSchedule(existing:(Row & {remaining:number;allocated:number})[], edits:Row[]) {
  const open=existing.filter(r=>r.remaining>0);
  if(open.some((r,i)=>r.allocated>0 && (!edits[i] || cents(edits[i].amount)!==cents(r.amount) || edits[i].dueDate!==r.dueDate)))return null;
  const closed=existing.filter(r=>r.remaining===0).map(({allocated,remaining,...row})=>row);
  const revised=edits.map((edit,i)=>({...edit,id:open[i]?.id??edit.id}));
  return [...closed,...revised].sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
}

// Paid allocations lock the entire installment, not merely the paid portion.
export const isInstallmentLocked = (row: {allocated:number;returnCreditApplied?:number}) => row.allocated > 0 || !!row.returnCreditApplied;
export const installmentLockMessage = (row:{allocated:number;remaining:number;returnCreditApplied?:number}) =>
  row.returnCreditApplied ? "هذا القسط مرتبط بتسوية مرتجع معتمدة؛ لا يمكن تغيير قيمته أو موعده." : row.remaining > 0
    ? "لا يمكن تعديل هذا القسط لأنه مسدد جزئياً. يرجى إلغاء جميع تسديداته أولاً."
    : "لا يمكن تعديل هذا القسط لأنه مسدد بالكامل. يرجى إلغاء التسديد أولاً.";

export function lockedScheduleEdit(existing:(Row & {allocated:number;remaining:number})[], proposed:Row[]) {
  const originalIds=new Set(existing.map(r=>r.id));
  if(new Set(proposed.map(r=>r.id)).size!==proposed.length) return null;
  if(proposed.some((r,i)=>!r.dueDate || !Number.isFinite(r.amount) || r.amount<=0 ||
    cents(r.amount)/100!==r.amount || (i>0&&r.dueDate<proposed[i-1].dueDate))) return null;
  for(const [i,row] of existing.entries()){
    if(!isInstallmentLocked(row))continue;
    const target=proposed[i];
    if(!target||target.id!==row.id||target.dueDate!==row.dueDate||cents(target.amount)!==cents(row.amount))return null;
  }
  // Retain metadata on existing records; only the explicitly edited amount/date can change.
  return proposed.map(r=>{
    const old=originalIds.has(r.id)?existing.find(item=>item.id===r.id):undefined;
    if(!old)return r;
    const {allocated,remaining,...base}=old;
    return isInstallmentLocked(old)?base:{...base,amount:r.amount,dueDate:r.dueDate};
  });
}
