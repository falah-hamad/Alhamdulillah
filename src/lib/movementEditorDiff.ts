import type {AccountingSheetRow,AccountingInvoiceExtras,Invoice,Product} from "../types";
import {applyInvoiceMovements,liveMovementRows,movementWorkingInvoice,movementVersion,type MovementRequest,type MovementStep} from "./invoiceMovements";
import {availableStockReturnQuantity} from "./salesReturns";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";
import {invoiceLineGroups,expandGroupedInvoiceRows} from "./invoiceLineGroups";
import {sheetTotals} from "./sheetReferences";
const money=(n:number)=>Math.round(n*100)/100;
const quantity=(n:number)=>Math.round(n*1e8)/1e8;
const ordinary=(r:AccountingSheetRow)=>!r.isSeparator&&!r.sheetReference&&!r.isSalesReturnAdjustment;
function rawMovementEditorRows(invoice:Invoice):AccountingSheetRow[]{
 const source=movementWorkingInvoice(invoice);
 const live=liveMovementRows(source),liveIds=new Set(live.map(r=>r.id));
 const hidden=source.items.filter(r=>!r.isPaymentRow&&!r.isSeparator&&!r.isRemainingRow&&!r.isDiscountRow&&!r.isSalesReturnAdjustment&&!liveIds.has(r.id)&&r.quantity>0&&r.total>=0&&!source.salesReturns?.some(ret=>ret.lines.some(x=>x.lineId===r.id)));
 if(hidden.length)throw Error("توجد بنود غير قابلة للربط المالي في هذه الفاتورة؛ استخدم المرتجعات أو راجع البنود القديمة.");
 const total=money(live.reduce((n,r)=>n+r.total,0));
 if(total!==money(getInvoiceLedgerTotals(source).sales))throw Error("الورقة تتضمن رصيداً أو تسويات غير موزعة على البضاعة؛ يلزم مراجعتها قبل تسجيل حركة.");
 return live.map(r=>({...r,unit:r.unit||""}));
}
function editorGroups(invoice:Invoice){return invoiceLineGroups(rawMovementEditorRows(invoice),!invoice.invoiceExtras&&invoice.items.some(r=>r.isPaymentRow||r.isSeparator&&r.paidAmount)?undefined:invoice.invoiceMovements,invoice.invoiceExtras)}
export function movementEditorRows(invoice:Invoice):AccountingSheetRow[]{return editorGroups(invoice).map(g=>g.row)}
export type EditorMovementOptions={origin?:MovementRequest["origin"];id:string;at:string;expected:string;installmentDate?:string;reason?:string;dispositions?:Record<string,"restock"|"damaged">;allowCreditSale?:boolean;refundAmount?:number;refundMethod?:string;printSnapshot?:MovementRequest["printSnapshot"]};
/** Classify by stable source row ID, not visible row order or product name.
 * Return before repricing remaining goods; when increasing AND repricing, the
 * existing units are repriced first and the extra units sold at the new price.
 * All returns are released before new stock is sold where possible. */
