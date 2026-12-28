import type {AccountingSheetRow,AccountingInvoiceExtras} from "../types";
import type {MovementBatch,MovementStep} from "./invoiceMovements";

const money=(n:number)=>Math.round(n*100)/100;
const qty=(n:number)=>Math.round(n*1e8)/1e8;

// Only join lots that were explicitly created by an increase of an existing
// line. Never guess linkage from a name or combine differently priced/costed
// stock. Keep distinct chronological rows when receipt positions matter.
export function invoiceLineGroups(rows:AccountingSheetRow[],batches:MovementBatch[]|undefined,extras:AccountingInvoiceExtras|undefined){
 const groups=new Map<string,AccountingSheetRow[]>();
 if(!batches?.length||extras?.installmentPayments?.some(p=>!p.cancelledAt)||extras?.installmentAgreement?.downPayment){
  return rows.map(row=>({row,parts:[row]}));
 }
 const parents=new Map<string,string>();
 for(const batch of batches){
  if(batch.cancelled)continue;
  let requested:MovementStep[];
  try{requested=JSON.parse(batch.requestKey).steps||[];if(!Array.isArray(requested))continue}catch{continue}
  for(const step of batch.steps){
   if(step.cancelled||step.kind!=="increase")continue;
   const original=requested.find(s=>s.kind==="increase"&&batch.id+"-"+s.id===step.id);
   if(original?.kind==="increase"&&original.lineId&&original.lineId!==step.lineId)parents.set(step.lineId,original.lineId);
  }
 }
 const root=(id:string)=>{const seen=new Set<string>();while(parents.has(id)&&!seen.has(id)){seen.add(id);id=parents.get(id)!}return id};
 const compatible=(r:AccountingSheetRow)=>r.quantity>0&&!r.isSeparator&&!r.sheetReference&&!r.isSalesReturnAdjustment&&r.total===money(r.quantity*r.unitPrice);
 for(const row of rows){
  // Inexact monetary allocation must remain its own line.
  const key=compatible(row)?JSON.stringify([root(row.id),row.productId||"",row.details,row.unit||"",row.unitPrice,row.unitCost??null]) : "row:"+row.id;
  const list=groups.get(key)||[];list.push(row);groups.set(key,list);
 }
 return [...groups.values()].map(parts=>{
  const first=parts[0];
  const row=parts.length===1?first:{...first,quantity:qty(parts.reduce((n,r)=>n+r.quantity,0)),total:money(parts.reduce((n,r)=>n+r.total,0))};
  return {row,parts};
 });
}

// The editor shows a single current quantity, while the engine still receives
// each original lot ID. Take reductions from the latest lot first; additions
// use the first lot. The original stock/return history is never rewritten.
export function expandGroupedInvoiceRows(draft:AccountingSheetRow[],groups:ReturnType<typeof invoiceLineGroups>){
 const byId=new Map(groups.map(g=>[g.row.id,g]));
 return draft.flatMap(row=>{
  const group=byId.get(row.id);
  if(!group||group.parts.length===1)return [row];
  const original=group.row;
  if(!Number.isFinite(row.quantity)||row.quantity<0||qty(row.quantity)!==row.quantity)throw Error("راجع كمية البند.");
  if(row.details!==original.details||row.productId!==original.productId||row.unit!==original.unit){
   // Treat a replacement as a new target; old parts will all be returned.
   return [row];
  }
  let remaining=Math.min(row.quantity,original.quantity);
  return group.parts.flatMap((part,index)=>{
   const kept=Math.min(remaining,part.quantity);
   remaining=qty(remaining-kept);
   const quantity=qty(kept+(index===0?Math.max(0,row.quantity-original.quantity):0));
   if(!quantity)return [];
   return [{...part,...row,id:part.id,quantity,total:money(quantity*row.unitPrice),createdAt:part.createdAt,stockPostedQuantity:part.stockPostedQuantity,stockPostedProductId:part.stockPostedProductId}];
  });
 });
}
