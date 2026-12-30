import {accountingIdentity} from "./accountingIdentity";
import type {Customer,Invoice,AccountingSheet,AccountingInvoicePaymentEntry,InvoiceItem} from "../types";
import {getCustomerAccountingCategories,flattenAccountingSheets} from "./accountingSheets";
import {invoiceName,storedSheets} from "./unifiedInvoices";
import {recoverReceiptPositions} from "./receiptPosition";
import {statementKey,statementAmount,statementPaid,sheetTotals,sourcePaid} from "./sheetReferences";

export function invoicePaper(i:Invoice):AccountingSheet{
 const items=(i.items||[]).filter(Boolean);
 const undated:string[]=[];
 const payments:AccountingInvoicePaymentEntry[]=items.flatMap((r,k)=>{
  if(!r.isSeparator&&!r.isPaymentRow)return [];
  const amount=Number(r.isSeparator?r.paidAmount:r.total||r.unitPrice)||0;
  const id=r.id||"receipt-"+k;if(amount>0&&!r.paidDate)undated.push(id);
  const managed=!!r.salesReturnId&&(!!r.isRefundRow||!!r.isReturnCreditTransfer||!!r.returnCreditSettlementId);
  return amount>0||managed?[{id,amount,...(managed?{returnSettlement:true,returnCreditTransfer:!!r.isReturnCreditTransfer,salesReturnId:r.salesReturnId}:{}),...(r.installmentId?{installmentId:r.installmentId}:{}),date:r.paidDate||i.date,...(!r.paidDate?{ledgerDateUnknown:true}:{}),time:r.paidTime||"",notes:r.paidNote||r.details||"",...(r.paymentMethod||r.method?{method:r.paymentMethod||r.method}:{}),...(r.createdAt?{recordedAt:r.createdAt}:{})}]:[];
 });
 if(!payments.length&&statementPaid(i)>0){undated.push("paid-"+i.id);payments.push({id:"paid-"+i.id,amount:statementPaid(i),date:i.date,ledgerDateUnknown:true})}
 return {...(i.documentMode?{documentMode:i.documentMode}:{}),printUndatedReceiptIds:i.invoiceExtras?[]:undated,id:statementKey(i.id),ownerAccountId:i.customerId,name:invoiceName(i.displayName,i.invoiceNumber||"فاتورة"),
  categoryId:i.verticalCategoryId,salesReturns:i.salesReturns,invoiceMovements:i.invoiceMovements,salesReturnBase:i.salesReturnBase,createdAt:i.date||i.createdAt,printSnapshot:i.printSnapshot,isPinned:i.isPinned,isFavorite:i.isFavorite,
  rows:items.filter(r=>!r.isPaymentRow&&!r.isSeparator&&!r.isRemainingRow).map((r,k)=>{
   const total=statementAmount(r),quantity=Number(r.quantity)||0;
   return {...r,id:r.id||"line-"+k,details:r.details||"",quantity,unit:r.unit||"",total,
    unitPrice:r.singleUnitPrice??(quantity&&r.unitPrice===total?total/quantity:r.unitPrice||0)}
  }),invoiceExtras:i.invoiceExtras?{...i.invoiceExtras,installmentPayments:recoverReceiptPositions(i.invoiceExtras.installmentPayments||[],items)}:{notes:i.notes||"",dueDate:i.dueDate||"",installmentPayments:recoverReceiptPositions(payments,items,true)}};
}
export function writePaper(i:Invoice,s:AccountingSheet):Invoice{
 const t=sheetTotals(s.rows,s.invoiceExtras),paid=sourcePaid(s);
 const old=invoicePaper(i);
 const withoutPosition=(ps:AccountingInvoicePaymentEntry[]|undefined)=>(ps||[]).map(({ledgerAfterRowId,revisions,...entry})=>entry);
 const sameReceipts=accountingIdentity(withoutPosition(old.invoiceExtras?.installmentPayments))===accountingIdentity(withoutPosition(s.invoiceExtras?.installmentPayments))
  &&old.invoiceExtras?.installmentAgreement?.downPayment===s.invoiceExtras?.installmentAgreement?.downPayment;
 const lines:InvoiceItem[]=s.rows.map(r=>({...r,singleUnitPrice:r.unitPrice}));
 const items:InvoiceItem[]=[];

 const pending=new Map(lines.map(r=>[r.id,r]));
 for(const r of i.items||[]){
  if(r.isPaymentRow||r.isSeparator||r.isRemainingRow){
   if(sameReceipts)items.push(r);
   else if(r.isSeparator)items.push({...r,paidAmount:0});
  }else if(pending.has(r.id)){items.push(pending.get(r.id)!);pending.delete(r.id)}
 }
 const ordered=items.filter(x=>!x.isSeparator&&!x.isPaymentRow&&!x.isRemainingRow);
 if(lines.some((r,k)=>r.id!==ordered[k]?.id)||pending.size){
  const markers=items.filter(r=>r.isSeparator||r.isPaymentRow||r.isRemainingRow);
  items.splice(0,items.length,...lines,...markers)
 }
 if(!sameReceipts){
  const down=s.invoiceExtras?.installmentAgreement?.downPayment||0;
  const receipts=[...(s.invoiceExtras?.installmentPayments||[])];
  if(down)receipts.unshift({id:"down-"+i.id,amount:down,date:i.date});
  for(const p of receipts)if(!p.cancelledAt){
   const managed=i.items.find(r=>r.id===p.id&&r.salesReturnId);
   if(managed){items.push(managed);continue;}
   items.push({id:p.id,isPaymentRow:true,details:p.notes||"تسديد",quantity:0,unitPrice:p.amount,total:p.amount,paidDate:p.date,paidTime:p.time||"",paidNote:p.notes||"",...(p.installmentId?{installmentId:p.installmentId}:{}),...(p.method?{paymentMethod:p.method}:{})});
  }
 }
 return {...i,items,displayName:s.name,verticalCategoryId:s.categoryId,printSnapshot:s.printSnapshot,
  isFavorite:!!s.isFavorite,isPinned:!!s.isPinned,invoiceExtras:s.invoiceExtras,notes:s.invoiceExtras?.notes||"",dueDate:s.invoiceExtras?.dueDate||"",
  grandTotal:t.netTotal,paidAmount:paid,remainingAmount:Math.max(0,t.netTotal-paid)};
}