export function deriveEditorMovements(source:Invoice,rows:AccountingSheetRow[],extras:AccountingInvoiceExtras,products:Product[],opts:EditorMovementOptions){
 if(movementVersion(source)!==opts.expected)throw Error("تغيرت الفاتورة أثناء التعديل. أعد فتح تسجيل الحركة.");
 const groups=editorGroups(source);
 if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("تكرر مرجع بند في الفاتورة.");
 rows=expandGroupedInvoiceRows(rows,groups);
 const before=groups.flatMap(g=>g.parts),oldMap=new Map(before.map(r=>[r.id,r]));
 const used=rows.filter(r=>r.details?.trim()||Number(r.total)||Number(r.unitPrice)||Number(r.quantity)>0||r.productId);
 if(new Set(used.map(r=>r.id)).size!==used.length)throw Error("تكرر مرجع بند في الفاتورة.");
 for(const r of used){
  if(!ordinary(r))throw Error("لا يمكن إدراج مراجع حسابات أو تسديدات من تسجيل حركة بضاعة.");
  if(!r.details?.trim()||!Number.isFinite(Number(r.quantity))||r.quantity<0||quantity(r.quantity)!==r.quantity||!Number.isFinite(Number(r.unitPrice))||r.unitPrice<0||money(r.unitPrice)!==r.unitPrice)throw Error("راجع بيان البند والكمية والسعر.");
  if(!r.quantity&&!oldMap.has(r.id))throw Error("حدد كمية موجبة للبضاعة الجديدة.");
 }
 const remaining=used.filter(r=>r.quantity>0).map(r=>{const old=oldMap.get(r.id);return {...r,total:old&&old.quantity===r.quantity&&old.unitPrice===r.unitPrice?old.total:money(r.quantity*r.unitPrice)}});
 const targetTotal=money(sheetTotals(remaining,extras).netTotal);
 const discount=money(remaining.reduce((s,r)=>s+r.total,0)-targetTotal);
 // The same allocation rule as the movement engine, applied to the proposed
 // editor rows, so the invoice-level discount becomes exact per-line values.
 const gross=remaining.reduce((s,r)=>s+Math.round(r.total*100),0),discountCents=Math.round(discount*100);
 const shares=remaining.map(r=>{const exact=gross?discountCents*Math.round(r.total*100)/gross:0;return {id:r.id,value:Math.floor(exact),rem:exact-Math.floor(exact)}});
 let left=discountCents-shares.reduce((s,r)=>s+r.value,0);
 for(const r of [...shares].sort((a,b)=>b.rem-a.rem)){if(left>0){r.value++;left--}}
 if(left||discount<0)throw Error("تعذر توزيع الخصم على البضاعة.");
 const targets=remaining.map(r=>{const total=money(r.total-(shares.find(s=>s.id===r.id)?.value||0)/100);return {...r,net:total,netPrice:money(total/r.quantity)}});
 const targetMap=new Map(targets.map(r=>[r.id,r]));
 const steps:MovementStep[]=[];
 const working=movementWorkingInvoice(source);
 const request=():MovementRequest=>({id:opts.id,at:opts.at,expected:opts.expected,steps,origin:opts.origin,reason:opts.reason?.trim()||(opts.origin==="correction"?"تصحيح خطأ في التسجيل":"حركة فعلية بطلب العميل"),installmentDate:opts.installmentDate,allowCreditSale:true,refundAmount:0,refundMethod:opts.refundMethod,printSnapshot:opts.printSnapshot});
 const unchanged=(old:AccountingSheetRow,next:typeof targets[number])=>old.productId===next.productId&&old.details===next.details&&old.unit===next.unit;
 // Changes to a linked item's text/unit are not proof of a different physical item.
 for(const n of targets){const old=oldMap.get(n.id);if(old&&old.productId&&old.productId===n.productId&&!unchanged(old,n))throw Error("لتغيير نوع أو وحدة البضاعة المرتبطة بالمخزون، احذف البند القديم واختر البديل من عربة التسوق. لا تغيّر الاسم فقط.");}
 const addReturn=(old:AccountingSheetRow,q:number)=>{
   const raw=working.items.find(r=>r.id===old.id)!;
   const tracked=Math.min(q,availableStockReturnQuantity(working,raw)),legacy=quantity(q-tracked);
   if(tracked>0)steps.push({kind:"return",id:"return-"+old.id+"-tracked",lineId:old.id,quantity:tracked,disposition:opts.origin==="correction"?"restock":opts.dispositions?.[old.id]||"restock"});
   if(legacy>0)steps.push({kind:"return",id:"return-"+old.id+"-legacy",lineId:old.id,quantity:legacy,disposition:"legacy-untracked"});
 };
 for(const old of before){const n=targetMap.get(old.id),same=n&&unchanged(old,n);const q=quantity(old.quantity-(same?n!.quantity:0));if(q>0)addReturn(old,q)}
 // Repricing must use current remainder after return; new lots at different
 // prices/costs remain distinct. Do not silently overwrite source row IDs.
 let projected=steps.length?applyInvoiceMovements(source,products,request()).invoice:working;
 for(const n of targets){
  const old=oldMap.get(n.id),same=old&&unchanged(old,n);
  if(!same)continue;
  const available=Math.min(old.quantity,n.quantity);
  const existing=liveMovementRows(projected).find(r=>r.id===old.id);
  if(!existing)throw Error("تعذر تحديد الكمية الحالية من "+n.details);
  const retainedTotal=money(n.net*available/n.quantity);
  let id=existing.id;
  if(money(existing.total)!==retainedTotal){
   const stepId="price-"+n.id;
   steps.push({kind:"price",id:stepId,lineId:id,unitPrice:n.unitPrice,discount:Math.max(0,money(n.unitPrice-money(retainedTotal/available))),total:retainedTotal});
   projected=applyInvoiceMovements(source,products,request()).invoice;
   const revised=liveMovementRows(projected).find(r=>r.id===id)||liveMovementRows(projected).find(r=>r.id===opts.id+"-"+stepId+"-repriced");
   if(!revised)throw Error("تعذر تحديد البند بعد تغيير السعر.");
   id=revised.id;
  }
  const added=quantity(n.quantity-available);
  if(added>0){
   const value=money(n.net-retainedTotal),price=money(value/added);
   steps.push({kind:"increase",id:"increase-"+n.id,lineId:id,productId:n.productId,name:n.details,unit:n.unit,quantity:added,unitPrice:n.unitPrice,discount:Math.max(0,money(n.unitPrice-price)),total:value});
   projected=applyInvoiceMovements(source,products,request()).invoice;
  }
 }
 for(const n of targets){
  const old=oldMap.get(n.id);if(old&&unchanged(old,n))continue;
  steps.push({kind:"add",id:"add-"+n.id,productId:n.productId,name:n.details,unit:n.unit,quantity:n.quantity,unitPrice:n.unitPrice,discount:Math.max(0,money(n.unitPrice-n.netPrice)),total:n.net});
 }
 if(!steps.length)throw Error("لا توجد تغييرات فعلية في البضاعة أو السعر. استخدم تعديل الفاتورة العادي للتنسيق.");
 const preview=applyInvoiceMovements(source,products,request());
 if(money(preview.batch.after)!==targetTotal)throw Error("القيمة المستخرجة من الحركات لا تطابق الورقة المعدلة؛ لم يُحفظ أي تغيير.");
 return {request:{...request(),allowCreditSale:!!opts.allowCreditSale,refundAmount:opts.refundAmount||0},preview,targetTotal};
}

