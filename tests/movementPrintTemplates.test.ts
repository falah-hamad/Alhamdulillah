import test from "node:test";
import assert from "node:assert/strict";
import {movementPresets,movementPresetKey,movementPresetDesign,movementSample,readyMovementTemplate} from "../src/studio/movementPresets";
import {captureMovementPrint,movementPrintChoices,captureReturnPrint,captureKind,savePrintDesign} from "../src/studio/invoiceDesign";
import {readyReturnTemplate} from "../src/studio/returnPresets";
import {defaultPrintTemplate} from "../src/lib/documentTemplates";
import {layout} from "../src/studio/layout";
import {dimensions,parseDesign,preset} from "../src/studio/model";
import {movementPrintDocument} from "../src/lib/templatePrintData";
import type {InvoiceHistoryEntry} from "../src/lib/invoiceViews";
import type {SystemSettings} from "../src/types";
const settings={companyName:"ماستر المحاسبي",currency:"د.ع"} as SystemSettings;
const ref={id:"i1",invoiceNumber:"00009",customerName:"أحمد"};
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.4} as TextMetrics)};
test("all ten movement layouts use movement metadata for individual and grouped print",()=>{
 for(const p of movementPresets){
   const d=movementPresetDesign(p.id);
   assert.deepEqual(parseDesign(JSON.stringify(d)),d);
   assert.equal(d.blocks.some(b=>b.text.includes("رقم المرتجع")||b.text.includes("سبب المرتجع")),false,p.name);
   for(const count of [1,4]){
     const {pages}=layout(d,movementSample(count),settings,ctx);
     assert.equal(pages[0].width,dimensions(d)[0],p.name);
     const boxes=pages.flatMap(p=>p.boxes),text=boxes.flatMap(b=>b.lines).join(" ");
     assert.match(text,/صبانة/,p.name);assert.match(text,/00009/,p.name);
     assert.ok(text.includes(count===1?"ترجيع بضاعة":"كشف حركات الفاتورة"),p.name);
     assert.ok(text.includes("-15,000"),p.name);
     assert.ok(pages.every(p=>p.boxes.every(b=>b.x>=-.01&&b.y>=-.01&&b.x+b.w<=p.width+.01&&b.y+b.h<=p.height+.01)),p.name);
   }
 }
});
test("default movement and temporary choices are independent from sales and returns",()=>{
 const sale={...defaultPrintTemplate,id:"sale",documentKind:"sales" as const,isDefault:true,design:preset("sales")};
 const ret={...readyReturnTemplate("modern"),id:"ret",isDefault:true};
 const mov={...readyMovementTemplate("wide"),id:"mov",isDefault:true};
 mov.design!.blocks.find(b=>b.text.includes("{{العنوان}}"))!.text="مستند خاص {{العنوان}}";
 const print=savePrintDesign([sale,ret],mov),s={...settings,documentTemplates:{print}};
 assert.equal(captureMovementPrint(s).templateId,"mov");
 assert.equal(captureMovementPrint(s,movementPresetKey("thermal58")).design.width,58);
 assert.equal(captureMovementPrint(s).templateId,"mov");
 assert.equal(captureReturnPrint(s).templateId,"ret");
 assert.equal(captureKind(s,"sales")?.templateId,"sale");
 assert.equal(movementPrintChoices(s).length,11);
 const next=savePrintDesign(print,{...readyMovementTemplate("classic"),id:"mov2",isDefault:true});
 assert.ok(next.find(t=>t.id==="ret")?.isDefault);
 assert.ok(next.find(t=>t.id==="sale")?.isDefault);
 assert.equal(next.find(t=>t.id==="mov")?.isDefault,false);
});
test("mixed movement report uses same columns and accurate signed totals for legacy, price and quantity",()=>{
 const base={at:"2026-12-29",name:"صبانة حجم 20",reason:"اختبار"};
 const step={id:"new",kind:"increase",lineId:"l",name:base.name,quantityBefore:5,quantityAfter:8,unitPriceBefore:3000,unitPriceAfter:3000,discount:0,delta:9000,before:100000,after:109000,paid:0,stockIn:0,stockOut:3};
 const price={...step,id:"price",kind:"price",quantityBefore:8,quantityAfter:8,unitPriceAfter:2800,discount:200,delta:-1600};
 const batch={id:"b",origin:"customer",at:base.at,reason:"اختبار",steps:[step,price]};
 const items:InvoiceHistoryEntry[]=[
  {...base,id:"old",kind:"return",delta:-15000,lines:[{name:base.name,quantity:5,unitPrice:3000,delta:-15000}]},
  {...base,id:"new",kind:"increase",delta:9000,detail:{batch,step} as any},
  {...base,id:"price",kind:"price",delta:-1600,detail:{batch,step:price} as any},
 ];
 const doc=movementPrintDocument(ref,items,false,{sales:92400,paid:0,remaining:92400});
 assert.deepEqual(doc.rows.map(r=>r[7]),[-15000,9000,-1600]);
 assert.deepEqual(doc.rows.map(r=>r[8]),[-5,3,0]);
 assert.equal(doc.rows[0][3],"غير متوفر");
 assert.equal(doc.totals?.[0][1],-7600);
 assert.ok(doc.tableGroups!.every(g=>JSON.stringify(g.headers)===JSON.stringify(doc.headers)));
 assert.deepEqual(doc.tableGroups!.map(g=>g.summaryValue),[-15000,9000,-1600]);
 assert.equal(movementPrintDocument(ref,[items[2]],true).title,"تعديل السعر والخصم");
 assert.equal(doc.fields["دخول المخزون"],"غير متوفر");
});

test("grouped movement print keeps custom labels, hidden columns, widths and order",()=>{
 const d=movementPresetDesign("modern"),table=d.blocks.find(b=>b.type==="table")!;
 table.columns[2]={...table.columns[2],label:"اسم البضاعة",order:0,width:4};
 table.columns[3]={...table.columns[3],hidden:true};
 table.columns[8]={...table.columns[8],label:"الكمية المتغيرة",order:1};
 const boxes=layout(d,movementSample(4),settings,ctx).pages.flatMap(p=>p.boxes);
 const heads=boxes.filter(b=>b.b.type==="table"&&b.head);
 assert.ok(heads.some(b=>b.lines.join(" ").includes("اسم البضاعة")));
 assert.ok(heads.some(b=>b.lines.join(" ").includes("الكمية المتغيرة")));
 assert.ok(!heads.some(b=>b.index===3||b.index===0||b.index===1));
 assert.ok(heads.filter(b=>b.index===2).length===4);
});
