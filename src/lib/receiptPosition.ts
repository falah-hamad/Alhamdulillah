import type {AccountingInvoicePaymentEntry,AccountingSheetRow,InvoiceItem} from "../types";

export function lastPurchasedRow(rows:Pick<AccountingSheetRow,"id"|"isSeparator"|"details"|"total"|"sheetReference">[]):string|null {
 return rows.filter(r=>!r.isSeparator&&(r.details?.trim()||r.total||r.sheetReference)).at(-1)?.id??null;
}

// Original ledger markers preserve their physical location even when the
// transaction date was never supplied. Markers regenerated at the end by
// writePaper are NOT evidence of the original location for an extras receipt.
export function invoiceReceiptPositions(items:InvoiceItem[]){
 const goods=items.filter(r=>r&&!r.isSeparator&&!r.isPaymentRow&&!r.isRemainingRow);
 const map=new Map<string,{after:string|null;amount:number;interspersed:boolean;separator:boolean}>();
 let preceding:string|null=null,count=0;
 const candidates=new Map<string,{after:string|null;amount:number;interspersed:boolean;separator:boolean}[]>();
 (items||[]).forEach((r,k)=>{
  if(!r)return;
  if(r.isSeparator||r.isPaymentRow){
   const amount=Number(r.isSeparator?r.paidAmount:r.total||r.unitPrice)||0;
   if(amount>0||r.isSeparator){const id=r.id||"receipt-"+k,list=candidates.get(id)||[];list.push({after:preceding,amount,interspersed:count<goods.length,separator:!!r.isSeparator});candidates.set(id,list)}
  }else if(!r.isRemainingRow){preceding=r.id||"line-"+count;count++}
 });
 for(const [id,list] of candidates){
  if(list.length===1){map.set(id,list[0]);continue}
  // writePaper clears the old separator amount when making a new, trailing
  // mirror with the exact same ID. Its still-interspersed separator is the
  // stronger evidence of position; multiple conflicting real markers aren't.
  const originals=list.filter(v=>v.separator&&v.interspersed);
  const mirrors=list.filter(v=>!v.separator&&!v.interspersed&&v.amount>0);
  if(originals.length===1&&mirrors.length===list.length-1&&mirrors.every(v=>v.amount===mirrors[0].amount))
   map.set(id,{...originals[0],amount:mirrors[0].amount});
 }
 return map;
}
export function recoverReceiptPositions(payments:AccountingInvoicePaymentEntry[],items:InvoiceItem[],legacy=false){
 const positions=invoiceReceiptPositions(items);
 return payments.map(p=>{
  if(p.ledgerAfterRowId!==undefined)return p;
  const marker=positions.get(p.id);
  if(!marker||Math.round(marker.amount*100)!==Math.round(p.amount*100)||!legacy&&!marker.interspersed&&!marker.separator)return p;
  return {...p,ledgerAfterRowId:marker.after};
 });
}