// Keep formatting/reordering in the existing invoice editor without recording
// a false sale or return. Financially changed drafts must use the movement review.
export function presentationOnlyRows(source:Invoice,rows:AccountingSheetRow[],extras:AccountingInvoiceExtras,stored:AccountingSheetRow[]):AccountingSheetRow[]|null{
 const groups=editorGroups(source),before=groups.map(g=>g.row);
 const used=rows.filter(r=>!r.isSeparator&&(r.details?.trim()||Number(r.total)||Number(r.unitPrice)||Number(r.quantity)>0||r.productId));
 const relevant=(r:AccountingSheetRow)=>JSON.stringify([r.id,r.productId||"",r.details,r.unit||"",r.quantity,r.unitPrice]);
 if(used.length!==before.length||new Set(used.map(r=>r.id)).size!==used.length||before.some(r=>!used.some(n=>relevant(n)===relevant(r))))return null;
 if(money(sheetTotals(used,extras).netTotal)!==money(getInvoiceLedgerTotals(source).sales))return null;
 const keys=["rowFontSize","rowFontColor","rowFontBold","rowFontItalic","rowFontUnderline","rowFontStrike","rowBackgroundColor"] as const;
 const expanded=expandGroupedInvoiceRows(rows,groups);
 const byId=new Map(expanded.map(r=>[r.id,r]));
 const originals=new Map(stored.map(r=>[r.id,r]));
 const apply=(r:AccountingSheetRow)=>{const n=byId.get(r.id);if(!n)return r;const next={...r};for(const key of keys){if(n[key]===undefined)delete next[key];else Object.assign(next,{[key]:n[key]})}return next;};
 const visible=expanded.flatMap(r=>originals.has(r.id)?[apply(originals.get(r.id)!)]:r.isManual&&!r.details.trim()&&!r.quantity&&!r.unitPrice&&!r.total&&!r.productId?[r]:[]);
 // Preserve hidden return adjustment rows and fully returned source rows.
 const seen=new Set(visible.map(r=>r.id));
 return [...visible,...stored.filter(r=>!seen.has(r.id))];
}
