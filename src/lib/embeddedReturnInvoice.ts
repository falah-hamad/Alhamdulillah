import type {AccountingSheet,AccountingSheetRow,Customer,Invoice,InvoiceInstallment} from "../types";
import {getCustomerAccountingSheets,flattenAccountingSheets} from "./accountingSheets";
import {sheetTotals,sourcePaid} from "./sheetReferences";
import {allocateInstallmentPayments} from "../components/AccountingInstallmentSchedule";

export function embeddedReturnKey(customerId:string,sheetId:string){return "embedded:"+JSON.stringify([customerId,sheetId]);}
export function parseEmbeddedReturnKey(id:string):{customerId:string;sheetId:string}|undefined{
 if(!id.startsWith("embedded:"))return;
 try{const a=JSON.parse(id.slice(9));if(Array.isArray(a)&&a.length===2&&a.every(x=>typeof x==="string"))return {customerId:a[0],sheetId:a[1]};}catch{}
}
export function nativeReturnInvoice(invoice:Invoice):Invoice{
 const agreement=invoice.invoiceExtras?.installmentAgreement;
 if(!agreement)return invoice;
 const installments:InvoiceInstallment[]=allocateInstallmentPayments(agreement,(invoice.invoiceExtras?.installmentPayments||[]).filter(p=>!p.cancelledAt)).map(r=>({
   id:r.id,dueDate:r.dueDate,amount:r.amount,paidAmount:r.allocated/100,status:r.allocated/100>=r.amount?"paid":r.allocated?"partial":"due",...(r.returnCreditApplied?{returnCreditApplied:r.returnCreditApplied}:{})
 }));
 return {...invoice,installments};
}
export function embeddedReturnInvoice(customer:Customer,sheet:AccountingSheet):Invoice{
 const t=sheetTotals(sheet.rows,sheet.invoiceExtras),paid=sourcePaid(sheet),extras=sheet.invoiceExtras;
 const agreement=extras?.installmentAgreement;
 const installments:InvoiceInstallment[]|undefined=agreement?allocateInstallmentPayments(agreement,(extras?.installmentPayments||[]).filter(p=>!p.cancelledAt)).map(r=>({
   id:r.id,dueDate:r.dueDate,amount:r.amount,paidAmount:r.allocated/100,status:r.allocated/100>=r.amount?"paid":r.allocated?"partial":"due",...(r.returnCreditApplied?{returnCreditApplied:r.returnCreditApplied}:{})
 })):undefined;
 const other=getCustomerAccountingSheets(customer).filter(s=>s.id!==sheet.id);
 const incoming=other.flatMap(s=>s.rows).some(r=>r.sheetReference&&(r.sheetReference.id===sheet.id||r.sheetReference.includedIds?.includes(sheet.id)));
 const blocked=customer.isDeleted?"العميل في سلة المحذوفات":
  (customer.accountingSheetPayments||[]).some(p=>p.amount>0)?"توجد تسديدات قديمة على مستوى العميل دون تخصيص واضح للفواتير. راجع تخصيصها قبل المرتجع.":
  sheet.rows.some(r=>r.sheetReference)||incoming?"هذه الفاتورة مرتبطة بكشف آخر. يلزم مراجعة الربط قبل المرتجع.":"";
 return {documentMode:sheet.documentMode,id:embeddedReturnKey(customer.id,sheet.id),embeddedSheetId:sheet.id,embeddedReturnBlocked:blocked,
   customerId:customer.id,customerName:customer.name,customerPhone:customer.phone||"",customerAddress:customer.address,
   invoiceNumber:sheet.name,displayName:sheet.name,date:sheet.createdAt.slice(0,10),createdAt:sheet.createdAt,
   items:sheet.rows.map(r=>({...r})),grandTotal:t.netTotal,paidAmount:paid,remainingAmount:Math.max(0,Math.round((t.netTotal-paid)*100)/100),
   invoiceExtras:extras||{},installments,salesReturns:sheet.salesReturns,invoiceMovements:sheet.invoiceMovements,salesReturnBase:sheet.salesReturnBase,printSnapshot:sheet.printSnapshot};
}
export function customerEmbeddedReturnInvoices(customers:Customer[]):Invoice[]{
 return customers.filter(c=>!c.isDeleted).flatMap(c=>getCustomerAccountingSheets(c).filter(s=>s.rows.some(r=>!r.isSeparator&&(r.details||r.total))||s.salesReturns?.length).map(s=>embeddedReturnInvoice(c,s)));
}
export function writeEmbeddedReturnInvoice(customer:Customer,invoice:Invoice):Customer{
 if(!invoice.embeddedSheetId||invoice.customerId!==customer.id)throw Error("مرجع فاتورة الدفتر غير صحيح.");
 const sheets=getCustomerAccountingSheets(customer);
 if(!sheets.some(s=>s.id===invoice.embeddedSheetId))throw Error("فاتورة الدفتر غير موجودة.");
 const updated=sheets.map(s=>s.id===invoice.embeddedSheetId?{...s,
   rows:invoice.items.filter(r=>!r.isPaymentRow).map(r=>({...r,unit:r.unit||""} as AccountingSheetRow)),
   invoiceExtras:invoice.invoiceExtras,salesReturnBase:invoice.salesReturnBase,salesReturns:invoice.salesReturns,invoiceMovements:invoice.invoiceMovements}:s);
 return {...customer,accountingSheets:updated,accountingSheetRows:flattenAccountingSheets(updated)};
}
