import {movementPrintHeaders} from "./movementPrintSchema";
import {customerEmbeddedReturnInvoices,nativeReturnInvoice} from "./embeddedReturnInvoice";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";
import {currentSheet,invoiceHistory,type InvoiceHistoryEntry} from "./invoiceViews";
import {invoicePaper} from "./invoicePaper";
import type {MovementBatch,MovementResult} from "./invoiceMovements";
import type {SalesReturnRecord} from "./salesReturns";
import {receiptDoc,sale,sheetDoc} from "../studio/model";
import {getCustomerAccountingSheets} from "./accountingSheets";
import {workStatus,type WorkOrder} from "./workOrders";
import type { AppModule, Customer, Invoice, InvoiceItem, Payment, Product, Supplier } from "../types";
import { getCustomerLedgerTotals } from "./debtLedgerSources";
import { purchaseTotals } from "./purchaseWorkflow";
import { statementAmount } from "./sheetReferences";
import type { ChartAccount, JournalEntry } from "./generalLedger";

export type PrintKind = "pos"|"orders"|"sheets"|"statement"| "sales"|"quotes"|"salesReturns"|"invoiceMovements"|"purchases"|"purchaseOrders"|"purchaseReceipt"|"purchaseReturns"|"receipts"|"supplierPayments"|"customerPayments"|"expenses"|"customers"|"count"|"stock"|"journals"|"appointments"|"workOrders";
export const printKinds: Record<PrintKind, [string, AppModule[]]> = {
  sheets:["القوائم الحسابية",["receivables"]],statement:["كشف الحساب العمودي",["receivables"]],
  pos:["فواتير نقاط البيع",["sales"]], orders:["طلبات العملاء",["sales"]],
  sales:["فواتير البيع",["sales"]], quotes:["عروض الأسعار",["sales"]],
  salesReturns:["الفواتير المرتجعة",["sales"]], invoiceMovements:["كشف الحركات",["sales"]], purchases:["فواتير الشراء",["inventory","suppliers"]],
  purchaseOrders:["أوامر الشراء",["inventory","suppliers"]], purchaseReceipt:["مذكرات استلام البضاعة",["inventory","suppliers"]],
  purchaseReturns:["مرتجعات المشتريات",["inventory","suppliers"]],
  receipts:["سندات القبض",["sales"]], customerPayments:["مدفوعات العملاء",["sales"]], expenses:["المصروفات",["finance"]], supplierPayments:["سندات دفع الموردين",["inventory","suppliers"]],
  customers:["كشوف أرصدة العملاء",["customers"]], count:["أوراق الجرد",["inventory"]],
  stock:["حركات وأذون المخزون",["inventory"]], journals:["القيود اليومية",["finance"]],
  appointments:["مواعيد العملاء",["customers"]], workOrders:["أوامر الشغل",["sales","customers"]],
};
export type SalesPrintRecord = { id:string; kind:"quote"|"order"|"return"; customerName:string; createdAt:string; items:InvoiceItem[]; amount:number; note?:string; invoiceId?:string };
export type DocumentTableGroup={heading:string;headers:string[];rows:(string|number)[][];summaryLabel:string;summaryValue:number};
export type PrintableDocument = {tableGroups?:DocumentTableGroup[]; id:string; title:string; label:string; date?:string; party?:string; headers:string[]; rows:(string|number)[][]; totals?:[string,string|number][]; note?:string; reference?:string };
type Appointment = { id:string; title?:string; date?:string; time?:string; notes?:string };
interface Sources {
  invoices:Invoice[]; receipts:Payment[]; customers:Customer[]; suppliers:Supplier[]; products:Product[];
  records:SalesPrintRecord[]; entries:JournalEntry[]; accounts:ChartAccount[];
  appointments:{ entry:Appointment; customer:string }[]; workOrders?:WorkOrder[];
}
export function salesReturnDocument(r:SalesReturnRecord):PrintableDocument & {fields:Record<string,string|number>}{
  const disposition={restock:"سليمة",damaged:"تالفة", "credit-only":"تعويض دون استلام","legacy-untracked":"تسوية دون حركة مخزون"};
  return {id:r.id,reference:r.id,title:r.origin==="correction"?"تسوية تصحيح خطأ":r.kind==="credit-note"?"إشعار دائن":"فاتورة مرتجعة",label:r.invoiceNumber+" · "+r.customerName,party:r.customerName,date:r.at,
    headers:["البيان","الكمية","سعر الوحدة الأصلي","الخصم","حالة البضاعة","الصافي"],
    rows:r.lines.length?r.lines.map(l=>[l.name,l.quantity,l.originalUnitPrice,l.discount,disposition[l.disposition],l.amount]):[["تسوية مالية","","",0,"دون بضاعة",r.amount]],
    totals:[["قيمة المرتجع",r.amount],["الدين قبل المرتجع",r.before],["الخصم من الدين",r.debtApplied],["الدين بعد المرتجع",r.after],["المردود فعلياً",r.refundAmount],["رصيد دائن ناشئ",r.creditAmount]],
    fields:{"رقم الفاتورة الأصلية":r.invoiceNumber,"رقم المرتجع":r.id,"سبب المرتجع":r.reason,"طريقة رد المبلغ":r.method||""},
    note:"مرجع فاتورة البيع: "+r.invoiceNumber+" · "+r.reason+(r.method?" · طريقة الرد: "+r.method:"")};
}
const correctionLabels={add:"تصحيح بند مفقود",increase:"تصحيح زيادة كمية",return:"تصحيح نقص كمية",price:"تصحيح السعر والخصم",credit:"تصحيح مبلغ"} as const;
const movementLabels:Record<MovementResult["kind"],string>={add:"إضافة بضاعة",increase:"زيادة كمية",return:"ترجيع بضاعة",price:"تعديل السعر والخصم"};
export function invoiceMovementDocument(invoice:{id:string;invoiceNumber:string;customerName:string},rows:{batch:MovementBatch;step:MovementResult}[],single=false,summary?:{sales:number;paid:number;remaining:number}):PrintableDocument & {fields:Record<string,string|number>}{
 const first=rows[0],heading=single&&first?(first.batch.origin==="correction"?correctionLabels[first.step.kind]:movementLabels[first.step.kind])+(first.step.cancelled?" · ملغاة":""):"كشف حركات الفاتورة";
 return {id:single&&first?first.step.id:invoice.id+"-movements",title:heading,label:invoice.customerName+" · "+heading,reference:single&&first?first.step.id:invoice.invoiceNumber,party:invoice.customerName,date:first?.batch.at,
 headers:["التاريخ","الحركة","الصنف","الكمية قبل","الكمية بعد","السعر قبل","السعر بعد","الفرق"],
 rows:rows.map(({batch,step})=>[batch.at.slice(0,10),batch.origin==="correction"?correctionLabels[step.kind]:movementLabels[step.kind],step.name,step.invoiceQuantityBefore??step.quantityBefore,step.invoiceQuantityAfter??step.quantityAfter,step.unitPriceBefore,step.unitPriceAfter,step.delta]),
 totals:[["صافي الحركات",Math.round(rows.reduce((n,r)=>n+r.step.delta,0)*100)/100],...(single&&first?[["القيمة قبل",first.step.before],["القيمة بعد",first.step.after],["المسدد عند الحركة",first.step.paid]] as [string,number][]:summary?[["قيمة الفاتورة الحالية",summary.sales],["المسدد",summary.paid],["المتبقي",summary.remaining]] as [string,number][]:[])],
 fields:{"رقم الفاتورة الأصلية":invoice.invoiceNumber,"نوع الحركة":heading,"رقم الحركة":single&&first?first.step.id:"","سبب الحركة":single&&first?first.batch.reason:"","دخول المخزون":rows.reduce((n,r)=>n+r.step.stockIn,0),"خروج المخزون":rows.reduce((n,r)=>n+r.step.stockOut,0)},note:"الفاتورة الأصلية: "+invoice.invoiceNumber+(single&&first?" · "+first.batch.reason+(first.step.cancelled?" · سبب الإلغاء: "+first.step.cancelled.reason:""):" · الحركات المعتمدة فقط")};
}
const historyLabels={...movementLabels,credit:"إشعار دائن"};
const roundMoney=(n:number)=>Math.round(n*100)/100;
// A group number keeps lines associated with a single transaction on every page.
// The difference column contains only each line's amount, not a repeated group total.
export function movementHistoryRows(records:InvoiceHistoryEntry[]):PrintableDocument["rows"]{
 return records.flatMap((r,index)=>{
  const step=r.detail?.step;
  const label=(r.origin==="correction"?correctionLabels[r.kind]:historyLabels[r.kind])+" ("+(index+1)+")";
  const date=r.at.slice(0,10);
  if(step)return [[date,label,r.name,step.invoiceQuantityBefore??step.quantityBefore,step.invoiceQuantityAfter??step.quantityAfter,step.unitPriceBefore,step.unitPriceAfter,r.delta]];
  const lines=r.lines||[];
  if(!lines.length)return [[date,label,r.name,"","","","",r.delta]];
  const rows:PrintableDocument["rows"]=lines.map(l=>[date,label,l.name+(l.quantity!=null?" × "+l.quantity:""),"","",l.unitPrice??"","",l.delta]);
  const difference=roundMoney(r.delta-lines.reduce((sum,l)=>sum+l.delta,0));
  if(difference)rows.push([date,label,"فرق تسوية المستند","","","","",difference]);
  return rows;
 });
}
// Print a transaction's heading and total once, with independent item rows.
export function movementHistoryGroups(records:InvoiceHistoryEntry[]):DocumentTableGroup[]{
 const grouped:{key:string;entries:InvoiceHistoryEntry[]}[]=[];
 for(const r of records){
  const key=r.detail?r.detail.batch.id+"|"+r.kind:r.id;
  const last=grouped.at(-1);
  if(last?.key===key)last.entries.push(r);else grouped.push({key,entries:[r]});
 }
 const unknown="غير متوفر",roundQty=(n:number)=>Math.round(n*1e8)/1e8;
 return grouped.map(({entries},index)=>{
  const first=entries[0],kind=first.kind,delta=roundMoney(entries.reduce((n,r)=>n+r.delta,0));
  const headers=kind==="return"?["الصنف","الكمية قبل","الكمية المرتجعة","الكمية بعد","سعر المفرد","الخصم","مبلغ المرتجع"]:
   kind==="credit"?["البيان","المبلغ الدائن"]:
   kind==="add"||kind==="increase"?["الصنف","الكمية قبل","الكمية المضافة","الكمية بعد","سعر المفرد","خصم المفرد","مبلغ الإضافة"]:
   ["الصنف","الكمية","السعر قبل","السعر بعد","خصم المفرد","فرق المبلغ"];
  const rows:DocumentTableGroup["rows"]=entries.flatMap(r=>{
   const step=r.detail?.step;
   if(step){
    if(kind==="return")return [[step.name,step.invoiceQuantityBefore??step.quantityBefore,roundQty(step.quantityBefore-step.quantityAfter),step.invoiceQuantityAfter??step.quantityAfter,step.unitPriceBefore,r.lines?.[0]?.discount??0,-step.delta]];
    if(kind==="add"||kind==="increase")return [[step.name,step.invoiceQuantityBefore??step.quantityBefore,roundQty(step.quantityAfter-step.quantityBefore),step.invoiceQuantityAfter??step.quantityAfter,step.unitPriceAfter,step.discount,step.delta]];
    return [[step.name,step.invoiceQuantityBefore??step.quantityBefore,step.unitPriceBefore,step.unitPriceAfter,step.discount,step.delta]];
   }
   if(kind==="credit")return [[r.name,-r.delta]];
   const lines=r.lines||[];
   if(!lines.length)return [[r.name,unknown,unknown,unknown,unknown,unknown,-r.delta]];
   const parts:DocumentTableGroup["rows"]=lines.map(l=>[l.name+(l.financialOnly?" (تعويض مالي)":""),l.quantityBefore??unknown,l.financialOnly?"—":l.quantity??unknown,l.quantityAfter??unknown,l.unitPrice??unknown,l.discount??unknown,-l.delta]);
   const difference=roundMoney(-r.delta+lines.reduce((n,l)=>n+l.delta,0));
   if(difference)parts.push(["فرق تسوية المستند","—","—","—","—","—",difference]);
   return parts;
  });
  return {heading:(first.origin==="correction"?correctionLabels[kind]:historyLabels[kind])+" رقم "+(index+1)+"  |  "+first.at.slice(0,10),headers,rows,
   summaryLabel:first.origin==="correction"?"قيمة التصحيح":kind==="return"?"إجمالي الترجيع":kind==="credit"?"إجمالي الإشعار الدائن":kind==="price"?"صافي فرق السعر":"إجمالي الإضافة",
   summaryValue:kind==="return"||kind==="credit"?-delta:delta};
 });
}
/**
 * Read-only document for the print designer. Use one column schema even when
 * a report mixes different movement kinds, so a custom column name/width
 * refers to the same value in every group. Retain one row per item and one
 * group total per operation, not a repeated amount per row.
 */
