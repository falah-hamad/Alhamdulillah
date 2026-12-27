import type {AccountingSheet, Invoice} from "../types";
import {sheetTotals} from "./sheetReferences";
import type {SalesPrintRecord} from "./templatePrintData";

export type LegacyReturn = SalesPrintRecord & {invoiceId?:string;printSnapshot?:Invoice["printSnapshot"]};

// The source may already have reduced quantities. Only fold physical returns
// represented by separate adjustment rows, never cash-only credits.
export function currentSheet(sheet:AccountingSheet):AccountingSheet {
  const adjustments=new Set(sheet.rows.filter(r=>r.isSalesReturnAdjustment).map(r=>r.salesReturnId));
  if(!adjustments.size)return sheet;
  const reductions=new Map<string,{qty:number;gross:number}>();
  const offsets=new Map<string,number>();
  let discount=0;
  for(const record of sheet.salesReturns||[]){
    if(!adjustments.has(record.id)||offsets.has(record.id))continue;
    let offset=0;
    for(const line of record.lines){
      if(line.disposition==="credit-only")continue;
      const sum=reductions.get(line.lineId)||{qty:0,gross:0};
      sum.qty+=line.quantity;
      sum.gross+=line.gross;
      reductions.set(line.lineId,sum);
      offset+=line.amount;
      discount+=line.discount;
    }
    if(offset)offsets.set(record.id,offset);
  }
  if(!reductions.size)return sheet;
  const rows=sheet.rows.flatMap(row=>{
    const offset=row.isSalesReturnAdjustment&&row.salesReturnId?offsets.get(row.salesReturnId):0;
    if(offset){
      const total=Math.round((row.total+offset)*100)/100;
      return total?[{...row,total,unitPrice:total}]:[];
    }
    const cut=reductions.get(row.id);
    if(!cut)return [row];
    const quantity=Math.round((row.quantity-cut.qty)*1e8)/1e8;
    const total=Math.round((row.total-cut.gross)*100)/100;
    return quantity>0?[{...row,quantity,total}]:[];
  });
  const before=sheetTotals(sheet.rows,sheet.invoiceExtras);
  const invoiceExtras={...sheet.invoiceExtras,discountMode:"amount" as const,discountValue:Math.max(0,Math.round((before.discountAmount-discount)*100)/100)};
  // A malformed old record must never change the balance on a printed invoice.
  return sheetTotals(rows,invoiceExtras).netTotal===before.netTotal?{...sheet,rows,invoiceExtras}:sheet;
}

export function originalInvoice(i:Invoice):Invoice|undefined {
  const b=i.salesReturnBase;
  if(!b)return i.salesReturns?.length||i.invoiceMovements?.length?undefined:i;
  return {...i,items:b.items,invoiceExtras:b.invoiceExtras,installments:b.installments,
    salesReturns:[],invoiceMovements:[],salesReturnBase:undefined,grandTotal:b.total,
    paidAmount:b.paid,remainingAmount:Math.max(0,b.total-b.paid)};
}

export type HistoryLine={name:string;quantity?:number;unitPrice?:number;delta:number};
export type InvoiceHistoryEntry={id:string;at:string;kind:"return"|"credit"|"add"|"increase"|"price";name:string;delta:number;reason:string;lines?:HistoryLine[];detail?:{batch:import("./invoiceMovements").MovementBatch;step:import("./invoiceMovements").MovementResult}};

// Keep each historical document as one movement, while exposing its individual
// lines for display. Never invent previous quantities/prices for old records.
export function invoiceHistory(i:Invoice,legacy:LegacyReturn[]=[]):InvoiceHistoryEntry[]{
  const seen=new Set<string>();
  const steps=(i.invoiceMovements||[]).flatMap(batch=>batch.steps.map(step=>{
    if(step.returnId)seen.add(step.returnId);
    return {id:step.id,at:batch.at,kind:step.kind,name:step.name,delta:step.delta,reason:batch.reason,detail:{batch,step}};
  }));
  const others:InvoiceHistoryEntry[]=[];
  for(const r of i.salesReturns||[]){
    if(seen.has(r.id))continue;
    seen.add(r.id);
    others.push({id:r.id,at:r.at,kind:r.kind==="credit-note"||r.lines.every(l=>l.disposition==="credit-only")?"credit":"return",
      name:r.reason||"ترجيع بضاعة",lines:r.lines.map(l=>({name:l.name,quantity:l.quantity,unitPrice:l.originalUnitPrice,delta:-l.amount})),delta:-r.amount,reason:r.reason});
  }
  for(const r of legacy){
    if(r.kind!=="return"||r.invoiceId!==i.id||seen.has(r.id))continue;
    seen.add(r.id);
    others.push({id:r.id,at:r.createdAt,kind:"return",name:r.note||"مرتجع سابق",lines:r.items.filter(l=>!l.isPaymentRow&&!l.isSeparator&&!l.isRemainingRow).map(l=>({name:l.details,quantity:l.quantity,unitPrice:l.singleUnitPrice??l.unitPrice,delta:-Math.abs(l.total)})),delta:-Math.abs(r.amount),reason:r.note||"سجل سابق"});
  }
  return [...steps,...others].sort((a,b)=>a.at.localeCompare(b.at));
}
