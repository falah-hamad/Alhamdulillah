import type {AccountingSheet, Invoice} from "../types";
import {invoiceLineGroups} from "./invoiceLineGroups";
import {sheetTotals} from "./sheetReferences";
import {availableReturnQuantity} from "./salesReturns";
import type {SalesPrintRecord} from "./templatePrintData";

export type LegacyReturn = SalesPrintRecord & {invoiceId?:string;printSnapshot?:Invoice["printSnapshot"]};

// The source may already have reduced quantities. Only fold physical returns
// represented by separate adjustment rows, never cash-only credits.
export function currentSheet(sheet:AccountingSheet,combine=true):AccountingSheet {
  const adjustments=new Set(sheet.rows.filter(r=>r.isSalesReturnAdjustment).map(r=>r.salesReturnId));
  const grouped=(s:AccountingSheet):AccountingSheet=>combine?({...s,rows:invoiceLineGroups(s.rows,s.invoiceMovements,s.invoiceExtras).map(g=>g.row)}):s;
  if(!adjustments.size)return grouped(sheet);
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
  if(!reductions.size)return grouped(sheet);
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
    return quantity>0?[{...row,quantity,total,unitPrice:Math.round(total/quantity*100)/100}]:[];
  });
  const before=sheetTotals(sheet.rows,sheet.invoiceExtras);
  const invoiceExtras={...sheet.invoiceExtras,discountMode:"amount" as const,discountValue:Math.max(0,Math.round((before.discountAmount-discount)*100)/100)};
  // A malformed old record must never change the balance on a printed invoice.
  return sheetTotals(rows,invoiceExtras).netTotal===before.netTotal?grouped({...sheet,rows,invoiceExtras}):sheet;
}

export function originalInvoice(i:Invoice):Invoice|undefined {
  const b=i.salesReturnBase;
  if(!b)return i.salesReturns?.length||i.invoiceMovements?.length?undefined:i;
  return {...i,items:b.items,invoiceExtras:b.invoiceExtras,installments:b.installments,
    salesReturns:[],invoiceMovements:[],salesReturnBase:undefined,grandTotal:b.total,
    paidAmount:b.paid,remainingAmount:Math.max(0,b.total-b.paid)};
}

export type HistoryLine={name:string;quantity?:number;quantityBefore?:number;quantityAfter?:number;unitPrice?:number;discount?:number;financialOnly?:boolean;delta:number};
export type InvoiceHistoryEntry={origin?:import("./invoiceMovements").MovementOrigin;id:string;at:string;kind:"return"|"credit"|"add"|"increase"|"price";name:string;delta:number;reason:string;cancelled?:import("./movementCancellation").MovementCancellation;canCancel?:boolean;lines?:HistoryLine[];detail?:{batch:import("./invoiceMovements").MovementBatch;step:import("./invoiceMovements").MovementResult}};