// Present one editable paper per record. Never flatten stock-backed rows into the customer document.
export function paperAccount(c:Customer,all:Invoice[]){
 const categories=getCustomerAccountingCategories(c).slice();
 for(const cat of c.verticalLedgerCategories||[]){
  if(cat.ownerAccountId&&cat.ownerAccountId!==c.id)continue;
  if(!categories.some(x=>x.id===cat.id||x.name===cat.name))categories.push(cat);
 }
 if(!categories.length)categories.push({id:"accounting-category-"+c.id+"-default",ownerAccountId:c.id,name:"تصنيف 1"});
 const originals=new Map(all.filter(i=>!i.isDeleted&&i.customerId===c.id).map(i=>[statementKey(i.id),i]));
 const sheets=[...storedSheets(c),...Array.from(originals.values(),invoicePaper)].map(s=>{
  const name=c.verticalLedgerCategories?.find(x=>x.id===s.categoryId)?.name;
  return {...s,name:invoiceName(s.name,"فاتورة"),categoryId:(categories.find(x=>x.id===s.categoryId)||categories.find(x=>x.name===name)||categories[0]).id};
 });
 const customer={...c,accountingSheets:sheets,accountingSheetCategories:categories,accountingSheetRows:flattenAccountingSheets(sheets)};
 function split(next:Customer){
  const changed:Invoice[]=[],removed:string[]=[];
  const incoming=next.accountingSheets||[];
  for(const [key,inv] of originals){
   const after=incoming.find(x=>x.id===key),before=sheets.find(x=>x.id===key);
   if(!after)removed.push(inv.id);
   else if(before&&accountingIdentity(after)!==accountingIdentity(before)){
    const contentChanged=accountingIdentity(after.rows)!==accountingIdentity(before.rows)||accountingIdentity(after.invoiceExtras??{})!==accountingIdentity(before.invoiceExtras??{});
    changed.push(contentChanged?writePaper(inv,after):{...inv,...(after.documentMode?{documentMode:after.documentMode}:{}),displayName:after.name,verticalCategoryId:after.categoryId,isPinned:!!after.isPinned,isFavorite:!!after.isFavorite});
   }
  }
  const own=incoming.filter(s=>!originals.has(s.id));
  const saved={...next,accountingSheets:own,accountingSheetRows:flattenAccountingSheets(own),verticalLedgerCategories:next.accountingSheetCategories};
  return {changed,removed,saved};
 }
 return {customer,split,originals};
}
