import type {InvoiceHistoryEntry} from "./invoiceViews";

export const movementSummaryLabels={
 before:"قيمة الفاتورة قبل الحركات",
 additions:"إجمالي الإضافات",
 returns:"إجمالي المرتجعات",
 price:"صافي تعديل السعر والخصم",
 credit:"إجمالي الإشعارات الدائنة",
 corrections:"صافي التصحيحات",
 net:"صافي أثر الحركات",
 other:"أثر تغييرات أخرى غير معروضة",
 after:"قيمة الفاتورة بعد الحركات",
 current:"قيمة الفاتورة الحالية",
 paid:"المسدّد",
 remaining:"المتبقي على العميل",
 customerCredit:"رصيد لصالح العميل",
} as const;
export const movementSummaryFields=Object.values(movementSummaryLabels);
/** Explicit order is independent of visibility; missing/new fields are appended. */
export function orderedMovementSummaryFields(order:string):string[]{
 const valid=new Set<string>(movementSummaryFields);
 return [...new Set([...(order||"").split("|").filter(k=>valid.has(k)),...movementSummaryFields])];
}
export function moveMovementSummaryField(order:string,field:string,direction:-1|1):string{
 const fields=orderedMovementSummaryFields(order),i=fields.indexOf(field),j=i+direction;
 if(i<0||j<0||j>=fields.length)return order;
 [fields[i],fields[j]]=[fields[j],fields[i]];
 return fields.join("|");
}
export type MovementBalance={sales:number;paid:number;remaining:number};
export type SummaryRow=[string,string|number];
const m=(v:number)=>Math.round(v*100)/100;
const unknown="غير متوفر";
const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
// The saved designs used a smaller set of labels. Translate explicit
// selections, including single-movement names, without changing their styles.
const oldLabels:Record<string,string>={
 "صافي الحركات":movementSummaryLabels.net,"القيمة قبل":movementSummaryLabels.before,
 "القيمة بعد":movementSummaryLabels.after,"المسدد عند الحركة":movementSummaryLabels.paid,
 "المتبقي عند الحركة":movementSummaryLabels.remaining,"رصيد لصالح العميل عند الحركة":movementSummaryLabels.customerCredit,
 "المسدد":movementSummaryLabels.paid,"المتبقي":movementSummaryLabels.remaining,
};
export function normalizeMovementSummarySelection(only:string){
 if(!only)return only;
 const keys=only.split("|").map(k=>oldLabels[k]||k);
 return [...new Set(keys)].join("|");
}
/** The print selection can be filtered or sorted by type / newest first.
 * Never treat its display order as the historical order. Histories are
 * supplied in the source's stable sequence, including steps of a batch.
 * Without evidence of historical amounts, mark them unknown rather than
 * pretending the current invoice balance was the historical balance. */
export function movementSummary(records:InvoiceHistoryEntry[],single:boolean,current?:MovementBalance,history:InvoiceHistoryEntry[]=records):{totals:SummaryRow[];basis:string;fields:Record<string,string|number>}{
 const l=movementSummaryLabels;
 const ids=new Set(records.map(r=>r.id));
 const ordered=history.filter(r=>ids.has(r.id)).slice().sort((a,b)=>a.at.localeCompare(b.at));
 const first=ordered[0]?.detail?.step,last=ordered.at(-1)?.detail?.step;
 const before=first?.before,after=last?.after;
 const sum=(predicate:(r:InvoiceHistoryEntry)=>boolean)=>m(records.filter(predicate).reduce((n,r)=>n+r.delta,0));
 const customer=(r:InvoiceHistoryEntry)=>r.origin!=="correction";
 const net=sum(()=>true);
 const other=finite(before)&&finite(after)?m(after-before-net):undefined;
 const paid=single?last?.paid:current?.paid??last?.paid;
 const value=single?after:current?.sales??after;
 const remaining=single?finite(value)&&finite(paid)?m(Math.max(0,value-paid)):unknown:current?.remaining??(finite(value)&&finite(paid)?m(Math.max(0,value-paid)):unknown);
 const credit=finite(value)&&finite(paid)?m(Math.max(0,paid-value)):unknown;
 const historicalMismatch=!single&&current&&(!finite(after)||m(current.sales-after)!==0);
 const totals:SummaryRow[]=[
  [l.before,finite(before)?before:unknown],
  [l.additions,sum(r=>customer(r)&&(r.kind==="add"||r.kind==="increase"))],
  [l.returns,sum(r=>customer(r)&&r.kind==="return")],
  [l.price,sum(r=>customer(r)&&r.kind==="price")],
  ...(records.some(r=>customer(r)&&r.kind==="credit")?[[l.credit,sum(r=>customer(r)&&r.kind==="credit")]] as SummaryRow[]:[]),
  [l.corrections,sum(r=>!customer(r))],
  [l.net,net],
  ...(other?[[l.other,other]] as SummaryRow[]:[]),
  [l.after,finite(after)?after:unknown],
  ...(historicalMismatch?[[l.current,current!.sales]] as SummaryRow[]:[]),
  [l.paid,finite(paid)?paid:unknown],[l.remaining,remaining],[l.customerCredit,credit],
 ];
 const basis=(single||!current?"التسديد والرصيد عند تسجيل الحركة.":"التسديد والرصيد الحاليان للفاتورة.")+
  (other?" الفرق غير المعروض يشمل تغييرات بين الحركات المختارة.":"")+
  (!finite(before)||!finite(after)?" بعض القيم التاريخية غير متوفرة في السجل.":"");
 const map=Object.fromEntries(totals);
 // Preserve existing user-inserted fields and custom title placeholders
 // while switching the summary table to the new canonical labels.
 const aliases=Object.fromEntries(Object.entries(oldLabels).map(([old,key])=>[old,map[key]??""]));
 return {totals,basis,fields:{...aliases,"مرجع الإجماليات":basis,...(!single&&current?{[l.current]:current.sales}:{})}};
}
