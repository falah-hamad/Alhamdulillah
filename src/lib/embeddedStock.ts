import {accountingIdentity} from "./accountingIdentity";
import type {AccountingSheet,AccountingSheetRow,Customer,Product,ProductStockMovement} from "../types";
import {getCustomerAccountingSheets,flattenAccountingSheets} from "./accountingSheets";
const round=(n:number)=>Math.round(n*1e8)/1e8;
const amount=(v:unknown)=>Number(v)||0;
const saleRow=(r:AccountingSheetRow)=>!!r.productId&&!r.sheetReference&&!r.isSeparator&&!r.isSalesReturnAdjustment&&r.quantity>0;
const financial=(r:AccountingSheetRow)=>JSON.stringify([r.id,r.productId||"",r.quantity,r.unitPrice,r.total,!!r.isSalesReturnAdjustment]);
const history=(s:AccountingSheet)=>accountingIdentity({movements:s.invoiceMovements||[],returns:s.salesReturns||[],base:s.salesReturnBase,managed:(s.invoiceExtras?.installmentPayments||[]).filter(p=>p.returnSettlement).map(p=>[p.id,p.amount,p.salesReturnId,p.returnCreditTransfer||false]),adjustments:s.rows.filter(r=>r.isSalesReturnAdjustment).map(financial)});
export function accountingVersion(c:Customer){
 const value={sheets:getCustomerAccountingSheets(c),customerPayments:c.accountingSheetPayments||[],deletedSheets:c.deletedAccountingSheets||[]};
 return accountingIdentity(value);
}
export function prepareEmbeddedStockSave(previous:Customer,next:Customer,products:Product[],opId:string,at:string,postStock:boolean):{customer:Customer;products:Product[]}{
 if(previous.id!==next.id)throw Error("مرجع العميل غير صحيح.");
 const oldSheets=getCustomerAccountingSheets(previous),incoming=getCustomerAccountingSheets(next);
 const oldById=new Map(oldSheets.map(s=>[s.id,s]));
 const updates=new Map<string,Product>(),deltas=new Map<string,number>(),moves=new Map<string,ProductStockMovement[]>();
 if(incoming.some(s=>previous.deletedAccountingSheets?.some(a=>a.sheet.id===s.id)))throw Error("الفاتورة محذوفة ولا يمكن إعادتها من حفظ قديم.");
 if(new Set(incoming.map(s=>s.id)).size!==incoming.length)throw Error("تكرر مرجع الفاتورة.");
 const movement=(sheetId:string,row:AccountingSheetRow,delta:number)=>{
   if(!delta)return;
   const p=products.find(p=>p.id===row.productId&&!p.isDeleted);
   if(!p)throw Error("الصنف "+row.details+" غير متاح في المخزون.");
   deltas.set(p.id,round((deltas.get(p.id)||0)+delta));
   const rows=moves.get(p.id)||[];
   rows.push({id:opId+"-"+sheetId+"-"+row.id+(delta>0?"-return":"-sale"),type:delta>0?"return":"sale",quantity:delta,createdAt:at,
     referenceId:sheetId,customerName:next.name,note:(delta>0?"تصحيح كمية":"بيع من فاتورة الدفتر")+" · "+row.details,
     ...(Number.isFinite(row.unitCost)?{unitCost:row.unitCost}: {})});
   moves.set(p.id,rows);
 };
 for(const old of oldSheets){
   if(!incoming.some(s=>s.id===old.id)&&(old.invoiceMovements?.length||old.salesReturns?.length||old.invoiceExtras?.installmentPayments?.some(p=>p.returnSettlement)||old.rows.some(r=>amount(r.stockPostedQuantity)>0)))throw Error("لا يمكن حذف فاتورة لها حركة مخزون أو تسوية مرتجع موثّقة. استخدم المستند المرتبط.");
 }
 const sheets=incoming.map(sheet=>{
   const old=oldById.get(sheet.id),oldRows=old?.rows||[];
   const priorById=new Map(oldRows.map(r=>[r.id,r]));
   if(new Set(sheet.rows.map(r=>r.id)).size!==sheet.rows.length)throw Error("تكرر مرجع الصنف في الفاتورة.");
   if(old&&history(old)!==history(sheet))throw Error("تغيّر سجل المرتجعات أو تسوياته. أعد فتح الفاتورة.");
   if(!old&&(sheet.invoiceMovements?.length||sheet.salesReturns?.length||sheet.invoiceExtras?.installmentPayments?.some(p=>p.returnSettlement)||sheet.rows.some(r=>r.isSalesReturnAdjustment)))throw Error("لا يمكن نسخ حركة مرتجع إلى فاتورة جديدة.");
   if(old?.salesReturns?.length){
     const protectedIds=new Set(old.salesReturns.flatMap(r=>r.protectedReceiptIds||(old.invoiceExtras?.installmentPayments||[]).filter(p=>!p.returnSettlement&&!p.cancelledAt).map(p=>p.id)));
     for(const receipt of old.invoiceExtras?.installmentPayments||[]){
       if(!protectedIds.has(receipt.id))continue;
       const n=sheet.invoiceExtras?.installmentPayments?.find(p=>p.id===receipt.id);
       if(!n||n.amount!==receipt.amount||n.date!==receipt.date||n.method!==receipt.method||n.cancelledAt!==receipt.cancelledAt)throw Error("هذا التسديد مرتبط بمرتجع معتمد. لا يمكن تغييره دون عكس التسوية.");
     }
     const returned=new Set(old.salesReturns.flatMap(r=>r.lines.map(l=>l.lineId)));
     if((old.invoiceExtras?.discountMode||"amount")!==(sheet.invoiceExtras?.discountMode||"amount")||amount(old.invoiceExtras?.discountValue)!==amount(sheet.invoiceExtras?.discountValue))throw Error("لا تعدّل الخصم التاريخي لفاتورة لها مرتجعات؛ أصدر إشعاراً مستقلاً.");
     for(const row of oldRows.filter(r=>returned.has(r.id)||r.isSalesReturnAdjustment)){
       const fresh=sheet.rows.find(r=>r.id===row.id);
       if(!fresh||financial(fresh)!==financial(row))throw Error("لا يمكن تغيير بند أو تسوية مرتبطة بمرتجع معتمد.");
     }
   }
   // Preserve protected allocations, even when a stale editor tries to drop them.
   for(const p of old?.invoiceExtras?.installmentAgreement?.installments||[]){
     if(!p.returnCreditApplied)continue;
     const plan=sheet.invoiceExtras?.installmentAgreement?.id===old?.invoiceExtras?.installmentAgreement?.id?sheet.invoiceExtras?.installmentAgreement:sheet.invoiceExtras?.closedPlans?.find(a=>a.id===old?.invoiceExtras?.installmentAgreement?.id);
     const n=plan?.installments.find(i=>i.id===p.id);
     if(!n||n.amount!==p.amount||n.dueDate!==p.dueDate||n.returnCreditApplied!==p.returnCreditApplied)throw Error("لا يمكن تغيير قسط مرتبط بتسوية مرتجع.");
   }
   // Other invoice/category saves must not re-adopt, revalidate or rewrite the
   // stock markers of a historical, financially unchanged invoice.
   const audit=old?{invoiceMovements:old.invoiceMovements,salesReturns:old.salesReturns,salesReturnBase:old.salesReturnBase}:{};
   if(old&&accountingIdentity(old.rows)===accountingIdentity(sheet.rows))return {...sheet,...audit,rows:old.rows};
   const rows=sheet.rows.map(row=>{
     const prior=priorById.get(row.id);
     const previousPosted=amount(prior?.stockPostedQuantity);
     const {stockPostedQuantity:_discard,stockPostedProductId:_discardProduct,...clean}=row;
     if(!saleRow(row)){
       if(previousPosted>0){
         if(!postStock)throw Error("استخدم تعديل الفاتورة لتصحيح كمية البضاعة.");
         movement(sheet.id,prior!,previousPosted);
       }
       return clean;
     }
     const qty=Number(row.quantity);
     if(!Number.isFinite(qty)||qty<=0||round(qty)!==qty)throw Error("كمية الصنف غير صالحة.");
     if(prior?.productId&&prior.productId!==row.productId)throw Error("لا تغيّر ارتباط صنف محفوظ. أضف بنداً جديداً وصحح القديم.");
     const same=prior?.productId===row.productId;
     // A historical row is never posted retroactively. Only documented new quantities are deducted.
     const oldQty=same&&prior&&saleRow(prior)?amount(prior.quantity):0;
     const oldManual=prior&&!prior.productId&&!!prior.details?.trim()&&amount(prior.total)>0;
     if(oldManual)throw Error("هذا بند قديم غير مرتبط بحركة مخزون. أضف صنفاً جديداً بدلاً من تحويله.");
     let posted=same?Math.min(previousPosted,oldQty):0;
     if(!postStock){
       if(posted&&qty!==oldQty)throw Error("احفظ كمية الصنف من تعديل الفاتورة.");
       return posted>0?{...clean,stockPostedQuantity:posted,stockPostedProductId:row.productId}:clean;
     }
     const diff=round(qty-oldQty);
     if(diff>0){movement(sheet.id,row,-diff);posted=round(posted+diff);}
     if(diff<0){const restore=Math.min(posted,-diff);movement(sheet.id,prior||row,restore);posted=round(posted-restore);}
     return posted>0?{...clean,stockPostedQuantity:posted,stockPostedProductId:row.productId}:clean;
   });
   for(const oldRow of oldRows){
     if(sheet.rows.some(r=>r.id===oldRow.id)||!amount(oldRow.stockPostedQuantity))continue;
     if(!postStock)throw Error("استخدم تعديل الفاتورة لإعادة الكمية الموثّقة.");
     movement(sheet.id,oldRow,amount(oldRow.stockPostedQuantity));
   }
   return {...sheet,...audit,rows};
 });
 for(const [id,delta] of deltas){
   const product=products.find(p=>p.id===id)!;
   const qty=round(Number(product.quantity)+delta);
   if(!Number.isFinite(qty)||qty<0)throw Error("المخزون لا يكفي للصنف "+product.name+".");
   updates.set(id,{...product,quantity:qty,stockMovements:[...(moves.get(id)||[]),...(product.stockMovements||[])].slice(0,250)});
 }
 return {customer:{...next,accountingSheets:sheets,accountingSheetRows:flattenAccountingSheets(sheets)},products:[...updates.values()]};
}
