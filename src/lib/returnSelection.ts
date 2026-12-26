import type {Invoice,InvoiceItem} from "../types";
import {availableReturnQuantity,availableStockReturnQuantity,returnGoods,returnedQuantity,type ReturnDisposition} from "./salesReturns";

export type ReturnSelectionValue={quantity:string;disposition:ReturnDisposition};
export type ReturnSelectionValues=Record<string,ReturnSelectionValue>;
export type ReturnSourceLine={id:string;name:string;sold:number;available:number;returned:number;unitPrice:number;unit?:string;stock:number};

const ordinary=(row:InvoiceItem)=>row.quantity>0&&!!row.details?.trim()&&!row.isSeparator&&!row.isPaymentRow&&!row.isRemainingRow&&!row.isDiscountRow&&!row.sheetReference&&!row.isSalesReturnAdjustment&&row.total>=0;

/** A previously returned native line may no longer exist in the net projection.
 * Keep its original row visible but never make it selectable again. IDs, not names
 * or positions, identify financial lines (two identical products can have different prices).
 */
export function returnSourceLines(invoice:Invoice):ReturnSourceLine[]{
 const current=new Map(invoice.items.filter(ordinary).map(row=>[row.id,row]));
 const original=(invoice.salesReturnBase?.items||invoice.items).filter(ordinary);
 const originalIds=new Set(original.map(row=>row.id));
 const source=[...original,...[...current.values()].filter(row=>!originalIds.has(row.id))];
 const eligible=new Map(returnGoods(invoice).map(row=>[row.id,row]));
 return source.map(row=>{
   const live=eligible.get(row.id),already=returnedQuantity(invoice,row.id);
   const available=live?availableReturnQuantity(invoice,live):0;
   return {id:row.id,name:row.details,sold:Math.max(row.quantity,available+already),available,returned:already,unitPrice:live?.unitPrice??row.unitPrice,unit:row.unit,stock:live?availableStockReturnQuantity(invoice,live):0};
 });
}
export function dispositionLimit(line:ReturnSourceLine,kind:ReturnDisposition){
 if(kind==="restock"||kind==="damaged")return line.stock;
 if(kind==="legacy-untracked")return Math.max(0,Math.round((line.available-line.stock)*1e8)/1e8);
 return line.available;
}
export function returnDispositionOptions(invoice:Invoice,line:ReturnSourceLine):ReturnDisposition[]{
 const kinds:ReturnDisposition[]=[];
 if(line.stock>0)kinds.push("restock","damaged");
 if((invoice.embeddedSheetId||invoice.invoiceExtras)&&line.available-line.stock>1e-8)kinds.push("legacy-untracked");
 if(line.available>0)kinds.push("credit-only");
 return kinds;
}
export function addReturnSelections(invoice:Invoice,previous:ReturnSelectionValues,ids:readonly string[]):ReturnSelectionValues{
 const eligible=new Map(returnSourceLines(invoice).filter(line=>line.available>1e-8).map(line=>[line.id,line]));
 const next={...previous};
 for(const id of new Set(ids)){
   const line=eligible.get(id);
   if(!line||next[id])continue;
   const disposition=returnDispositionOptions(invoice,line)[0];if(!disposition)continue;
   // Default to a single piece, or the fractional remainder; never invent stock.
   const quantity=Math.min(1,dispositionLimit(line,disposition));
   if(quantity>0)next[id]={quantity:String(quantity),disposition};
 }
 return next;
}
