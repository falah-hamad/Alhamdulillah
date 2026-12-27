import type {AccountingSheet,Customer,Invoice,Product,ProductStockMovement} from "../types";
import {accountingIdentity} from "./accountingIdentity";
import {getCustomerAccountingSheets,flattenAccountingSheets} from "./accountingSheets";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";
import {statementPaid} from "./sheetReferences";
import {hasIncomingInvoiceReference} from "./salesReturns";

export type InvoiceDeletionRequest={id:string;at:string;reason:string;expected:string};
export type InvoiceDeletionProof={id:string;at:string;reason:string;total:number;stock:{productId:string;name:string;quantity:number}[]};
export type DeletedAccountingSheet={sheet:AccountingSheet;proof:InvoiceDeletionProof};
const qty=(q:number)=>Math.round(q*1e8)/1e8;
const money=(n:number)=>Math.round(n*100)/100;
const sale=(r:Invoice["items"][number])=>!r.isSeparator&&!r.isPaymentRow&&!r.isRemainingRow&&!r.isSalesReturnAdjustment&&!r.isDiscountRow&&!r.sheetReference&&!!r.productId&&r.quantity>0;
export function deletionVersion(i:Invoice){return accountingIdentity({id:i.id,items:i.items,extras:i.invoiceExtras,returns:i.salesReturns,movements:i.invoiceMovements,paid:i.paidAmount,total:i.grandTotal,deleted:i.isDeleted});}
export function invoiceDeletionBlocked(i:Invoice){
 if(i.isDeleted)return "الفاتورة محذوفة بالفعل.";
 if(i.pos||i.inventoryDeductedByOrder||i.sourceSalesOrderId)return "ألغِ الفاتورة من مسار نقطة البيع أو أمر البيع المرتبط بها أولاً.";
 if(i.salesReturns?.length||i.invoiceMovements?.some(b=>b.steps.some(s=>!s.cancelled)))return "ألغِ جميع الحركات والمرتجعات المعتمدة من سجل الحركات أولاً، ثم ارجع لحذف الفاتورة.";
 if(i.embeddedReturnBlocked)return i.embeddedReturnBlocked;
 if(i.items.some(r=>r.sheetReference))return "افصل الفاتورة عن الكشف المرتبط قبل الحذف.";
 if(i.invoiceExtras?.installmentPayments?.some(p=>!p.cancelledAt&&(p.returnSettlement||p.amount>0))||i.items.some(r=>r.returnCreditSettlementId||r.isReturnCreditTransfer)||statementPaid(i)>0||i.paidAmount>0)
  return "يوجد تسديد أو رصيد مرتبط. سوِّ المبلغ المقبوض أو ألغِ تسجيل التسديد الخاطئ قبل حذف الفاتورة.";
 return "";
}
export function deletionProductIds(i:Invoice){return [...new Set(i.items.filter(sale).map(r=>r.productId!))];}
export function prepareInvoiceDeletion(i:Invoice,customer:Customer,products:Product[],request:InvoiceDeletionRequest,allInvoices:Invoice[]=[]){
 const blocked=invoiceDeletionBlocked(i);if(blocked)throw Error(blocked);
 if(customer.isDeleted||customer.id!==i.customerId)throw Error("حساب العميل غير متاح.");
 if(hasIncomingInvoiceReference(i.embeddedSheetId||i.id,allInvoices,customer))throw Error("أزل ارتباط الفاتورة من الكشف الآخر قبل الحذف.");
 if(request.expected!==deletionVersion(i))throw Error("تغيرت الفاتورة. أعد فتح مراجعة الحذف.");
 if(!request.id||!request.reason.trim()||!Number.isFinite(Date.parse(request.at)))throw Error("اكتب سبب الحذف.");
 const stock:InvoiceDeletionProof["stock"]=[],updates:Product[]=[];
 for(const id of deletionProductIds(i)){
  const rows=i.items.filter(r=>sale(r)&&r.productId===id);
  const count=qty(rows.reduce((n,r)=>n+Number(r.quantity),0));
  let restore=0;
  if(i.embeddedSheetId){
   for(const r of rows){
    const posted=Number(r.stockPostedQuantity||0);
    if(!Number.isFinite(posted)||posted<0||posted>r.quantity||posted>0&&r.stockPostedProductId!==id)throw Error("كمية الصرف غير موثقة للبند "+r.details);
    restore=qty(restore+posted);
   }
  }else{
   const p=products.find(p=>p.id===id&&!p.isDeleted);
   // The legacy native invoice has no stock marker. Only restore quantities
   // proven by its original sales and subsequent direct edits, never by guessing.
   const moves=(p?.stockMovements||[]).filter(m=>m.referenceId===i.id);
   if(!moves.length||qty(-moves.reduce((n,m)=>n+Number(m.quantity),0))!==count)throw Error("تعذر إثبات حركة المخزون الأصلية للصنف "+rows[0].details+". راجع المخزون قبل الحذف.");
   restore=count;
  }
  if(!restore)continue;
  const p=products.find(p=>p.id===id&&!p.isDeleted);
  if(!p||!Number.isFinite(p.quantity)||p.quantity<0)throw Error("الصنف غير متاح في المخزون: "+rows[0].details);
  const m:ProductStockMovement={id:request.id+"-"+id,type:"adjustment",quantity:restore,createdAt:request.at,referenceId:i.id,customerName:i.customerName,note:"إلغاء أثر المخزون عند حذف الفاتورة · "+i.invoiceNumber+" · "+request.reason.trim()};
  updates.push({...p,quantity:qty(p.quantity+restore),stockMovements:[m,...(p.stockMovements||[])].slice(0,250)});
  stock.push({productId:id,name:p.name,quantity:restore});
 }
 const proof:InvoiceDeletionProof={id:request.id,at:request.at,reason:request.reason.trim(),total:money(getInvoiceLedgerTotals(i).sales),stock};
 if(!i.embeddedSheetId)return {proof,products:updates,invoice:{...i,isDeleted:true,deletedAt:request.at,deletionProof:proof},customer};
 const sheets=getCustomerAccountingSheets(customer),sheet=sheets.find(s=>s.id===i.embeddedSheetId);
 if(!sheet)throw Error("الفاتورة غير موجودة.");
 let next=sheets.filter(s=>s.id!==sheet.id);
 if(!next.length)next=[{id:"accounting-sheet-"+customer.id+"-"+request.id,ownerAccountId:customer.id,name:"الفاتورة 1",categoryId:sheet.categoryId,rows:[],createdAt:request.at,printSnapshot:sheet.printSnapshot}];
 return {proof,products:updates,invoice:i,customer:{...customer,accountingSheets:next,accountingSheetRows:flattenAccountingSheets(next),activeAccountingSheetId:customer.activeAccountingSheetId===sheet.id||!next.some(s=>s.id===customer.activeAccountingSheetId)?next[0].id:customer.activeAccountingSheetId,deletedAccountingSheets:[{sheet,proof},...(customer.deletedAccountingSheets||[])]}};
}
