// Read-only presentation model. Never posts a sale, receipt, or adjustment.
export const settlementFields = ["رقم التسديد","تاريخ التسديد","وقت التسديد","طريقة التسديد","مستلم المبلغ","ملاحظات التسديد","مشتريات الفترة","المجموع","الخصم","المتبقي قبل التسديد","المسدّد","المتبقي بعد التسديد"] as const;
export type SettlementField = typeof settlementFields[number];
export type LineMovement = {index:number; id?:string; amount:number; at?:string; discount?:number};
export type ReceiptMovement = {id:string; amount:number; date?:string; time?:string; recordedAt?:string; ledgerAfterRowId?:string|null; cancelledAt?:string; method?:string; receivedBy?:string; notes?:string};
export type SettlementTimeline = {lines:LineMovement[]; receipts:ReceiptMovement[]; net:number; paid:number; discount:number; untimedAdjustment?:boolean};
export type PaymentDisplay = {values:Partial<Record<SettlementField,string|number>>};
// A closing summary is a single statement-level total, not a historical receipt.
// Respect custom captions, but make standard receipt captions clear in summary mode.
export function closingFieldLabel(key:SettlementField,label:string,display:PaymentDisplay){
 if(key==="المتبقي قبل التسديد" && [key,"المجموع قبل التسديد"].includes(label))
  return display.values["الخصم"]?"الصافي قبل التسديدات":"المجموع قبل التسديدات";
 if(key==="المسدّد" && [key,"التسديد"].includes(label))return "إجمالي التسديد";
 if(key==="المتبقي بعد التسديد" && label===key)return "المتبقي";
 return label;
}
export const closingFields: SettlementField[]=["المجموع","المسدّد","المتبقي بعد التسديد"];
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
// Keep the merchandise rows in their saved document order. Each receipt is
// placed independently, by its explicit anchor first and reliable dates second.
// One unknown date must never move all other receipts to the bottom.
export function settlementTimeline(data:SettlementTimeline){
 const receipts=data.receipts.filter(r=>!r.cancelledAt&&Number.isFinite(r.amount)&&r.amount>0);
 const unique=[...new Map(receipts.map(r=>[r.id,r])).values()];
 const lineDates=data.lines.map(l=>dayTime(l.at));
 const ids=new Map(data.lines.flatMap((l,i)=>l.id?[[l.id,i+1] as const]:[]));
 const positions=unique.map((p,i)=>{
  const date=dayTime(p.date,p.time), recorded=dayTime(p.recordedAt);
  const orderDate=date.day?{day:date.day,time:date.time||((recorded.day===date.day)?recorded.time:"")}:recorded;
  if(p.ledgerAfterRowId===null)return {p,i,date,orderDate,slot:0,low:0,anchored:true};
  if(p.ledgerAfterRowId!==undefined&&ids.has(p.ledgerAfterRowId))return {p,i,date,orderDate,slot:ids.get(p.ledgerAfterRowId)!,low:ids.get(p.ledgerAfterRowId)!,anchored:true};
  let low=0,high=data.lines.length;
  lineDates.forEach((l,k)=>{
   if(!l.day||!orderDate.day)return;
   const cmp=l.day.localeCompare(orderDate.day)||(l.time&&orderDate.time?l.time.localeCompare(orderDate.time):0);
   if(cmp<0)low=Math.max(low,k+1);
   if(cmp>0)high=Math.min(high,k);
  });
  return {p,i,date,orderDate,slot:low===high?low:null,low:low>high?0:low,anchored:false};
 });
 const unknown=positions.filter(r=>r.slot===null);
 const gross=data.lines.reduce((n,l)=>n+cents(l.amount),0);
 const received=unique.reduce((n,p)=>n+cents(p.amount),0);
 const reconciled=!data.untimedAdjustment&&gross===cents(data.net)&&received===cents(data.paid);
 const compare=(a:typeof positions[number],b:typeof positions[number])=>{
  return ((a.orderDate.day||"9999")+a.orderDate.time).localeCompare((b.orderDate.day||"9999")+b.orderDate.time)||a.i-b.i
 };
 const bySlot=new Map<number,typeof positions>();
 for(const p of positions){if(p.slot===null)continue;const list=bySlot.get(p.slot)||[];list.push(p);bySlot.set(p.slot,list)}
 let balance=0,subtotal=0,period=0,discount=0,n=0;
 const steps:TimelineStep[]=[];
 function addPayment(m:typeof positions[number],known:boolean,slot:number){
  const before=balance;balance-=cents(m.p.amount);
  const certain=known&&!unknown.some(p=>p.low<=slot);
  const exact=certain&&reconciled;
  const fields:PaymentDisplay={values:{"رقم التسديد":"تسديد "+(++n),"تاريخ التسديد":m.date.day||"غير مسجل","وقت التسديد":m.date.time||"غير مسجل","طريقة التسديد":m.p.method||"غير مسجل","مستلم المبلغ":m.p.receivedBy||"غير مسجل","ملاحظات التسديد":m.p.notes||"—",
    "مشتريات الفترة":certain?cash(period):unavailable,"المجموع":known?cash(subtotal):unavailable,
    "الخصم":data.discount===0?0:known&&!data.untimedAdjustment?cash(discount):unavailable,"المتبقي قبل التسديد":exact?cash(before):unavailable,
    "المسدّد":m.p.amount,"المتبقي بعد التسديد":exact?cash(balance):unavailable}};
  period=0;steps.push({kind:"payment",display:fields});
 }
 for(let slot=0;slot<=data.lines.length;slot++){
  if(slot>0){const l=data.lines[slot-1],amount=cents(l.amount),rebate=cents(l.discount||0);balance+=amount;discount+=rebate;subtotal+=amount+rebate;period+=amount+rebate;steps.push({kind:"item",index:l.index,amount:l.amount})}
  const group=bySlot.get(slot)||[];
  for(const m of group.sort(group.some(x=>x.anchored)?(a,b)=>a.i-b.i:compare))addPayment(m,true,slot);
 }
 for(const m of unknown.sort(compare))addPayment(m,false,data.lines.length);
 const summary:PaymentDisplay={values:{"المجموع":cash(cents(data.net)+cents(data.discount)),"الخصم":data.discount,"المتبقي قبل التسديد":cash(cents(data.net)),"المسدّد":data.paid,
  "المتبقي بعد التسديد":cash(cents(data.net)-cents(data.paid))}};
 const warning=unique.length===0?"":unknown.length?"بعض التسديدات القديمة لا يتوفر لها موضع مؤكد؛ عُرضت وحدها في النهاية. يمكنك تحديد موضعها من سجل التسديدات دون تغيير مبلغها.":!reconciled?"بعض الأرصدة أو الخصومات غير مؤرخة أو غير متطابقة؛ الرصيد التاريخي غير متاح، والإجماليات حسب السجل الحالي.":"";
 return {steps,summary,warning};
}
