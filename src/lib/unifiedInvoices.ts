import type {AccountingSheet,Customer,Invoice} from "../types";
import {getCustomerAccountingSheets} from "./accountingSheets";
import {customerSources,sheetTotals,sheetLineAmount,sourcePaid,statementKey,statementPaid} from "./sheetReferences";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";

// Stable, customer-scoped keys for embedded records. Never pass them to a stock mutation.
export function invoiceKey(customerId:string,id:string){
 return "embedded:"+JSON.stringify([customerId,id])
}
export function invoiceName(value:string|undefined,fallback:string){
 const text=value?.trim();
 if(!text)return fallback;
 return text.replace(/^(?:ال)?(?:كشف\s*(?:ال)?حساب(?:ي)?|قائمة\s*(?:ال)?حسابية)(?=\s*[0-9٠-٩]*$)/u,"فاتورة")
}
export function storedSheets(c:Customer){
 const sheets=getCustomerAccountingSheets(c);
 return sheets.filter(s=>c.accountingSheets?.some(x=>x===s)||s.rows?.length||c.accountingSheetPayments?.length||c.accountingSheetDate)
}
type Entry={customer:Customer;sheet:AccountingSheet};
type Amounts={sales:number;paid:number;remaining:number};
export function unifiedInvoices(customers:Customer[],invoices:Invoice[]){
 const all=invoices.filter(i=>!i.isDeleted);
 const entries=new Map<string,Entry>(),amounts=new Map<string,Amounts>();
 const byCustomer=new Map<string,Invoice[]>();
 for(const i of all){
  const group=byCustomer.get(i.customerId)||[];
  group.push(i);byCustomer.set(i.customerId,group)
 }
 for(const c of customers){
  if(c.isDeleted)continue;
  const saved=storedSheets(c);
  if(!saved.length)continue;
  const native=byCustomer.get(c.id)||[];
  const balances=customerSources(c,native);
  for(const inv of native){
   const t=getInvoiceLedgerTotals(inv);
   amounts.set(inv.id,{...t,paid:statementPaid(inv),remaining:balances.ownBalances.get(statementKey(inv.id))??t.remaining})
  }
  for(const [index,sheet] of saved.entries()){
   const id=invoiceKey(c.id,sheet.id);
   if(entries.has(id))continue;
   const rows=sheet.rows||[],extras=sheet.invoiceExtras;
   const t=sheetTotals(rows,extras);
   const linked=rows.reduce((sum,r)=>sum+(r.sheetReference?.amount||0),0);
   const sales=Math.max(0,Math.round((t.netTotal-linked)*100)/100);
   const direct=sourcePaid(sheet);
   const applied=balances.allocated.get(sheet.id)||0;
   const paid=direct+applied,remaining=balances.ownBalances.get(sheet.id)??Math.max(0,sales-paid);
   const name=invoiceName(sheet.name,"فاتورة "+(index+1));
   const createdAt=sheet.createdAt||c.createdAt||"";
   const items=rows.filter(r=>!r.isSeparator).map(r=>({...r,total:sheetLineAmount(r)}));
   const inv:Invoice={id,documentMode:sheet.documentMode,customerId:c.id,customerName:c.name,customerAddress:c.address||"",customerPhone:c.phone||"",
    date:createdAt.slice(0,10),createdAt,displayName:name,invoiceNumber:name,items,
    grandTotal:t.netTotal,paidAmount:paid,remainingAmount:remaining,dueDate:extras?.dueDate,
    notes:extras?.notes,printSnapshot:sheet.printSnapshot};
   all.push(inv);entries.set(id,{customer:c,sheet});amounts.set(id,{sales,paid,remaining})
  }
 }
 return {all,entries,amounts}
}
