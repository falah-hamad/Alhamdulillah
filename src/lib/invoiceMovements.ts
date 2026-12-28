import {captureMovementRollback,applyMovementCancellation,type MovementRollback,type MovementCancellation} from "./movementCancellation";
import type {Invoice,InvoiceItem,Product,ProductStockMovement} from "../types";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";
import {applySalesReturn,availableCredit,availableReturnQuantity,availableStockReturnQuantity,returnGoods,returnUnavailable,returnVersion,settleReturnCredit,type ReturnDisposition,type SalesReturnRecord} from "./salesReturns";
import {invoiceLineGroups} from "./invoiceLineGroups";
import {allocateReturnAgainstInstallments,invoiceInstallmentRemaining} from "./returnInstallments";

export type MovementOrigin = "correction" | "customer";
export const movementOriginLabel=(origin?:MovementOrigin)=>origin==="correction"?"تصحيح خطأ":"حركة العميل";
export type MovementStep =
 | {kind:"add"|"increase";id:string;productId?:string;name?:string;unit?:string;lineId?:string;quantity:number;unitPrice:number;discount:number;total?:number}
 | {kind:"return";id:string;lineId:string;quantity:number;disposition:ReturnDisposition}
 | {kind:"price";id:string;lineId:string;unitPrice:number;discount:number;total?:number};
