import {returnPresets,returnPresetDesign,type ReturnPresetId} from "./returnPresets";
import {block,column,type Doc,type Design} from "./model";
import {defaultPrintTemplate,type PrintTemplate} from "../lib/documentTemplates";
import {movementSummary} from "../lib/movementPrintSummary";
import type {InvoiceHistoryEntry} from "../lib/invoiceViews";
import {movementPrintHeaders} from "../lib/movementPrintSchema";

// The ten visual designs are reused, with movement fields instead of return fields.
export const movementPresets=returnPresets;
export const movementPresetKey=(id:ReturnPresetId)=>"builtin-invoice-movement-"+id;
export function movementPresetDesign(id:ReturnPresetId="modern"):Design{
 const d=returnPresetDesign(id),thermal=id==="thermal58"||id==="thermal80",compact=id==="compact"||thermal;
 d.blocks=d.blocks.flatMap(b=>{
  if(b.type==="text"&&b.text.includes("رقم المرتجع:"))return [{...b,text:"رقم المستند: {{الرقم}}    |    التاريخ: {{التاريخ}}"}];
  if(b.type==="text"&&b.text.includes("الفاتورة الأصلية:"))return [{...b,text:"رقم الفاتورة: {{رقم الفاتورة الأصلية}}"}];
  if(b.type==="field"&&b.text==="سبب المرتجع")return [{...b,text:"سبب الحركة",prefix:"سبب الحركة: "}];
  if(b.type==="field"&&b.text==="طريقة رد المبلغ")return [{...b,text:"دخول المخزون",prefix:"دخول المخزون: "},{...b,id:block("field").id,text:"خروج المخزون",prefix:"خروج المخزون: "}];
  if(b.type==="totals")return [{...b,layout:"عمودي",w:compact?100:Math.max(b.w,75),columns:{0:{...column(),width:2.8,align:"right"},1:{...column(),width:1.2,align:"left",color:d.accent}}},{...block("field","مرجع الإجماليات"),size:thermal?6.5:8,prefix:"",color:"#64748b",h:thermal?5:7,gap:1}];
  if(b.type==="table"){
   const columns=Object.fromEntries(movementPrintHeaders.map((_,i)=>[i,{...column(),width:i===2?3:i===7?1.6:1.2,align:i===2?"right":"center"}]));
   // The operation heading and top metadata carry date and type. On compact
   // paper prioritize item, quantity delta and amount; all columns can be restored.
   columns[0].hidden=true;columns[1].hidden=true;
   [0,1,2,3,8,4,5,6,9,7].forEach((i,n)=>columns[i].order=n);
   columns[8].label="فرق الكمية";columns[7].label="فرق المبلغ";columns[7].bold=true;columns[7].color=d.accent;
   if(compact){columns[3].hidden=true;columns[4].hidden=true;columns[5].hidden=true;columns[9].hidden=true;}
   if(id==="thermal58")columns[6].hidden=true;
   return [{...b,columns,size:thermal?7:compact?8.5:9}];
  }
  return [b];
 });
 return d;
}
export function readyMovementTemplate(id:ReturnPresetId):PrintTemplate{
 const p=movementPresets.find(x=>x.id===id)!;
 return {...defaultPrintTemplate,id:"",name:p.name,documentKind:"invoiceMovements",builtinKey:movementPresetKey(id),design:movementPresetDesign(id)};
}
export function movementSample(n=3):Doc{
 const examples=[
  ["2026-12-29","ترجيع بضاعة","صبانة حجم 20",10,5,3000,3000,-15000,-5,0],
  ["2026-12-29","زيادة كمية","صبانة حجم 21",5,8,3000,3000,9000,3,0],
  ["2026-12-29","تعديل السعر والخصم","صبانة حجم 22",5,5,3000,2800,-1000,0,200],
  ["2026-12-29","إضافة بضاعة","صبانة حجم 23",0,2,0,3000,6000,2,0]
 ];
 const rows=Array.from({length:n},(_,i)=>examples[i%examples.length].slice());
 let value=330000;
 const kinds=["return","increase","price","add"] as const;
 const records=rows.map((r,i)=>{
  const delta=Number(r[7]),before=value;value+=delta;
  const step={id:"sample-"+i,kind:kinds[i%4],lineId:"l"+i,name:String(r[2]),quantityBefore:Number(r[3]),quantityAfter:Number(r[4]),unitPriceBefore:Number(r[5]),unitPriceAfter:Number(r[6]),discount:Number(r[9]),delta,before,after:value,paid:100000,stockIn:Math.max(0,-Number(r[8])),stockOut:Math.max(0,Number(r[8]))};
  const batch={id:"sample-"+i,at:"2026-12-29",reason:"مثال",requestKey:"sample-"+i,steps:[step],before,after:value,paid:100000,remaining:value-100000,credit:0,refund:0};
  return {id:step.id,at:batch.at,kind:step.kind,name:step.name,reason:batch.reason,delta,detail:{batch,step}} satisfies InvoiceHistoryEntry;
 });
 const financial=movementSummary(records,n===1,{sales:value,paid:100000,remaining:Math.max(0,value-100000)});
 return {id:"demo",reference:"00009",title:n===1?"ترجيع بضاعة":"كشف حركات الفاتورة",label:"مثال توضيحي لكشف الحركات",party:"أحمد علي",date:"2026-12-29",headers:movementPrintHeaders,rows,
  ...(n===1?{}:{tableGroups:rows.map((r,i)=>({heading:r[1]+" رقم "+(i+1)+" | "+r[0],headers:movementPrintHeaders,rows:[r],summaryLabel:"صافي فرق الحركة",summaryValue:Number(r[7])}))}),
  totals:financial.totals,
  fields:{"رقم الفاتورة الأصلية":"00009","نوع الحركة":n===1?"ترجيع بضاعة":"كشف حركات الفاتورة","رقم الحركة":n===1?"MOV-1":"","سبب الحركة":n===1?"ترجيع بضاعة سليمة":"","دخول المخزون":rows.reduce((v,r)=>v+Math.max(0,-Number(r[8])),0),"خروج المخزون":rows.reduce((v,r)=>v+Math.max(0,Number(r[8])),0),"عدد الحركات":n,...financial.fields}};
}