// Older structured returns predate per-line snapshots. Reconstruct only the
// prefix that can be reconciled with the preserved sale and the next known
// quantity (or the current eligible quantity). Never infer from item names.
function reconstructReturnQuantities(i:Invoice,legacy:LegacyReturn[]){
 const result=new Map<string,{quantityBefore:number;quantityAfter:number}>();
 const records=i.salesReturns||[],b=i.salesReturnBase;
 if(!b||!records.length)return result;
 const linked=new Set((i.invoiceMovements||[]).flatMap(m=>m.steps.map(s=>s.returnId)));
 const firstBatch=(i.invoiceMovements||[]).slice().sort((a,b)=>a.at.localeCompare(b.at))[0];
 const external=legacy.filter(r=>r.kind==="return"&&r.invoiceId===i.id&&!records.some(x=>x.id===r.id));
 const earliestExternal=external.map(r=>r.createdAt).sort()[0];
 const cutoff=[firstBatch?.at,earliestExternal].filter(Boolean).sort()[0];
 const ordered=records.filter(r=>!linked.has(r.id)&&(!cutoff||r.at<cutoff)).slice().sort((a,b)=>a.at.localeCompare(b.at));
 if(!ordered.length||ordered[0].at!==b.capturedAt)return result;
 const qty=new Map(b.items.filter(r=>!r.isPaymentRow&&!r.isSeparator&&!r.isRemainingRow&&!r.isDiscountRow).map(r=>[r.id,r.quantity]));
 const candidate=new Map<string,{key:string;quantityBefore:number;quantityAfter:number}[]>();
 const invalid=new Set<string>();
 const round=(n:number)=>Math.round(n*1e8)/1e8;
 for(const r of ordered)for(const l of r.lines){
  const before=qty.get(l.lineId);
  if(before===undefined||!Number.isFinite(before)||l.disposition==="credit-only"||l.quantity>before+1e-8){invalid.add(l.lineId);continue}
  const after=round(before-l.quantity);qty.set(l.lineId,after);
  if(l.quantityBefore!=null&&Math.abs(l.quantityBefore-before)>1e-8)invalid.add(l.lineId);
  if(l.quantityAfter!=null&&Math.abs(l.quantityAfter-after)>1e-8)invalid.add(l.lineId);
  const rows=candidate.get(l.lineId)||[];rows.push({key:r.id+"|"+l.lineId,quantityBefore:before,quantityAfter:after});candidate.set(l.lineId,rows);
 }
 for(const [id,rows] of candidate){
  if(invalid.has(id))continue;
  // Any intervening unlinked legacy operation makes the timeline uncertain.
  if(earliestExternal&&(!firstBatch||earliestExternal<=firstBatch.at))continue;
  const next=(i.invoiceMovements||[]).flatMap(batch=>batch.steps.map(step=>({batch,step}))).filter(x=>x.step.lineId===id&&x.batch.at>=ordered.at(-1)!.at).sort((a,b)=>a.batch.at.localeCompare(b.batch.at))[0];
  // A standalone return after the prefix is not silently included in today's balance.
  if(records.some(r=>!linked.has(r.id)&&!ordered.includes(r)&&r.lines.some(l=>l.lineId===id)&&(!next||r.at<=next.batch.at)))continue;
  const raw=i.items.find(r=>r.id===id);
  const observed=next?.step.quantityBefore??(raw?availableReturnQuantity(i,raw):0);
  if(Number.isFinite(observed)&&Math.abs(observed-(qty.get(id)??-1))<=1e-8)for(const {key,...q} of rows)result.set(key,q);
 }
 return result;
}
// Keep each historical document as one movement, while exposing its individual
// lines for display. Never invent previous quantities/prices for old records.
export function invoiceHistory(i:Invoice,legacy:LegacyReturn[]=[]):InvoiceHistoryEntry[]{
  const seen=new Set<string>();
  const reconstructed=reconstructReturnQuantities(i,legacy);
  const steps=(i.invoiceMovements||[]).flatMap(batch=>batch.steps.map(step=>{
    if(step.returnId)seen.add(step.returnId);
    const linkedRecord=step.kind==="return"?(step.cancelled?.archivedReturn||(i.salesReturns||[]).find(r=>r.id===step.returnId)):undefined;
    return {origin:batch.origin,id:step.id,at:batch.at,kind:step.kind,name:step.name,delta:step.delta,reason:batch.reason,canCancel:!step.cancelled,cancelled:step.cancelled,detail:{batch,step},
      ...(linkedRecord?{lines:linkedRecord.lines.map(l=>({name:l.name,quantity:l.quantity,quantityBefore:step.invoiceQuantityBefore??step.quantityBefore,quantityAfter:step.invoiceQuantityAfter??step.quantityAfter,unitPrice:l.originalUnitPrice,discount:l.discount,delta:-l.amount}))}:{})};
  }));
  const others:InvoiceHistoryEntry[]=[];
  for(const r of [...(i.salesReturns||[]),...(i.invoiceMovements||[]).flatMap(b=>b.archivedReturn&&b.cancelled?[b.archivedReturn]:[])]){
    if(seen.has(r.id))continue;
    seen.add(r.id);
    others.push({origin:r.origin,id:r.id,at:r.at,kind:r.kind==="credit-note"||r.lines.every(l=>l.disposition==="credit-only")?"credit":"return",
      name:r.reason||"ترجيع بضاعة",canCancel:!(i.invoiceMovements||[]).some(b=>b.archivedReturn?.id===r.id&&b.cancelled),cancelled:(i.invoiceMovements||[]).find(b=>b.archivedReturn?.id===r.id)?.cancelled,lines:r.lines.map(l=>({name:l.name,quantity:l.quantity,unitPrice:l.originalUnitPrice,discount:l.discount,financialOnly:l.disposition==="credit-only",
      ...(l.disposition==="credit-only"?{}:l.quantityBefore!=null&&l.quantityAfter!=null?{quantityBefore:l.quantityBefore,quantityAfter:l.quantityAfter}:reconstructed.get(r.id+"|"+l.lineId)),delta:-l.amount})),delta:-r.amount,reason:r.reason});
  }
  for(const r of legacy){
    if(r.kind!=="return"||r.invoiceId!==i.id||seen.has(r.id))continue;
    seen.add(r.id);
    others.push({id:r.id,at:r.createdAt,kind:"return",name:r.note||"مرتجع سابق",lines:r.items.filter(l=>!l.isPaymentRow&&!l.isSeparator&&!l.isRemainingRow).map(l=>({name:l.details,quantity:l.quantity,unitPrice:l.singleUnitPrice??l.unitPrice,delta:-Math.abs(l.total)})),delta:-Math.abs(r.amount),reason:r.note||"سجل سابق"});
  }
  return [...steps,...others].sort((a,b)=>a.at.localeCompare(b.at));
}
