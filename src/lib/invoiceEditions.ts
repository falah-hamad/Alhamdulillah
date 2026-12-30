import type {Invoice,SystemSettings,Customer} from "../types";
import type {MovementBatch,MovementRequest} from "./invoiceMovements";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";
import {invoicePaper} from "./invoicePaper";
import {currentSheet} from "./invoiceViews";
import {preset,sheetDoc} from "../studio/model";
import {captureKind} from "../studio/invoiceDesign";

export type Edition = {
 id:string; number:number; at:string; actor:string; reason:string; reversal:boolean;
 before:number; after:number; local?:[string,string];
};
export const editions=(i:Invoice)=>(i.invoiceMovements||[]).flatMap(b=>b.editions||[]).sort((a,b)=>a.number-b.number);
export function freezeInvoice(i:Invoice,settings:SystemSettings,previous=false){
 const sheet=currentSheet(invoicePaper(i));
 const customer={id:i.customerId,name:i.customerName,phone:i.customerPhone||"",address:i.customerAddress||""} as Customer;
 const paper=sheetDoc(customer,sheet);
 const balance=getInvoiceLedgerTotals(i);
 paper.totals=[...(paper.totals||[]).slice(0,-3),["الإجمالي",balance.sales],["المسدّد",balance.paid],["المتبقي",balance.remaining]];
 const template=(previous&&i.printSnapshot)||captureKind(settings,i.documentMode==="openAccount"?"openAccount":"sales")||i.printSnapshot||{templateId:"builtin",name:"فاتورة",design:preset("sales"),branding:{companyName:settings.companyName,companyPhone:settings.companyPhone,companyAddress:settings.companyAddress,companyDescription:settings.companyDescription,logoUrl:settings.logoUrl,currency:settings.currency}};
 // Exclude audit chains and rollback data so each stored version has bounded depth.
 return {documentMode:i.documentMode,invoiceId:i.id,customerId:i.customerId,paper,template,balance,extras:i.invoiceExtras,installments:i.installments,items:i.items};
}
export type FrozenInvoice=ReturnType<typeof freezeInvoice>;
export function recordEdition(before:Invoice,after:Invoice,batch:MovementBatch,req:MovementRequest,settings:SystemSettings,actor:string,store?:(id:string,json:string)=>void){
 const prior=editions(before);
 if(prior.some(e=>e.id===req.id))throw Error("رقم الإصدار مستخدم مسبقاً.");
 const first=freezeInvoice(before,settings,!prior.length),second=freezeInvoice(after,settings);
 const pair:[string,string]=[JSON.stringify(first),JSON.stringify(second)];
 const entry:Edition={id:req.id,number:(prior.at(-1)?.number||1)+1,at:new Date().toISOString(),actor,reason:req.reason,reversal:!!req.cancelIds,before:first.balance.sales,after:second.balance.sales};
 if(store)pair.forEach((value,index)=>store(req.id+"-"+index,value));
 else entry.local=pair;
 const target=after.invoiceMovements?.find(b=>b.id===batch.id);
 if(!target)throw Error("تعذّر ربط الإصدار بالحركة.");
 target.editions=[...(target.editions||[]),entry];
}
