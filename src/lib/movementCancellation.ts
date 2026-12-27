import type {Invoice,InvoiceItem,Product,ProductStockMovement,AccountingInvoiceExtras} from "../types";
import type {MovementBatch,MovementResult,MovementRequest} from "./invoiceMovements";
import {accountingIdentity} from "./accountingIdentity";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";
import {applySalesReturn,availableCredit,returnUnavailable,returnVersion,type SalesReturnRecord} from "./salesReturns";
import {allocateInstallmentPayments} from "../components/AccountingInstallmentSchedule";
import {invoiceInstallmentRemaining} from "./returnInstallments";

const money=(n:number)=>Math.round(n*100)/100, qty=(n:number)=>Math.round(n*1e8)/1e8;
const equal=(a:unknown,b:unknown)=>accountingIdentity(a)===accountingIdentity(b);
const fail=(s:string):never=>{throw Error(s)};
type Change<T>={id:string;index:number;before?:T;after?:T};
const extraKeys=["discountMode","discountValue","installmentAgreement","settlementMode","paymentStatus"] as const;
type Extras=Pick<AccountingInvoiceExtras,typeof extraKeys[number]>;
type ExtraChange={key:typeof extraKeys[number];before?:Extras[typeof extraKeys[number]];after?:Extras[typeof extraKeys[number]]};
export type MovementRollback={
 rows:Change<InvoiceItem>[];returns:Change<SalesReturnRecord>[];extras:ExtraChange[];
 plan?:{before?:Invoice["installments"];after?:Invoice["installments"]};
};
export type MovementCancellation={id:string;at:string;reason:string;delta:number;before?:number;after?:number;paid?:number;remaining?:number;archivedReturn?:SalesReturnRecord;stock:{productId:string;quantity:number;name:string}[]};
function diff<T extends {id:string}>(before:T[],after:T[]):Change<T>[]{
 const ids=new Set([...before,...after].map(r=>r.id));
 return [...ids].flatMap(id=>{
  const b=before.find(r=>r.id===id),a=after.find(r=>r.id===id);
  return equal(b,a)?[]:[{id,index:b?before.indexOf(b):after.indexOf(a!),...(b?{before:b}:{}),...(a?{after:a}:{})}];
 });
}
const normalizedRows=(i:Invoice)=>i.embeddedSheetId?i.items.map(r=>({...r,unit:r.unit||""})):i.items;
export function captureMovementRollback(before:Invoice,after:Invoice):MovementRollback{
 const extras:ExtraChange[]=extraKeys.flatMap(key=>equal(before.invoiceExtras?.[key],after.invoiceExtras?.[key])?[]:[{key,before:before.invoiceExtras?.[key],after:after.invoiceExtras?.[key]}]);
 return {rows:diff(normalizedRows(before),normalizedRows(after)),returns:diff(before.salesReturns||[],after.salesReturns||[]),extras,...(!before.embeddedSheetId&&!equal(before.installments,after.installments)?{plan:{before:before.installments,after:after.installments}}:{})};
}
function undoChanges<T extends {id:string}>(current:T[],changes:Change<T>[],what:string){
 const next=[...current];
 for(const c of changes){
  const actual=next.find(r=>r.id===c.id);
  if(!equal(actual??null,c.after??null))fail("لا يمكن إلغاء هذه الحركة الآن: "+what+" مرتبط بتغيير لاحق. ألغِ الحركة المرتبطة أو راجعها أولاً.");
  if(actual){const index=next.indexOf(actual);if(c.before)next[index]=c.before;else next.splice(index,1)}
  else if(c.before)next.splice(Math.min(c.index,next.length),0,c.before);
 }
 return next;
}
function undoSnapshot(i:Invoice,s:MovementRollback){
 // Never roll back actual receipts or transfers. Financial settlements must be reversed separately.
 if(s.rows.some(c=>[c.before,c.after].some(r=>r?.isPaymentRow||r?.isSeparator)))fail("الحركة مرتبطة بتسديد أو رد مبلغ فعلي؛ راجع التسوية أولاً.");
 const items=undoChanges(normalizedRows(i),s.rows,"بند الفاتورة");
 const salesReturns=undoChanges(i.salesReturns||[],s.returns,"رصيد المرتجع");
 const invoiceExtras={...i.invoiceExtras};
 for(const c of s.extras){
  if(!equal(invoiceExtras[c.key]??null,c.after??null))fail("تغيرت اتفاقية السداد أو الخصم بعد الحركة؛ راجعها أولاً.");
  if(c.before==null)delete invoiceExtras[c.key];else Object.assign(invoiceExtras,{[c.key]:c.before});
 }
 if(s.plan&&!equal(i.installments??null,s.plan.after??null))fail("تغير جدول الأقساط أو سُدد قسط بعد الحركة.");
 const next={...i,items,salesReturns,...(i.invoiceExtras||s.extras.length?{invoiceExtras}:{}),...(s.plan?{installments:s.plan.before}: {})};
 if(i.embeddedSheetId&&s.extras.some(c=>c.key==="installmentAgreement")){
  // Preserve actual allocated payments. Only the plan adjustments are restored.
  const plan=next.invoiceExtras?.installmentAgreement;
  if(plan)next.installments=allocateInstallmentPayments(plan,(next.invoiceExtras?.installmentPayments||[]).filter(p=>!p.cancelledAt)).map(r=>({
   id:r.id,amount:r.amount,dueDate:r.dueDate,paidAmount:r.allocated/100,status:r.allocated/100>=r.amount?"paid":r.allocated?"partial":"due",...(r.returnCreditApplied?{returnCreditApplied:r.returnCreditApplied}:{})
  }));else next.installments=undefined;
 }
 return next;
}
function undoLegacyReturn(i:Invoice,r:SalesReturnRecord,products:Product[]=[]){
 if(r.refundAmount||r.creditSettlements?.length)fail("المرتجع مرتبط برد مبلغ أو استخدام رصيد دائن؛ سوِّ هذه العمليات أولاً.");
 if(r.posStamp||i.pos)fail("استخدم مسار إلغاء مرتجع نقاط البيع.");
 if(r.rollback){
  const restored=undoSnapshot(i,r.rollback);
  return {...restored,salesReturns:(restored.salesReturns||[]).filter(x=>x.id!==r.id)};
 }
 if(!i.embeddedSheetId&&!i.invoiceExtras){
  const base=i.salesReturnBase;
  if(!base||base.capturedAt!==r.at||i.salesReturns?.length!==1||(i.invoiceMovements||[]).some(b=>b.steps.some(s=>!s.cancelled)))fail("المرتجع القديم لا يحتفظ بنسخة آمنة قابلة للإلغاء من هذا المسار.");
  const prior:Invoice={...i,items:base!.items,invoiceExtras:base!.invoiceExtras,installments:base!.installments,salesReturns:[],invoiceMovements:[],grandTotal:base!.total,paidAmount:base!.paid,remainingAmount:Math.max(0,base!.total-base!.paid)};
  const replay=applySalesReturn(prior,products,{id:r.id,at:r.at,reason:r.reason,lines:r.lines.map(l=>({lineId:l.lineId,quantity:l.quantity,disposition:l.disposition})),refundAmount:0,method:"",expected:returnVersion(prior),...(r.kind==="credit-note"&&!r.lines.length?{creditOnlyAmount:r.amount}:{}),captureRollback:false});
  if(replay.record.amount!==r.amount||!equal(replay.record.lines.map(l=>[l.lineId,l.quantity,l.amount]),r.lines.map(l=>[l.lineId,l.quantity,l.amount])))fail("لم تتطابق تفاصيل المرتجع مع الفاتورة الأصلية.");
  const rollback=captureMovementRollback(prior,replay.invoice);
  // The original record may predate quantity snapshots: prove against the rows, not the new document shape.
  const restored=undoSnapshot(i,{...rollback,returns:[]});
  return {...restored,salesReturns:[]};
 }
 const adjustment=i.items.find(x=>x.isSalesReturnAdjustment&&x.salesReturnId===r.id);
 if(!adjustment||adjustment.total!==-r.amount)fail("لا يوجد قيد مرتجع مطابق؛ لا يمكن إلغاؤه بأمان.");
 // Refuse if a later repricing split the original lot, or if the physical line no longer exists.
 for(const line of r.lines){
  const raw=i.items.find(x=>x.id===line.lineId);
  if(!raw||raw.productId!== (line.productId||undefined)&&!!line.productId||raw.quantity<line.quantity||raw.total<line.gross)fail("البند المرتجع تغير بعد تسجيله؛ راجع الحركات اللاحقة.");
  if((i.invoiceMovements||[]).some(b=>b.steps.some(s=>!s.cancelled&&s.kind==="price"&&s.lineId===line.lineId&&b.at>=r.at&&s.returnId!==r.id)))fail("هناك تعديل سعر لاحق مرتبط بهذا المرتجع.");
 }
 let next={...i,items:i.items.filter(x=>x!==adjustment),salesReturns:(i.salesReturns||[]).filter(x=>x.id!==r.id)};
 if(r.installmentAllocations?.length){
  const allocations=new Map(r.installmentAllocations.map(x=>[x.installmentId,x.amount]));
  if(!i.installments?.length)fail("اتفاقية التقسيط الأصلية لم تعد متاحة.");
  for(const [id,amount] of allocations){
   const row=i.installments!.find(x=>x.id===id);
   if(!row||Number(row.returnCreditApplied||0)<amount)fail("تغيرت تسوية الأقساط المرتبطة بالمرتجع.");
  }
  next.installments=i.installments!.map(x=>({...x,returnCreditApplied:money((x.returnCreditApplied||0)-(allocations.get(x.id)||0))}));
  const a=i.invoiceExtras?.installmentAgreement;
  if(a)next.invoiceExtras={...i.invoiceExtras,installmentAgreement:{...a,installments:a.installments.map(x=>({...x,returnCreditApplied:money((x.returnCreditApplied||0)-(allocations.get(x.id)||0))}))}};
 }
 return next;
}
function undoLegacyStep(i:Invoice,b:MovementBatch,s:MovementResult,products:Product[]){
 const r=s.returnId?(i.salesReturns||[]).find(r=>r.id===s.returnId):undefined;
 if(s.kind==="return"){if(!r)fail("مستند المرتجع غير موجود.");return undoLegacyReturn(i,r!,products)}
 if(i.installments?.length||i.invoiceExtras?.installmentAgreement)fail("هذه الحركة القديمة لا تحفظ تفاصيل توزيع الأقساط قبلها؛ يلزم تسوية مرتبطة بدلاً من الحذف.");
 if((i.salesReturns||[]).some(r=>r.creditSettlements?.some(x=>x.id.startsWith(s.id+"-offset-"))))fail("الحركة استعملت رصيد مرتجع سابق؛ يلزم تسوية مرتبطة.");
 const raw=i.items.find(x=>x.id===s.lineId);
 if(!raw)fail("البند تغير أو حُذف بعد الحركة.");
 const later=(i.invoiceMovements||[]).some(x=>x.steps.some(y=>!y.cancelled&&y.id!==s.id&&y.lineId===s.lineId&&(x.at>b.at||x.at===b.at&&(i.invoiceMovements||[]).indexOf(x)>(i.invoiceMovements||[]).indexOf(b)||x.id===b.id&&x.steps.indexOf(y)>b.steps.indexOf(s))));
 if(later)fail("توجد حركة لاحقة على نفس البند؛ ألغها أولاً.");
 if((i.salesReturns||[]).some(x=>x.id!==s.returnId&&x.lines.some(l=>l.lineId===s.lineId)))fail("البند مرتبط بمرتجع آخر؛ راجع المرتجع أولاً.");
 if(s.kind==="add"||s.kind==="increase"){
  const delta=qty(s.quantityAfter-s.quantityBefore),separate=raw!.id===s.id;
  if(delta<=0||raw!.quantity!==(separate?delta:s.quantityAfter)||raw!.unitPrice!==s.unitPriceAfter||raw!.total<s.delta)fail("كمية أو سعر البند تغيّر بعد الحركة.");
  if(separate){if(raw!.total!==s.delta)fail("مبلغ البند لا يطابق الحركة.");return {...i,items:i.items.filter(x=>x.id!==raw!.id)}}
  const remain=money(raw!.total-s.delta),q=qty(raw!.quantity-delta);
  if(q<=0||Math.abs(remain-money(q*s.unitPriceBefore))>0.01)fail("لم تتطابق القيمة السابقة للبند.");
  const restored={...raw!,quantity:q,total:remain,unitPrice:s.unitPriceBefore,singleUnitPrice:s.unitPriceBefore,...(raw!.stockPostedQuantity!==undefined?{stockPostedQuantity:qty(raw!.stockPostedQuantity-delta)}:{})};
  if(Number(restored.stockPostedQuantity||0)<0)fail("حركة المخزون السابقة غير موثقة.");
  return {...i,items:i.items.map(x=>x.id===raw!.id?restored:x)};
 }
 if(r?.creditSettlements?.length||r?.refundAmount)fail("تعديل السعر مرتبط بتسوية مالية.");
 if(raw!.quantity!==s.quantityAfter||raw!.unitPrice!==s.unitPriceAfter||i.items.some(x=>x.id===s.id+"-repriced"))fail("تغير البند أو انقسم بعد تعديل السعر.");
 const total=money(raw!.total-s.delta);
 if(total<0||Math.abs(total-money(raw!.quantity*s.unitPriceBefore))>raw!.quantity*.005+.011)fail("السعر السابق لا يمكن التحقق منه.");
 return {...i,items:i.items.map(x=>x.id===raw!.id?{...x,total,unitPrice:s.unitPriceBefore,singleUnitPrice:s.unitPriceBefore}:x),salesReturns:(i.salesReturns||[]).filter(x=>x.id!==s.returnId)};
}
type Target={id:string;batch?:MovementBatch;step?:MovementResult;record?:SalesReturnRecord};
function targets(i:Invoice):Target[]{
 const linked=new Set<string>();
 const list:Target[]=[];
 for(const batch of i.invoiceMovements||[])for(const step of batch.steps){
  if(step.returnId)linked.add(step.returnId);
  if(!step.cancelled)list.push({id:step.id,batch,step,record:i.salesReturns?.find(r=>r.id===step.returnId)});
 }
 for(const record of i.salesReturns||[])if(!linked.has(record.id))list.push({id:record.id,record});
 return list.sort((a,b)=>(a.batch?.at||a.record!.at).localeCompare(b.batch?.at||b.record!.at));
}
function expectedStock(t:Target){
 const s=t.step,r=t.record;
 if(s&&(s.kind==="add"||s.kind==="increase")&&s.stockOut)return [{id:s.id+"-out",quantity:-s.stockOut}];
 return (r?.lines||[]).flatMap(l=>l.disposition==="restock"||l.disposition==="damaged"?[
  {id:r!.id+"-"+l.lineId+"-in",quantity:l.quantity,productId:l.productId},
  ...(l.disposition==="damaged"?[{id:r!.id+"-"+l.lineId+"-damaged",quantity:-l.quantity,productId:l.productId}]:[])
 ]:[]);
}
export function cancellationProductIds(i:Invoice,ids:string[]){
 return [...new Set(targets(i).filter(t=>ids.includes(t.id)).flatMap(t=>[
  ...(t.record?.lines.map(l=>l.productId)||[]),...i.items.filter(r=>r.id===t.step?.lineId).map(r=>r.productId),
  ...(t.step?.rollback?.rows.flatMap(c=>[c.before?.productId,c.after?.productId])||[])
 ]).filter((x):x is string=>!!x))];
}
export function applyMovementCancellation(source:Invoice,products:Product[],request:MovementRequest){
 const ids=request.cancelIds||[],reason=request.reason.trim();
 const existing=(source.invoiceMovements||[]).find(b=>b.steps.some(s=>s.cancelled?.id===request.id)||b.cancelled?.id===request.id);
 if(existing){const matches=(source.invoiceMovements||[]).flatMap(b=>[...b.steps.filter(s=>s.cancelled?.id===request.id).map(s=>({id:s.id,reason:s.cancelled!.reason})),...(b.cancelled?.id===request.id?[{id:b.archivedReturn!.id,reason:b.cancelled.reason}]:[])]);
  if(matches.length!==ids.length||matches.some(x=>!ids.includes(x.id)||x.reason!==reason))fail("رقم الإلغاء مستخدم ببيانات مختلفة.");
  return {invoice:source,products:[] as Product[],batch:existing,duplicate:true};
 }
 const blocked=returnUnavailable(source,true);if(blocked)fail(blocked);
 if(request.expected!==returnVersion(source)+"|"+JSON.stringify((source.invoiceMovements||[]).map(b=>b.id)))fail("تغيرت الفاتورة؛ أعد اختيار الحركات.");
 if(request.steps.length||!request.id||!reason||!Number.isFinite(Date.parse(request.at))||!ids.length||new Set(ids).size!==ids.length)fail("حدد الحركات وسبب الإلغاء.");
 if(ids.length>100)fail("يمكن إلغاء 100 حركة في عملية واحدة؛ قسّم الإلغاء إلى مجموعات أصغر.");
 const selected=targets(source).filter(t=>ids.includes(t.id)).reverse();
 if(selected.length!==ids.length)fail("بعض الحركات غير متاحة أو ملغاة سابقاً.");
 let i=source;const updates=new Map<string,Product>();let last:MovementBatch|undefined;
 for(const target of selected){
  const batch=target.batch,s=target.step,r=i.salesReturns?.find(r=>r.id===target.record?.id);
  if(batch?.refund||r?.refundAmount||r?.creditSettlements?.some(c=>c.kind!=="offset"))fail("الحركة مرتبطة برد مبلغ أو تسوية مع فاتورة أخرى؛ لا يجوز إلغاء المبلغ الفعلي دون تسوية.");
  const before=getInvoiceLedgerTotals(i);
  const moves=expectedStock({...target,record:r}),byProduct=new Map<string,{p:Product;entries:ProductStockMovement[]}>();
  for(const expected of moves){
   const matches=products.filter(p=>!p.isDeleted&&(!("productId" in expected)||p.id===expected.productId)&&p.stockMovements?.some(m=>m.id===expected.id&&m.quantity===expected.quantity));
   if(matches.length!==1)fail("تعذر التحقق من حركة المخزون الأصلية؛ لا يمكن عكس كمية بالتخمين.");
   const p=updates.get(matches[0].id)||matches[0],original=matches[0].stockMovements!.find(m=>m.id===expected.id)!;
   const data=byProduct.get(p.id)||{p,entries:[]};
   data.entries.push({id:request.id+"-"+original.id,type:"adjustment",quantity:-original.quantity,createdAt:request.at,referenceId:target.id,customerName:i.customerName,unitCost:original.unitCost,note:"إلغاء حركة خاطئة · "+reason});byProduct.set(p.id,data);
  }
  const stock:MovementCancellation["stock"]=[];
  for(const {p,entries} of byProduct.values()){
   const delta=qty(entries.reduce((n,x)=>n+x.quantity,0)),next=qty(p.quantity+delta);
   updates.set(p.id,{...p,quantity:next,stockMovements:[...entries,...(p.stockMovements||[])].slice(0,250)});
   stock.push({productId:p.id,quantity:delta,name:p.name});
  }
  const afterInvoice=s?.rollback?undoSnapshot(i,s.rollback):s?undoLegacyStep(i,batch!,s,products):undoLegacyReturn(i,r!,products);
  if(!i.embeddedSheetId&&typeof i.salesReturnProjectionStart==="number"){
   const prefix=new Set((i.salesReturns||[]).slice(0,i.salesReturnProjectionStart).map(r=>r.id));
   afterInvoice.salesReturnProjectionStart=(afterInvoice.salesReturns||[]).filter(r=>prefix.has(r.id)).length;
  }
  if(afterInvoice.invoiceExtras?.installmentAgreement){
   const agreement=afterInvoice.invoiceExtras.installmentAgreement;
   afterInvoice.installments=allocateInstallmentPayments(agreement,(afterInvoice.invoiceExtras.installmentPayments||[]).filter(p=>!p.cancelledAt)).map(r=>({id:r.id,amount:r.amount,dueDate:r.dueDate,paidAmount:r.allocated/100,status:r.allocated/100>=r.amount?"paid":r.allocated?"partial":"due",...(r.returnCreditApplied?{returnCreditApplied:r.returnCreditApplied}:{})}));
  }
  const after=getInvoiceLedgerTotals(afterInvoice),delta=s?-s.delta:r!.amount;
  if(money(after.sales-before.sales)!==money(delta)||money(after.paid)!==money(before.paid))fail("لم تتطابق التسوية المالية مع الحركة؛ لم يُحفظ أي تغيير.");
  if(after.sales<0)fail("قيمة الفاتورة بعد الإلغاء غير صالحة.");
  if(afterInvoice.embeddedSheetId||afterInvoice.invoiceExtras){
   const records=afterInvoice.salesReturns||[],start=afterInvoice.embeddedSheetId?0:afterInvoice.salesReturnProjectionStart??records.length;
   const sums=new Map<string,number>();
   for(const l of records.slice(start).flatMap(r=>r.lines))sums.set(l.lineId,qty((sums.get(l.lineId)||0)+l.quantity));
   for(const [id,q] of sums){
    const raw=afterInvoice.items.find(x=>x.id===id);
    if(!raw||raw.quantity+1e-8<q)fail("توجد حركة ترجيع لاحقة تعتمد على هذه البضاعة؛ ألغِ الحركة المرتبطة أولاً.");
   }
  }
  for(const old of i.installments||[]){
   if(!old.paidAmount)continue;
   const next=afterInvoice.installments?.find(x=>x.id===old.id);
   if(!next||next.paidAmount!==old.paidAmount||next.amount!==old.amount||next.dueDate!==old.dueDate)fail("لا يمكن تغيير قسط عليه تسديد فعلي؛ راجع التسديدات المرتبطة أولاً.");
  }
  if(afterInvoice.installments?.length&&money(afterInvoice.installments.reduce((n,x)=>n+invoiceInstallmentRemaining(x),0))!==money(after.remaining))fail("الأقساط المرتبطة لم تعد تتطابق مع الرصيد؛ راجع التسديدات أولاً.");
  const cancelled:MovementCancellation={id:request.id,at:request.at,reason,delta,before:before.sales,after:after.sales,paid:after.paid,remaining:after.remaining,stock,...(r?{archivedReturn:r}:{})};
  i={...afterInvoice,grandTotal:money(after.sales),paidAmount:money(after.paid),remainingAmount:money(after.remaining)};
  if(s){i.invoiceMovements=(i.invoiceMovements||[]).map(b=>b.id===batch!.id?{...b,steps:b.steps.map(st=>st.id===s.id?{...st,cancelled}:st)}:b);last=i.invoiceMovements.find(b=>b.id===batch!.id)}
  else{last={id:"cancelled-"+r!.id,at:r!.at,reason:r!.reason,requestKey:r!.requestKey,steps:[],before:before.sales,after:after.sales,paid:after.paid,remaining:after.remaining,credit:Math.max(0,after.paid-after.sales),refund:0,archivedReturn:r!,cancelled:{...cancelled,archivedReturn:undefined}};i.invoiceMovements=[...(i.invoiceMovements||[]),last]}
 }
 // Validate the final atomic group, not an intermediate reversal. Two
 // selected movements may offset the same product or customer credit.
 for(const p of updates.values())if(p.quantity<0)fail("المخزون الحالي لا يكفي لإلغاء حركة "+p.name+".");
 const before=getInvoiceLedgerTotals(source),after=getInvoiceLedgerTotals(i);
 const credit=(v:Invoice)=>money((v.salesReturns||[]).reduce((n,x)=>n+availableCredit(x),0));
 if(money(Math.max(0,after.paid-after.sales)-Math.max(0,before.paid-before.sales))!==money(credit(i)-credit(source)))fail("سينشأ أو يتغير رصيد للعميل غير مسوّى؛ راجع التسديدات أولاً.");
 return {invoice:i,products:[...updates.values()],batch:last!,duplicate:false};
}