export type MovementResult={id:string;kind:MovementStep["kind"];lineId:string;name:string;quantityBefore:number;quantityAfter:number;invoiceQuantityBefore?:number;invoiceQuantityAfter?:number;unitPriceBefore:number;unitPriceAfter:number;discount:number;delta:number;before:number;after:number;paid:number;stockIn:number;stockOut:number;returnId?:string;condition?:ReturnDisposition;rollback?:MovementRollback;cancelled?:MovementCancellation};
export type MovementBatch={editions?:import("./invoiceEditions").Edition[];origin?:MovementOrigin;id:string;at:string;reason:string;requestKey:string;steps:MovementResult[];before:number;after:number;paid:number;remaining:number;credit:number;refund:number;archivedReturn?:SalesReturnRecord;cancelled?:MovementCancellation;printSnapshot?:import("../studio/invoiceDesign").InvoicePrintSnapshot|null};
export type MovementRequest={origin?:MovementOrigin;id:string;at:string;reason:string;expected:string;steps:MovementStep[];cancelIds?:string[];installmentDate?:string;allowCreditSale?:boolean;refundAmount?:number;refundMethod?:string;printSnapshot?:import("../studio/invoiceDesign").InvoicePrintSnapshot|null};
const cents=(n:number)=>{const v=Math.round(n*100);if(!Number.isFinite(n)||!Number.isSafeInteger(v))throw Error("المبلغ غير صالح.");return v};
const money=(n:number)=>cents(n)/100;
const qty=(n:number)=>{if(!Number.isFinite(n)||n<=0||Math.round(n*1e8)/1e8!==n)throw Error("الكمية غير صالحة.");return n};
const netPrice=(p:number,d:number)=>{if(p<0||d<0||d>p||money(p)!==p||money(d)!==d)throw Error("راجع سعر المفرد والخصم.");return money(p-d)};
const ledgerRows=(i:Invoice)=>!!i.embeddedSheetId||!!i.invoiceExtras;
const version=(i:Invoice)=>returnVersion(i)+"|"+JSON.stringify((i.invoiceMovements||[]).map(b=>b.id));
export const movementVersion=version;
export function movementUnavailable(i:Invoice){
 const blocked=returnUnavailable(i,true);
 if(blocked)return blocked;
 const hasDiscount=i.items.some(r=>r.isDiscountRow&&r.total!==0)||Number(i.invoiceExtras?.discountValue)>0;
 if(hasDiscount&&i.salesReturns?.length)return "للفاتورة خصم عام ومرتجعات سابقة؛ استخدم المرتجع الحالي حتى لا يعاد توزيع الخصم التاريخي.";
 const knownPrices=new Set((i.invoiceMovements||[]).flatMap(b=>b.steps.filter(s=>s.kind==="price").map(s=>s.returnId)));
 if(i.salesReturns?.some(r=>r.kind==="credit-note"&&!r.lines.length&&!knownPrices.has(r.id)))return "يوجد إشعار دائن مالي سابق غير مخصص لأصناف؛ يلزم مراجعة تخصيصه قبل الحركات المركبة.";
 if(i.invoiceExtras?.deliveryStatus&& !["تم التسليم","مسلم","تم التوصيل","مكتمل"].includes(i.invoiceExtras.deliveryStatus))return "راجع حالة التسليم قبل صرف أو إرجاع البضاعة.";
 return "";
}
const exactTotal=(quantity:number,price:number,explicit?:number)=>{const calculated=money(quantity*price);if(explicit===undefined)return calculated;if(!Number.isFinite(explicit)||explicit<0||money(explicit)!==explicit||Math.abs(explicit-calculated)>quantity*0.005+0.011)throw Error("المبلغ لا يطابق كمية وسعر البند.");return explicit};
const roundQty=(n:number)=>Math.round(n*1e8)/1e8;
function totals(i:Invoice){const t=getInvoiceLedgerTotals(i);return {...t,sales:money(t.sales),paid:money(t.paid),remaining:money(t.remaining)}}
function priorReturnLines(i:Invoice,id:string){
 if(!ledgerRows(i))return [];
 const rs=i.salesReturns||[];
 const start=i.embeddedSheetId?0:i.salesReturnProjectionStart??rs.length;
 return rs.slice(start).flatMap(r=>r.lines).filter(l=>l.lineId===id);
}
export function liveMovementRows(i:Invoice):InvoiceItem[]{
 return returnGoods(i).map(r=>{
   const remaining=availableReturnQuantity(i,r);
   const prior=priorReturnLines(i,r.id);
   const gross=money(r.total-prior.reduce((n,l)=>n+l.gross,0));
   return {...r,quantity:remaining,total:gross,unitPrice:remaining?money(gross/remaining):0,singleUnitPrice:remaining?money(gross/remaining):0};
 });
}
export function movementWorkingInvoice(i:Invoice){
 const blocked=movementUnavailable(i);if(blocked)throw Error(blocked);
 if(!i.items.some(r=>r.isDiscountRow&&r.total!==0)&&!Number(i.invoiceExtras?.discountValue))return i;
 const rows=i.items.filter(r=>!r.isDiscountRow&&!r.isPaymentRow&&!r.isSeparator&&!r.isRemainingRow&&r.quantity>0&&r.total>=0);
 const extras=i.items.filter(r=>!rows.includes(r)&&!r.isDiscountRow&&!r.isPaymentRow&&!r.isSeparator&&!r.isRemainingRow&&r.total!==0);
 if(extras.length)throw Error("توجد تسويات مالية غير موزعة مع الخصم العام. راجع الفاتورة أولاً.");
 const gross=rows.reduce((s,r)=>s+cents(r.total),0),discount=gross-cents(totals(i).sales);
 if(discount<0||discount>gross||(!gross&&discount))throw Error("تعذر توزيع الخصم الأصلي على الأصناف.");
 const shares=rows.map(r=>{const exact=gross?discount*cents(r.total)/gross:0;return {id:r.id,amount:Math.floor(exact),remainder:exact-Math.floor(exact)}});
 let left=discount-shares.reduce((s,r)=>s+r.amount,0);
 for(const r of [...shares].sort((a,b)=>b.remainder-a.remainder)){if(left>0){r.amount++;left--}}
 if(left)throw Error("تعذر توزيع تقريب الخصم.");
 const byId=new Map(shares.map(s=>[s.id,s.amount]));
 const next={...i,items:i.items.filter(r=>!r.isDiscountRow).map(r=>{
   if(!byId.has(r.id))return r;
   const amount=byId.get(r.id)!,net=(cents(r.total)-amount)/100,price=money(net/r.quantity);
   return {...r,total:net,unitPrice:price,singleUnitPrice:price,movementOriginalUnitPrice:r.unitPrice,movementAllocatedDiscount:amount/100};
 }),...(i.invoiceExtras?{invoiceExtras:{...i.invoiceExtras,discountValue:0}}:{})};
 if(totals(next).sales!==totals(i).sales)throw Error("توزيع الخصم غيّر إجمالي البيع؛ راجع الفاتورة.");
 return next;
}
function recalc(i:Invoice){const t=totals(i);return {...i,grandTotal:t.sales,paidAmount:t.paid,remainingAmount:t.remaining}}
function adjustPlan(i:Invoice,before:number,after:number,id:string,date?:string){
 const plan=i.installments;
 if(!plan?.length)return i;
 if(money(plan.reduce((s,r)=>s+invoiceInstallmentRemaining(r),0))!==before)throw Error("مجموع الأقساط المفتوحة لا يطابق الدين. راجع التسديدات أولاً.");
 let next=plan;
 if(after<before)next=allocateReturnAgainstInstallments(plan,before,money(before-after));
 if(after>before){
  if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date)))throw Error("حدد تاريخ استحقاق فرق الأقساط.");
  next=[...plan,{id:id+"-installment",dueDate:date,amount:money(after-before),paidAmount:0,status:"due"}];
 }
 const e=i.invoiceExtras,a=e?.installmentAgreement;
 return {...i,installments:next,...(a?{invoiceExtras:{...e,installmentAgreement:{...a,installmentCount:next.length,installments:next.map(n=>({...a.installments.find(x=>x.id===n.id),id:n.id,dueDate:n.dueDate,amount:n.amount,returnCreditApplied:n.returnCreditApplied||0}))}}}:{})};
}
function consumeCredit(i:Invoice,amount:number,id:string,at:string){
 let need=cents(amount);
 const records=(i.salesReturns||[]).map(r=>{
   const use=Math.min(need,cents(availableCredit(r)));if(use<=0)return r;
   need-=use;
   return {...r,creditSettlements:[...(r.creditSettlements||[]),{id:id+"-offset-"+r.id,at,kind:"offset" as const,amount:use/100,targetInvoiceId:i.id,targetInvoiceNumber:i.invoiceNumber}]};
 });
 if(need)throw Error("الرصيد الدائن السابق غير موثق بالكامل؛ راجع التسوية قبل إضافة بضاعة.");
 return {...i,salesReturns:records};
}
function protectBase(i:Invoice,at:string){
 const t=totals(i);return i.salesReturnBase?i:{...i,salesReturnBase:{capturedAt:at,items:i.items,total:t.sales,paid:t.paid,...(i.invoiceExtras?{invoiceExtras:i.invoiceExtras}:{}),...(i.installments?{installments:i.installments}:{})}};
}
export function applyInvoiceMovements(source:Invoice,products:Product[],request:MovementRequest){
 if(request.cancelIds)return applyMovementCancellation(source,products,request);
 if(request.origin==="correction"&&request.steps.some(s=>s.kind==="return"&&s.disposition==="damaged"))throw Error("تصحيح الخطأ لا يعني استلام بضاعة تالفة.");
 const key=JSON.stringify({...(request.origin?{origin:request.origin}:{}),steps:request.steps,reason:request.reason.trim(),installmentDate:request.installmentDate||"",allowCreditSale:!!request.allowCreditSale,refundAmount:request.refundAmount||0,refundMethod:request.refundMethod||""});
 const old=source.invoiceMovements?.find(b=>b.id===request.id);
 if(old){if(old.requestKey!==key)throw Error("رقم الحركة مستخدم ببيانات مختلفة.");return {invoice:source,products:[] as Product[],batch:old,duplicate:true}}
 const blocked=movementUnavailable(source);if(blocked)throw Error(blocked);
 if(request.expected!==version(source))throw Error("تغيرت الفاتورة. أعد معاينة الحركات.");
 if(!request.id||!request.reason.trim()||!Number.isFinite(Date.parse(request.at))||!request.steps.length||request.steps.length>50||new Set(request.steps.map(s=>s.id)).size!==request.steps.length||request.steps.some(s=>!s.id))throw Error("راجع تفاصيل الحركات.");
 let i=movementWorkingInvoice(protectBase(source,request.at));
 const original=totals(source),updates=new Map<string,Product>(),steps:MovementResult[]=[];
 const product=(id:string)=>{const p=updates.get(id)||products.find(p=>p.id===id);if(!p||p.isDeleted)throw Error("الصنف غير متاح في المخزون.");return p};
 const currentProducts=()=>products.map(p=>updates.get(p.id)||p);
 for(const st of request.steps){
  const priorInvoice=i;
  const before=totals(i),id=request.id+"-"+st.id;
  const live=liveMovementRows(i),line="lineId" in st&&st.lineId?live.find(r=>r.id===st.lineId):undefined;
  const group=line?invoiceLineGroups(live.map(r=>({...r,unit:r.unit||""})),!i.invoiceExtras&&i.items.some(r=>r.isPaymentRow||r.isSeparator&&r.paidAmount)?undefined:i.invoiceMovements,i.invoiceExtras).find(g=>g.parts.length>1&&g.parts.some(r=>r.id===line.id)):undefined;
  let name="",lineId="",qb=0,qa=0,pb=0,pa=0,discount=0,stockIn=0,stockOut=0,returnId:string|undefined;
  if(st.kind==="add"||st.kind==="increase"){
   if(st.kind==="increase"&&(!line||line.productId!==st.productId))throw Error("حدد بنداً موجوداً لزيادة الكمية.");
   const p=st.productId?product(st.productId):undefined,q=qty(st.quantity),price=netPrice(st.unitPrice,st.discount);
   if(p&&p.quantity+1e-8<q)throw Error("المخزون لا يكفي للصنف "+p.name);
   const label=p?.name||st.name?.trim()||line?.details;
   if(!label)throw Error("اكتب بيان البند غير المرتبط بالمخزون.");
   lineId=id;name=label;qb=line?.quantity||0;qa=roundQty(qb+q);pb=line?.unitPrice||0;pa=price;discount=st.discount;stockOut=p?q:0;
   const row:InvoiceItem={id:lineId,details:label,...(p?{productId:p.id}:{movementUntracked:true}),quantity:q,unit:p?.unitName||st.unit||line?.unit||"",unitPrice:price,singleUnitPrice:price,total:exactTotal(q,price,st.total),unitCost:p?.purchasePrice||0,createdAt:request.at,...(i.embeddedSheetId&&p?{stockPostedQuantity:q,stockPostedProductId:p.id}:{})};
   const raw=st.kind==="increase"&&line?i.items.find(x=>x.id===line.id):undefined;
   const merge=raw&&raw.quantity===line!.quantity&&Number(raw.unitCost||0)===(p?.purchasePrice||0)&&money(raw.total)===money(raw.quantity*price)&&money(raw.unitPrice)===price&&!priorReturnLines(i,raw.id).length;
   if(merge){
    lineId=raw.id;
    i={...i,items:i.items.map(r=>r.id===raw.id?{...r,quantity:roundQty(r.quantity+q),total:money(r.total+row.total),...(i.embeddedSheetId&&p?{stockPostedQuantity:roundQty(Number(r.stockPostedQuantity||0)+q),stockPostedProductId:p.id}:{})}:r)};
   }else i={...i,items:[...i.items,row]};
   if(p){const m:ProductStockMovement={id:id+"-out",type:request.origin==="correction"?"adjustment":"sale",quantity:-q,createdAt:request.at,referenceId:id,customerName:i.customerName,unitCost:p.purchasePrice,note:(request.origin==="correction"?"تصحيح صرف مخزني":"إضافة بضاعة")+" · "+i.invoiceNumber};
   updates.set(p.id,{...p,quantity:roundQty(p.quantity-q),stockMovements:[m,...(p.stockMovements||[])].slice(0,250)});}

  }else if(st.kind==="return"){
   if(!line)throw Error("البضاعة غير متاحة للإرجاع.");
   if(st.disposition==="credit-only")throw Error("التعويض دون بضاعة يسجل من الإشعار الدائن.");
   lineId=line.id;name=line.details;qb=line.quantity;pb=line.unitPrice;pa=pb;qa=roundQty(qb-st.quantity);stockIn=st.disposition==="restock"||st.disposition==="damaged"?st.quantity:0;
   const r=applySalesReturn(i,currentProducts(),{id,at:request.at,reason:request.reason,lines:[{lineId,quantity:st.quantity,disposition:st.disposition}],refundAmount:0,method:"",expected:returnVersion(i),captureRollback:false,origin:request.origin});
   i=r.invoice;for(const p of r.products)updates.set(p.id,p);returnId=r.record.id;
  }else{
   if(!line)throw Error("حدد بنداً متاحاً لتعديل سعره.");
   const price=netPrice(st.unitPrice,st.discount),raw=i.items.find(r=>r.id===line.id)!;
   const prior=priorReturnLines(i,line.id);
   if(prior.some(r=>r.disposition==="credit-only"))throw Error("هذا البند لديه تعويض مالي سابق؛ راجع تخصيصه أولاً.");
   if(!ledgerRows(i)&&availableReturnQuantity(i,raw)!==raw.quantity)throw Error("راجع التعويض السابق على هذا البند.");
   name=line.details;lineId=line.id;qb=qa=line.quantity;pb=line.unitPrice;pa=price;discount=st.discount;
   const nextTotal=exactTotal(qa,price,st.total),delta=money(nextTotal-line.total);
   if(!delta)throw Error("لم يتغير صافي سعر الصنف.");
   if(ledgerRows(i)&&prior.length){
    // Keep previously returned quantities and values attached to their original row.
    const returned=roundQty(raw.quantity-line.quantity),oldGross=money(prior.reduce((s,r)=>s+r.gross,0));
    if(returned<=0)throw Error("تعذر فصل الكمية المرتجعة.");
    const verified=availableStockReturnQuantity(i,raw);
    const oldRow={...raw,quantity:returned,total:oldGross,unitPrice:money(oldGross/returned),singleUnitPrice:money(oldGross/returned),...(i.embeddedSheetId?{stockPostedQuantity:Math.max(0,Number(raw.stockPostedQuantity||0)-verified)}:{})};
    const newRow={...raw,id:id+"-repriced",quantity:line.quantity,total:nextTotal,unitPrice:price,singleUnitPrice:price,createdAt:request.at,...(i.embeddedSheetId?{stockPostedQuantity:verified}:{})};
    i={...i,items:i.items.flatMap(r=>r.id===raw.id?[oldRow,newRow]:[r])};
   }else i={...i,items:i.items.map(r=>r.id===raw.id?{...r,unitPrice:price,singleUnitPrice:price,total:nextTotal}:r)};
   if(delta<0){
    const amount=-delta,debtApplied=Math.min(amount,before.remaining);
    const record:SalesReturnRecord={id,...(request.origin?{origin:request.origin}:{}),kind:"credit-note",invoiceId:i.id,invoiceNumber:i.invoiceNumber,customerId:i.customerId,customerName:i.customerName,at:request.at,reason:"تعديل سعر · "+name+" · "+request.reason,lines:[],amount,gross:amount,discount:0,before:before.remaining,debtApplied,after:money(before.remaining-debtApplied),refundAmount:0,creditAmount:money(amount-debtApplied),method:"",requestKey:key};
    i={...i,salesReturns:[...(i.salesReturns||[]),record]};returnId=id;
   }
  }
  const after=totals(i),delta=money(after.sales-before.sales);
  if(after.sales<0)throw Error("لا يمكن أن تصبح قيمة الفاتورة سالبة.");
  if(delta>0&&before.paid>before.sales)i=consumeCredit(i,Math.min(delta,money(before.paid-before.sales)),id,request.at);
  if(st.kind!=="return")i=adjustPlan(i,before.remaining,after.remaining,id,request.installmentDate);
  i=recalc(i);
  steps.push({id,rollback:captureMovementRollback(priorInvoice,i),kind:st.kind,lineId,name,quantityBefore:qb,quantityAfter:qa,...(group?{invoiceQuantityBefore:group.row.quantity,invoiceQuantityAfter:roundQty(group.row.quantity+qa-qb)}:{}),unitPriceBefore:pb,unitPriceAfter:pa,discount,delta,before:before.sales,after:after.sales,paid:after.paid,stockIn,stockOut,...(returnId?{returnId}:{}),...(st.kind==="return"?{condition:st.disposition}:{})});
 }
 let end=totals(i),refund=money(request.refundAmount||0);
 if(refund<0||refund>money(Math.max(0,end.paid-end.sales)))throw Error("المبلغ المردود يتجاوز حق العميل.");
 if(refund){
   if(!request.refundMethod?.trim())throw Error("حدد طريقة رد المبلغ الفعلي.");
   let pending=refund;
   for(const r of i.salesReturns||[]){
    const amount=Math.min(pending,availableCredit(r));if(!amount)continue;
    i=settleReturnCredit(i,undefined,{id:request.id+"-refund-"+r.id,at:request.at,returnId:r.id,kind:"refund",amount,method:request.refundMethod}).source;
    pending=money(pending-amount);if(!pending)break;
   }
   if(pending)throw Error("لا يوجد رصيد دائن موثق يكفي للرد.");
   end=totals(i);
 }
 if(i.invoiceExtras?.settlementMode==="cash"&&end.remaining>0){
  if(!request.allowCreditSale)throw Error("ظهر فرق مستحق على فاتورة نقدية. أكد تسجيل الفرق كآجل ثم سدده من تبويب تسديد.");
  i={...i,invoiceExtras:{...i.invoiceExtras,settlementMode:"free",paymentStatus:end.paid>0?"مدفوعة جزئياً":"غير مدفوعة"}};
 }
 const batch:MovementBatch={...(request.origin?{origin:request.origin}:{}),id:request.id,at:request.at,reason:request.reason.trim(),requestKey:key,steps,before:original.sales,after:end.sales,paid:end.paid,remaining:end.remaining,credit:money(Math.max(0,end.paid-end.sales)),refund,...(request.printSnapshot?{printSnapshot:request.printSnapshot}:{})};
 return {invoice:{...recalc(i),invoiceMovements:[...(i.invoiceMovements||[]),batch]},products:[...updates.values()],batch,duplicate:false};
}