export function movementPrintDocument(invoice:{id:string;invoiceNumber:string;customerName:string},records:InvoiceHistoryEntry[],single=false,summary?:{sales:number;paid:number;remaining:number}):PrintableDocument & {fields:Record<string,string|number>}{
 const first=records[0],step=first?.detail?.step;
 const titleOf=(r:InvoiceHistoryEntry)=>(r.origin==="correction"?correctionLabels[r.kind]:historyLabels[r.kind])+(r.cancelled?" · ملغاة":"");
 const heading=single&&first?titleOf(first):"كشف حركات الفاتورة";
 const unknown="غير متوفر",qty=(n:number)=>Math.round(n*1e8)/1e8;
 const rowsFor=(r:InvoiceHistoryEntry):PrintableDocument["rows"]=>{
   const prefix=[r.at.slice(0,10),titleOf(r)];
   const st=r.detail?.step;
   if(st){
     const before=st.invoiceQuantityBefore??st.quantityBefore,after=st.invoiceQuantityAfter??st.quantityAfter;
     return [[...prefix,st.name,before,after,st.unitPriceBefore,st.unitPriceAfter,st.delta,qty(after-before),r.kind==="return"?(r.lines?.[0]?.discount??unknown):st.discount]];
   }
   const lines=r.lines||[];
   if(!lines.length)return [[...prefix,r.name,unknown,unknown,unknown,unknown,r.delta,unknown,unknown]];
   const rows:PrintableDocument["rows"]=lines.map(l=>{
     const physical=!l.financialOnly&&r.kind!=="credit";
     const diff=!physical?"—":l.quantityBefore!=null&&l.quantityAfter!=null?qty(l.quantityAfter-l.quantityBefore):l.quantity!=null&&r.kind==="return"?-l.quantity:unknown;
     return [...prefix,l.name+(l.financialOnly?" (تعويض مالي)":""),physical?l.quantityBefore??unknown:"—",physical?l.quantityAfter??unknown:"—",l.unitPrice??unknown,unknown,l.delta,diff,l.discount??unknown];
   });
   const difference=roundMoney(r.delta-lines.reduce((sum,l)=>sum+l.delta,0));
   if(difference)rows.push([...prefix,"فرق تسوية المستند","—","—","—","—",difference,"—","—"]);
   return rows;
 };
 const rows=records.flatMap(rowsFor),sum=roundMoney(records.reduce((n,r)=>n+r.delta,0));
 const groups:{key:string;entries:InvoiceHistoryEntry[]}[]=[];
 if(!single)for(const r of records){
   const key=r.detail?r.detail.batch.id+"|"+r.kind:r.id;
   const previous=groups.at(-1);if(previous?.key===key)previous.entries.push(r);else groups.push({key,entries:[r]});
 }
 const tableGroups=groups.map(({entries},index)=>{
   const f=entries[0],delta=roundMoney(entries.reduce((n,r)=>n+r.delta,0));
   return {heading:titleOf(f)+" رقم "+(index+1)+"  |  "+f.at.slice(0,10),headers:movementPrintHeaders,rows:entries.flatMap(rowsFor),summaryLabel:"صافي فرق الحركة",summaryValue:delta};
 });
 const steps=records.flatMap(r=>r.detail?[r.detail.step]:[]);
 const stockKnown=steps.length===records.length;
 return {id:single&&first?first.id:invoice.id+"-movements",title:heading,label:invoice.customerName+" · "+heading,reference:single&&first?first.id:invoice.invoiceNumber,party:invoice.customerName,date:first?.at,
  headers:movementPrintHeaders,rows,...(tableGroups.length?{tableGroups}:{}),
  totals:[["صافي الحركات",sum],...(single&&step?[["القيمة قبل",step.before],["القيمة بعد",step.after],["المسدد عند الحركة",step.paid],["المتبقي عند الحركة",Math.max(0,step.after-step.paid)],["رصيد لصالح العميل عند الحركة",Math.max(0,step.paid-step.after)]] as [string,number][]:summary&&!single?[["قيمة الفاتورة الحالية",summary.sales],["المسدد",summary.paid],["المتبقي",summary.remaining],["رصيد لصالح العميل",Math.max(0,summary.paid-summary.sales)]] as [string,number][]:[])],
  fields:{"رقم الفاتورة الأصلية":invoice.invoiceNumber,"نوع الحركة":heading,"رقم الحركة":single&&first?first.id:"","سبب الحركة":single&&first?first.reason:"","دخول المخزون":stockKnown?steps.reduce((n,r)=>n+r.stockIn,0):unknown,"خروج المخزون":stockKnown?steps.reduce((n,r)=>n+r.stockOut,0):unknown,"عدد الحركات":records.length},
  note:"الفاتورة: "+invoice.invoiceNumber+(single&&first?" · "+first.reason:" · الحركات المعتمدة المعروضة فقط")};
}
export function templateDocuments(k:PrintKind,s:Sources):PrintableDocument[] {
  const details = (items:InvoiceItem[]) => items.filter(i=>!i.isSeparator&&!i.isPaymentRow&&!i.isRefundRow)
    .map(i=>[i.details,i.sheetReference||i.isDiscountRow?"":i.quantity,i.sheetReference||i.isDiscountRow?"":i.unitPrice,statementAmount(i)]);
  const itemHeaders=["البيان","الكمية","سعر الوحدة","المبلغ"];
  switch(k) {
    case "pos":case "sales":case "statement":{const byId=new Map(s.products.map(p=>[p.id,p]));return s.invoices.filter(i=>(k!=="pos"||i.pos)&&!i.isDeleted&&i.items?.length).map(i=>{
      const customer=s.customers.find(c=>c.id===i.customerId);
      const d=k==="sales"&&!i.pos&&customer&&(i.invoiceMovements?.length||i.salesReturns?.length)?sheetDoc(customer,currentSheet(invoicePaper(i))):sale(i,customer,byId,k==="statement");
      return k==="statement"?{...d,title:"كشف حساب",reference:i.displayName||i.invoiceNumber}:d
    });}
    case "sheets":return s.customers.filter(c=>!c.isDeleted).flatMap(c=>getCustomerAccountingSheets(c).map(sheet=>sheetDoc(c,currentSheet(sheet))));
    case "orders": case "quotes": case "salesReturns": {
      const listed=s.records.filter(r=>r.kind===(k==="quotes"?"quote":k==="orders"?"order":"return")).map(r=>({
        id:r.id,title:printKinds[k][0],label:r.customerName+" · "+r.createdAt.slice(0,10)+" · "+r.id.slice(-6),party:r.customerName,date:r.createdAt,
        headers:itemHeaders,rows:details(r.items),totals:[["الإجمالي",r.amount]] as [string,number][],note:r.note}));
      if(k!=="salesReturns")return listed;
      // Older return documents use four columns. Map only recorded values into
      // the same layout as documented returns; never infer quantity/discount.
      const legacy=s.records.filter(r=>r.kind==="return").map(r=>({
        id:r.id,reference:r.id,title:"فاتورة مرتجعة",label:r.customerName+" · "+r.createdAt.slice(0,10)+" · "+r.id.slice(-6),party:r.customerName,date:r.createdAt,
        headers:["البيان","الكمية","سعر الوحدة الأصلي","الخصم","حالة البضاعة","الصافي"],
        rows:details(r.items).map(([name,qty,price,total])=>[name,qty,price,"","",total]),
        totals:[["قيمة المرتجع",r.amount]] as [string,number][],note:r.note,
        fields:{"رقم الفاتورة الأصلية":s.invoices.find(i=>i.id===r.invoiceId)?.invoiceNumber??r.invoiceId??"غير متوفر","رقم المرتجع":r.id,"سبب المرتجع":r.note??"","طريقة رد المبلغ":""}
      }));
      const actual=[...s.invoices.flatMap(i=>(i.salesReturns||[]).filter(r=>r.origin!=="correction").map(salesReturnDocument)),...s.customers.flatMap(c=>getCustomerAccountingSheets(c).flatMap(s=>(s.salesReturns||[]).filter(r=>r.origin!=="correction").map(salesReturnDocument)))];
      // Native and embedded views may expose the same recorded return.
      const legacyRefunds=s.invoices.flatMap(i=>(i.items||[]).filter(r=>r.isRefundRow&&!r.salesReturnId).map(r=>({
        id:i.id+"-"+r.id,reference:i.id+"-"+r.id,title:"رد مبلغ على فاتورة",label:i.invoiceNumber+" · "+i.customerName,party:i.customerName,date:r.createdAt||i.date,
        headers:["البيان","الكمية","سعر الوحدة الأصلي","الخصم","حالة البضاعة","الصافي"],rows:[[r.details,"","","","",Math.abs(r.total)]],
        totals:[["المبلغ المردود",Math.abs(r.total)]] as [string,number][],fields:{"رقم الفاتورة الأصلية":i.invoiceNumber}
      })));
      return [...new Map([...legacy,...legacyRefunds,...actual].map(d=>[d.id,d])).values()];
    }
    case "invoiceMovements": {
      const sources=[...s.invoices.filter(i=>!i.isDeleted).map(nativeReturnInvoice),...customerEmbeddedReturnInvoices(s.customers.filter(c=>!c.isDeleted))];
      const docs=sources.flatMap(i=>{
        const all=invoiceHistory(i,s.records).filter(r=>!r.cancelled).reverse();
        return all.length?[movementPrintDocument(i,all,false,getInvoiceLedgerTotals(i)),...all.map(r=>movementPrintDocument(i,[r],true))]:[];
      });
      return [...new Map(docs.map(d=>[d.id,d])).values()];
    }
    case "receipts": case "customerPayments": return s.receipts.filter(p=>k==="receipts"||!!p.invoiceId).map(receiptDoc);
    case "purchases": case "purchaseOrders": case "purchaseReceipt": case "purchaseReturns": case "supplierPayments":
      return s.suppliers.filter(x=>!x.isDeleted).flatMap(supplier=>(supplier.purchaseOrders||[]).flatMap(o=>{
        if(k==="purchases")return !o.invoice?[]:[{
          id:supplier.id+o.id,reference:o.invoice.reference,title:"فاتورة شراء",label:o.invoice.reference+" · "+supplier.name,party:supplier.name,fields:{"هاتف المورد":supplier.phone||"","عنوان المورد":supplier.address||""},date:o.invoice.at,
          headers:itemHeaders,rows:o.lines.map(l=>[l.name,l.received-l.returned,l.unitCost,Math.round((l.received-l.returned)*l.unitCost)]),totals:[["صافي الشراء",purchaseTotals(o).billed]] as [string,number][] }];
        if(k==="purchaseOrders")return [{
          id:supplier.id+o.id,reference:o.id,title:"أمر شراء",label:o.id+" · "+supplier.name,party:supplier.name,fields:{"هاتف المورد":supplier.phone||"","عنوان المورد":supplier.address||""},date:o.createdAt,headers:itemHeaders,
          rows:o.lines.map(l=>[l.name,l.ordered,l.unitCost,Math.round(l.ordered*l.unitCost)]),totals:[["إجمالي الطلب",purchaseTotals(o).ordered]] as [string,number][],note:o.note
        }];
        return o.events.filter(e=>e.type===(k==="purchaseReturns"?"return":k==="purchaseReceipt"?"receipt":"payment")).map(e=>({
          id:supplier.id+e.id,reference:e.reference,title:printKinds[k][0],label:e.reference+" · "+supplier.name,party:supplier.name,fields:{"هاتف المورد":supplier.phone||"","عنوان المورد":supplier.address||""},date:e.at,
          headers:k==="purchaseReceipt"?["الصنف","الوحدة","الكمية المستلمة"]:k==="purchaseReturns"?itemHeaders:["المرجع","المبلغ"],rows:k==="purchaseReceipt"?o.lines.filter(l=>!!e.quantities?.[l.productId]).map(l=>[l.name,l.unit,e.quantities?.[l.productId]||0]):k==="purchaseReturns"?o.lines.filter(l=>!!e.quantities?.[l.productId]).map(l=>{
            const q=e.quantities?.[l.productId]||0;return [l.name,q,l.unitCost,Math.round(q*l.unitCost)];}):[[e.reference,e.amount||0]] }));
      }));
    case "customers":return s.customers.map(c=>{const t=getCustomerLedgerTotals(c,s.invoices);return {
      id:c.id,title:"ملخص رصيد العميل",label:c.name,party:c.name,headers:["البيان","المبلغ"],
      rows:[["إجمالي البيع",t.sales],["إجمالي المسدّد",t.paid],["المتبقي",t.remaining]]};});
    case "count":return s.products.some(p=>!p.isDeleted)?[{id:"inventory",title:"ورقة جرد المخزون",label:"الأصناف الحالية",
      headers:["الصنف","الوحدة","رصيد النظام","العد الفعلي"],rows:s.products.filter(p=>!p.isDeleted).map(p=>[p.name,p.unitName||"قطعة",p.quantity,""])}]:[];
    case "stock":return s.products.filter(p=>!p.isDeleted).flatMap(p=>(p.stockMovements||[]).map(m=>({
      id:p.id+m.id,label:p.name+" · "+m.createdAt.slice(0,10),title:"حركة مخزون",date:m.createdAt,
      headers:["الصنف","تغيّر الكمية","المرجع"],rows:[[p.name,m.quantity,m.referenceId||""]],note:m.note})));
    case "expenses":return s.entries.flatMap(e=>e.lines.flatMap((l,index)=>{
      const account=s.accounts.find(a=>a.id===l.accountId && a.type==="expense");
      return !account?[]:[{id:e.id+"-"+index,label:account.name+" · "+e.description,title:"قسيمة مصروف",date:e.date,
        headers:["الحساب","البيان","المبلغ"],rows:[[account.name,l.description,l.debit-l.credit]],note:e.reference,reference:String(e.number)}];
    }));
    case "journals":return s.entries.map(e=>({id:e.id,label:String(e.number)+" · "+e.description,title:"قيد يومي",date:e.date,
      headers:["الحساب","البيان","مدين","دائن"],rows:e.lines.map(l=>[s.accounts.find(a=>a.id===l.accountId)?.name||l.accountId,l.description,l.debit,l.credit]),note:e.reference}));
    case "workOrders":return (s.workOrders||[]).map(o=>({id:o.id,title:"أمر شغل",label:o.title+" · "+o.customerName,date:o.date,party:o.customerName,
      headers:["العمل المطلوب","موعد التنفيذ","الحالة","الفاتورة"],rows:[[o.title,o.dueDate||"غير محدد",workStatus[o.status],o.invoiceNumber||"—"]],note:o.details}));
    case "appointments":return s.appointments.map(({entry:e,customer})=>({id:e.id,title:"موعد عميل",label:(e.title||"موعد")+" · "+customer,date:e.date,party:customer,
      headers:["الموعد","الوقت"],rows:[[e.title||"موعد",e.time||""]],note:e.notes}));
  }
}
