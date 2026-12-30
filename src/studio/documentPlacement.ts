import {block, paymentHeaders, type Design, type Doc} from "./model";
import type {PaymentDisplay,SettlementField} from "./settlementPresentation";

export const paymentPlacements=["بين الأصناف","نهاية الجدول","جدول مستقل","إخفاء التسديدات"];
export const totalsPlacements=["عند كل تسديد","نهاية الجدول","عند كل تسديد وفي النهاية","إخفاء الإجماليات"];

export function placement(d:Design){
 const payment=d.paymentPlacement||(d.settlementDisplay?"بين الأصناف":"جدول مستقل");
 const totals=d.totalsPlacement||"نهاية الجدول";
 return {payment,totals,each:totals.startsWith("عند"),end:totals.includes("نهاية")};
}

// Resolve the choices without modifying the saved layout or financial records.
export function preparePlacement(d:Design,doc:Doc){
 const {payment,each,end}=placement(d);
 const separate=payment==="جدول مستقل";
 const embedded=payment==="بين الأصناف"||payment==="نهاية الجدول";
 const blocks=d.blocks.filter(b=>b.type==="payments"?separate:b.type!=="totals"||end);
 if(separate&&!blocks.some(b=>b.type==="payments"&&!b.hidden))blocks.push({...block("payments"),id:"auto-payments"});
 if(end&&!blocks.some(b=>b.type==="totals"&&!b.hidden))blocks.push({...block("totals"),id:"auto-totals",bold:true});
 const seen=new Set<string>();
 const rows=doc.settlementTimeline!.receipts.filter(r=>{
   if(r.cancelledAt||!Number.isFinite(r.amount)||r.amount<=0||seen.has(r.id))return false;
   seen.add(r.id);return true;
 }).map(r=>[r.date||"غير مسجل",r.method||"",r.amount,r.notes||""]);
 return {design:{...d,blocks,settlementDisplay:each||embedded,settlementRepeat:"بعد كل تسديد"},
   doc:separate?{...doc,payments:{headers:paymentHeaders,rows}}:doc};
}

const summaryKeys=new Set<SettlementField>(["المجموع","مشتريات الفترة","الخصم","المتبقي قبل التسديد","المتبقي بعد التسديد"]);
export function receiptPart(display:PaymentDisplay,payment:boolean,totals:boolean):PaymentDisplay{
 const values={...display.values};
 for(const key of Object.keys(values) as SettlementField[]){
   if(!(summaryKeys.has(key)?totals:payment))delete values[key];
 }
 return {values};
}
