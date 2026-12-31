import test from "node:test";
import assert from "node:assert/strict";
import {block,preset,parseDesign,sample,sheetDoc} from "../src/studio/model";
import {toggleReceiptField,defaultReceiptDesign} from "../src/studio/receiptDesign";
import {paymentPlacements,totalsPlacements} from "../src/studio/documentPlacement";
import {layout} from "../src/studio/layout";
import {defaultPrintTemplate} from "../src/lib/documentTemplates";
import {withOpenAccountTemplate,savePrintDesign,resolvedInvoicePrint} from "../src/studio/invoiceDesign";
import {invoicePaper} from "../src/lib/invoicePaper";
import {importTemplate} from "../src/studio/templateImport";
import {readyReturnTemplate} from "../src/studio/returnPresets";
import type {Customer,Invoice,SystemSettings} from "../src/types";

const settings={currency:"د.ع",companyName:"ماستر"} as SystemSettings;
const ctx={font:"",measureText:(s:string)=>({width:s.length*1.2} as TextMetrics)};
test("each invoice keeps its own mode, identity and balance; seed once and edit independently",()=>{
 const design=preset("sales");
 const t={...defaultPrintTemplate,id:"sale",name:"الأصل",documentKind:"sales" as const,isDefault:true,design};
 const first=withOpenAccountTemplate({...settings,documentTemplates:{print:[t]}});
 const [source,copy]=first.documentTemplates!.print!;
 assert.equal(copy.documentKind,"openAccount");
 assert.deepEqual(copy.design?.blocks,source.design?.blocks);
 copy.design!.blocks[0].w=17;
 assert.notEqual(design.blocks[0].w,17);
 const second=withOpenAccountTemplate({...settings,documentTemplates:{print:savePrintDesign([source,copy],{...copy,id:"custom"})}});
 assert.equal(second.documentTemplates!.print!.length,3);
 const i={id:"x",customerId:"c",invoiceNumber:"42",items:[{id:"1",details:"صبانة",quantity:1,total:3000,unitPrice:3000}],paidAmount:0,grandTotal:3000,remainingAmount:3000,date:"2026-01-02"} as Invoice;
 const opened={...i,documentMode:"openAccount" as const};
 assert.equal(resolvedInvoicePrint(i,second)?.templateId,"sale");
 assert.equal(resolvedInvoicePrint(opened,second)?.templateId,"custom");
 const customer={id:"c",name:"علي"} as Customer;
 const doc=sheetDoc(customer,invoicePaper(opened));
 assert.equal(doc.title,"الحساب المفتوح");
 assert.deepEqual(doc.totals,sheetDoc(customer,invoicePaper(i)).totals);
 assert.equal(doc.reference,"42");
});
test("import retains manual text and settings, remaps return amount, reports incompatible fields",()=>{
 const src=readyReturnTemplate("modern");
 const text=src.design!.blocks.find(b=>b.type==="text")!;
 text.text="عنوان يدوي {{العنوان}}";
 const original=JSON.stringify(src);
 const {template,warnings}=importTemplate(src,"openAccount");
 assert.equal(template.id,"");assert.equal(template.isDefault,false);
 assert.equal(template.builtinKey,undefined);
 assert.equal(template.design!.blocks.find(b=>b.id===text.id)!.text,text.text);
 assert.equal(template.design!.blocks.find(b=>b.type==="table")!.columns[3].bold,true);
 assert.ok(warnings.length>0);
 template.design!.blocks[0].text="تعديل";
 assert.equal(JSON.stringify(src),original);
});
test("all sixteen placement combinations survive saving and do not change data",()=>{
 const doc=sample(3),original=JSON.stringify(doc);
 for(const [i,paymentPlacement] of paymentPlacements.entries())for(const [j,totalsPlacement] of totalsPlacements.entries()){
   const d={...preset("openAccount"),paymentPlacement,totalsPlacement};
   d.settlementDesign=defaultReceiptDesign(d);
   const saved=parseDesign(JSON.stringify(d));
   assert.equal(saved.paymentPlacement,paymentPlacement);
   assert.equal(saved.totalsPlacement,totalsPlacement);
   const boxes=layout(saved,doc,settings,ctx).pages.flatMap(p=>p.boxes);
   const has=(type:string)=>boxes.some(b=>b.b.type===type);
   assert.equal(has("totals"),j===1||j===2);
   assert.equal(has("payments"),i===2);
   const pos=boxes.findIndex(b=>b.receipt?.field==="المسدّد");
   const second=boxes.findIndex(b=>b.b.type==="table"&&b.row===1);
   assert.ok(second>=0);
   if(i===0)assert.ok(pos>=0&&pos<second);
   else if(i===1)assert.ok(pos>second);
   else assert.equal(pos,-1);
   assert.equal(boxes.some(b=>b.receipt?.field==="المتبقي بعد التسديد"),j===0||j===2);
   assert.equal(JSON.stringify(doc),original);
 }
});

test("standalone totals retain editable payment fields on blank sales and account designs",()=>{
 for(const kind of ["sales","openAccount"] as const){
  const d=preset(kind,"فارغ");
  d.blocks.push({...block("totals"),receiptTotals:true});
  d.settlementFields="المتبقي قبل التسديد|المسدّد|المتبقي بعد التسديد";
  d.settlementDesign=defaultReceiptDesign(d);
  for(const key of ["رقم التسديد","تاريخ التسديد"] as const)
   d.settlementDesign=toggleReceiptField(d.settlementDesign,key,true,d);
  const restored=parseDesign(JSON.stringify(d));
  const boxes=layout(restored,sample(),settings,ctx).pages.flatMap(p=>p.boxes);
  const values=boxes.filter(b=>b.receipt?.part==="value").map(b=>b.lines.join(" ")).join("|");
  assert.match(values,/تسديد 1/);
  assert.match(values,/2026-12-19/);
  assert.match(values,/60,000/);
  restored.paymentPlacement="إخفاء التسديدات";
  const hidden=layout(restored,sample(),settings,ctx).pages.flatMap(p=>p.boxes);
  assert.ok(!hidden.some(b=>b.receipt?.field==="رقم التسديد"||b.receipt?.field==="تاريخ التسديد"));
 }
});
