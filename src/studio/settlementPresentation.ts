// Read-only presentation model. Never posts a sale, receipt, or adjustment.
export const settlementFields = ["رقم التسديد","تاريخ التسديد","وقت التسديد","طريقة التسديد","مستلم المبلغ","ملاحظات التسديد","مشتريات الفترة","المجموع","الخصم","المتبقي قبل التسديد","المسدّد","المتبقي بعد التسديد"] as const;
export type SettlementField = typeof settlementFields[number];
export type LineMovement = {index:number; amount:number; at?:string; discount?:number};
export type ReceiptMovement = {id:string; amount:number; date?:string; time?:string; recordedAt?:string; cancelledAt?:string; method?:string; receivedBy?:string; notes?:string};
export type SettlementTimeline = {lines:LineMovement[]; receipts:ReceiptMovement[]; net:number; paid:number; discount:number; untimedAdjustment?:boolean};
export type PaymentDisplay = {values:Partial<Record<SettlementField,string|number>>};
export type TimelineStep = {kind:"item";index:number;amount:number}|{kind:"payment";display:PaymentDisplay};
const cents=(n:number)=>Number.isFinite(n)?Math.round(n*100):0;
const cash=(n:number)=>n/100;
const unavailable="غير متاح";
export function selectedSettlementFields(raw:string):SettlementField[]{
 const parts=raw.split("|");
 return settlementFields.filter(k=>parts.includes(k));
}
export function dayTime(value?:string,time?:string){
 if(!value)return {day:"",time:""};
 if(/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value)))return {day:value,time:/^\d{2}:\d{2}(:\d{2})?$/.test(time||"")?time!.slice(0,5):""};
 const d=new Date(value);
 if(!Number.isFinite(d.getTime()))return {day:"",time:""};
 const pad=(n:number)=>String(n).padStart(2,"0");
 return {day:d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()),time:pad(d.getHours())+":"+pad(d.getMinutes())};
}
export function settlementTimeline(data:SettlementTimeline){
 const receipts=data.receipts.filter(r=>!r.cancelledAt&&Number.isFinite(r.amount)&&r.amount>0);
 // ID de-duplication protects presentation from repeated imported receipt IDs.
 const byId=new Map(receipts.map(r=>[r.id,r]));
 const unique=[...byId.values()];
 const moves=[...data.lines.map(l=>({kind:"item" as const,l,...dayTime(l.at)})),
  ...unique.map(p=>({kind:"payment" as const,p,...dayTime(p.date,p.time)}))];
 const dayItems=new Map<string,typeof moves>();
 for(const m of moves){const a=dayItems.get(m.day)||[];a.push(m);dayItems.set(m.day,a)}
 const ambiguous=[...dayItems.values()].some(list=>list.some(x=>x.kind==="item")&&list.some(x=>x.kind==="payment")&&
  list.some(x=>list.some(y=>x.kind!==y.kind&&(!x.time||!y.time||x.time===y.time))));
 const reliableOrder=!ambiguous&&moves.every(m=>m.day);
 const gross=data.lines.reduce((n,l)=>n+cents(l.amount),0);
 const received=unique.reduce((n,p)=>n+cents(p.amount),0);
 const exact=reliableOrder&&!data.untimedAdjustment&&gross===cents(data.net)&&received===cents(data.paid);
 const receiptOrder=(a:typeof moves[number],b:typeof moves[number])=>((a.day||"9999")+(a.time||"")).localeCompare((b.day||"9999")+(b.time||""))||
  (a.kind==="payment"&&b.kind==="payment"?(a.p.recordedAt||"").localeCompare(b.p.recordedAt||""):0);
 const ordered=reliableOrder?[...moves].sort(receiptOrder):[
  ...moves.filter(m=>m.kind==="item"),
  ...moves.filter(m=>m.kind==="payment").sort(receiptOrder)];
 let balance=0,subtotal=0,period=0,discount=0,n=0;
 const steps:TimelineStep[]=ordered.map(m=>{
  if(m.kind==="item"){const amount=cents(m.l.amount);balance+=amount;const rebate=cents(m.l.discount||0);discount+=rebate;subtotal+=amount+rebate;period+=amount+rebate;return {kind:"item",index:m.l.index,amount:m.l.amount}}
  const before=balance;balance-=cents(m.p.amount);
  const fields:PaymentDisplay={values:{"رقم التسديد":"تسديد "+(++n),"تاريخ التسديد":m.day||"غير مسجل","وقت التسديد":m.time||"غير مسجل","طريقة التسديد":m.p.method||"غير مسجل","مستلم المبلغ":m.p.receivedBy||"غير مسجل","ملاحظات التسديد":m.p.notes||"—",
    "مشتريات الفترة":reliableOrder?cash(period):unavailable,"المجموع":reliableOrder?cash(subtotal):unavailable,
    "الخصم":data.discount===0?0:reliableOrder&&!data.untimedAdjustment?cash(discount):unavailable,"المتبقي قبل التسديد":exact?cash(before):unavailable,
    "المسدّد":m.p.amount,"المتبقي بعد التسديد":exact?cash(balance):unavailable}};
  period=0;return {kind:"payment",display:fields}
 });
 const summary:PaymentDisplay={values:{"المجموع":cash(cents(data.net)+cents(data.discount)),"الخصم":data.discount,"المسدّد":data.paid,
  "المتبقي بعد التسديد":cash(cents(data.net)-cents(data.paid))}};
 const warning=unique.length===0?"":!reliableOrder?"بعض تواريخ الحركات أو أوقاتها غير محددة؛ عُرضت التسديدات بعد البنود دون افتراض ترتيب تاريخي.":!exact?"بعض الأرصدة أو الخصومات غير مؤرخة أو غير متطابقة؛ الرصيد التاريخي غير متاح، والإجماليات حسب السجل الحالي.":"";
 return {steps,summary,warning};
}
