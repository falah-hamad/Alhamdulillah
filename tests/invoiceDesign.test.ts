import test from "node:test";
import assert from "node:assert/strict";
import { assertInvoicePrintFits, captureInvoicePrint, invoicePrintSettings, resolvedInvoicePrint } from "../src/studio/invoiceDesign";
import { block, column, preset, sale } from "../src/studio/model";
import { layout } from "../src/studio/layout";
import { defaultPrintTemplate } from "../src/lib/documentTemplates";
import type { SystemSettings, Invoice } from "../src/types";

function fixture() {
  const design = preset("sales");
  design.background = "#ede3b0";
  design.font = "Cairo";
  const logo = {...block("logo", "", "free"), x: 12, y: 18, w: 40, h: 15};
  const table = design.blocks.find(b => b.type === "table")!;
  table.columns[1] = {...column(), order: 3, color: "#264d80"};
  table.styles["cell:0:0"] = { bg: "#264d80", color: "#ffffff", size: 14, bold: true, align: "center" };
  design.blocks.push(logo);
  const template = {...defaultPrintTemplate, id: "sales-v1", name: "القالب الأول", documentKind: "sales" as const, isDefault: true, design};
  const settings = {companyName: "الشركة الأصلية", currency: "د.ع", logoUrl: "data:image/png;base64,AA==", documentTemplates: {print: [template]}} as SystemSettings;
  const invoice: Invoice = {id:"i", invoiceNumber:"INV-72", date:"2026-12-19", createdAt:"2026-12-19", customerId:"c",customerName:"علي",customerPhone:"",grandTotal:70000,paidAmount:20000,remainingAmount:50000,items:[
    { id: "p", details: "مصباح", quantity: 3, unitPrice: 25000, total: 75000 },
    { id: "d", details: "خصم", quantity: 0, unitPrice: -5000, total: -5000, isDiscountRow: true },
    { id: "a", details: "دفعة", quantity: 1, unitPrice: 20000, total: 20000, isPaymentRow: true },
  ]};
  return {logo, design, table, template, settings, invoice};
}

test("new invoice captures design and branding with every nested style; stored snapshot never follows later defaults", () => {
  const {logo, table, design, settings, invoice} = fixture();
  const snapshot = captureInvoicePrint(settings)!;
  assert.deepEqual(snapshot.design, {...design,invoiceSchema:"invoice"});
  const issued = JSON.parse(JSON.stringify({...invoice, printSnapshot:snapshot})) as Invoice;
  logo.x = 42; table.styles["cell:0:0"].size = 8; design.background = "#000000";
  const laterSettings = {...settings, companyName:"شركة جديدة", logoUrl:"", currency:"USD", documentTemplates:{print:[]}};
  const result = resolvedInvoicePrint(issued,laterSettings)!;
  assert.equal(result.design.blocks.at(-1)?.x,12);
  assert.equal(result.design.blocks.find(b => b.type === "table")?.styles["cell:0:0"].size,14);
  assert.equal(result.design.background,"#ede3b0");
  const branding = invoicePrintSettings(result,laterSettings);
  assert.equal(branding.companyName,"الشركة الأصلية");
  assert.equal(branding.logoUrl,"data:image/png;base64,AA==");
  assert.equal(branding.currency,"د.ع");
});

test("legacy invoices use the active design and ignore archived or unrelated defaults", () => {
  const {settings, template, invoice} = fixture();
  const alternatives = {...settings, documentTemplates:{print:[{...template, id:"archived", archived:true}, {...template,id:"quote",documentKind:"quotes" as const}]}};
  assert.equal(captureInvoicePrint(alternatives),null);
  assert.equal(resolvedInvoicePrint(invoice,alternatives),null);
  assert.equal(resolvedInvoicePrint(invoice,settings)?.templateId,template.id);
  assert.equal(resolvedInvoicePrint({...invoice,printSnapshot:null},settings)?.templateId,template.id);
  assert.equal(resolvedInvoicePrint(invoice,settings,template.id)?.templateId,template.id);
  assert.equal(resolvedInvoicePrint({...invoice,printSnapshot:captureInvoicePrint(settings)},settings,"builtin"),null);
});

test("the captured template positions and real invoice data reach the shared page layout", () => {
  const {settings, invoice} = fixture();
  const snap = captureInvoicePrint(settings)!;
  const doc = sale(invoice);
  assert.equal(doc.party,"علي");
  assert.equal(doc.reference,"INV-72");
  assert.deepEqual(doc.totals?.map(r => r[1]),[70000,20000,50000]);
  const ctx = { font:"", measureText:(v:string)=>({width:v.length*1.5} as TextMetrics) };
  const boxes = layout(snap.design,doc,invoicePrintSettings(snap,settings),ctx).pages.flatMap(p=>p.boxes);
  assert.ok(boxes.some(b=>b.lines.some(l=>l.includes("مصباح"))));
  assert.ok(boxes.some(b=>b.lines.some(l=>l.includes("INV-72"))));
  assert.ok(boxes.some(b=>b.b.type==="table" && b.index===0 && !b.head && b.b.bg==="#264d80"));
  assert.doesNotThrow(()=>assertInvoicePrintFits({...invoice, printSnapshot:snap}));
  assert.throws(()=>assertInvoicePrintFits({...invoice, printSnapshot:snap, notes:"ز".repeat(500000)}), /سعة الحفظ/);
});

import {captureKind} from "../src/studio/invoiceDesign";
import {parseDesign} from "../src/studio/model";
import {source} from "../src/studio/layout";
import {templateDocuments} from "../src/lib/templatePrintData";
import {applyPurchaseAction} from "../src/lib/purchaseWorkflow";
import type {Supplier} from "../src/types";

test("legacy type-specific defaults take priority until a shared default is set",()=>{
 const {settings,template}=fixture();
 assert.equal(captureKind(settings,"pos")?.templateId,template.id);
 for(const kind of ["orders","quotes","statement","sheets","purchases","purchaseOrders","purchaseReturns","salesReturns","pos"] as const){
   if(["orders","quotes","purchaseOrders"].includes(kind))assert.equal(captureKind(settings,kind),null);
   settings.documentTemplates!.print!.push({...template,id:kind,documentKind:kind});
   assert.equal(captureKind(settings,kind)?.templateId,kind);
 }
 assert.equal(captureKind(settings,"sales")?.templateId,template.id);
});
test("editable ledger presets round trip and use live item data",()=>{
 const {invoice}=fixture();
 for(const name of ["كشف الحساب","القائمة الحسابية"]){
   const design=parseDesign(JSON.stringify(preset("sales",name)));
   const table=design.blocks.find(b=>b.type==="table")!;
   const data=source(table,sale(invoice));
   assert.equal(data.rows[0][4],1);
   assert.equal(data.rows[0][0],"مصباح");
   assert.equal(table.columns[4].order,0);
   assert.equal(table.columns[3].order,name==="كشف الحساب"?1:5);
 }
});
test("purchase invoice retains design after default changes and uses supplier number",()=>{
 const {settings,template}=fixture();
 settings.documentTemplates!.print=[{...template,documentKind:"purchases"}];
 const supplier:Supplier={id:"s",name:"تاجر",transactions:[],createdAt:"2026-12-01",purchaseOrders:[{
   id:"po",createdAt:"2026-12-01",note:"",events:[],lines:[{productId:"p",name:"صنف",unit:"قطعة",unitCost:500,received:3,ordered:3,returned:0}]}]};
 const {orders}=applyPurchaseAction(supplier,[],{type:"invoice",orderId:"po",at:"2026-12-02",reference:"P-42",eventId:"e",printSnapshot:captureKind(settings,"purchases")});
 template.design.background="#222222";
 assert.equal(orders[0].invoice?.printSnapshot?.design.background,"#ede3b0");
 const [doc]=templateDocuments("purchases",{suppliers:[{...supplier,purchaseOrders:orders}],customers:[],invoices:[],products:[],records:[],entries:[],accounts:[],appointments:[],receipts:[]});
 assert.equal(doc.reference,"P-42");
 assert.equal(doc.totals?.[0][1],1500);
});

import {savePrintDesign} from "../src/studio/invoiceDesign";
import {invoiceColumns} from "../src/studio/layout";

test("management follows the current statement design for old, null and new invoices without rewriting data",()=>{
 const {settings,invoice,template}=fixture();
 const issued={...invoice,printSnapshot:captureInvoicePrint(settings)};
 const before=JSON.stringify(issued);
 const first={...template,id:"a",name:"الحمدلله",documentKind:"statement" as const};
 settings.documentTemplates!.print=[first];
 for(const old of [invoice,issued,{...invoice,printSnapshot:null}]){
   assert.equal(resolvedInvoicePrint(old,settings)?.templateId,"a");
 }
 assert.equal(captureInvoicePrint(settings)?.templateId,"a");
 const next={...first,id:"b",design:preset("sheets","القائمة الحسابية"),documentKind:"sheets" as const};
 settings.documentTemplates!.print=savePrintDesign([first],next);
 for(const kind of ["sales","statement","sheets","pos","purchases","purchaseReturns","salesReturns"] as const){
   assert.equal(captureKind(settings,kind)?.templateId,"b");
 }
 assert.equal(resolvedInvoicePrint(issued,settings)?.templateId,"b");
 assert.equal(resolvedInvoicePrint(issued,settings,"saved")?.templateId,template.id);
 assert.equal(JSON.stringify(issued),before);
 const sheet=invoiceColumns("sheet",sale(invoice));
 assert.deepEqual(sheet.rows[0],["مصباح",3,"",25000,75000]);
 assert.deepEqual(invoiceColumns("invoice",sheet).rows,sale(invoice).rows);
});

import {sample} from "../src/studio/model";
test("manually positioned tables paginate before drawing, keeping all 48 lines inside the frame",()=>{
 const {settings}=fixture();
 const design=preset("sales");
 design.landscape=true;
 const t=design.blocks.find(b=>b.type==="table")!;
 t.placement="free";t.y=72;
 const ctx={font:"",measureText:(v:string)=>({width:v.length*1.5} as TextMetrics)};
 const result=layout(design,sample(48),settings,ctx);
 assert.ok(result.pages.length>1);
 const rows=new Set<number>();
 for(const page of result.pages)for(const b of page.boxes){
   assert.ok(b.y>=0&&b.y+b.h<=page.height+.01);
   if(b.b.type==="table"&&!b.head)rows.add(b.row!);
 }
 assert.equal(rows.size,48);
 assert.ok(!result.warnings.some(w=>w.includes("خارج الورقة")));
});
test("both historic designs retain editable headings, styles and data across save and reload",()=>{
 const {settings}=fixture();
 for(const name of ["كشف الحساب","القائمة الحسابية"]){
   const design=parseDesign(JSON.stringify(preset("sales",name)));
   assert.ok(design.blocks.some(b=>b.customCSS.startsWith("master-")));
   const ctx={font:"",measureText:(v:string)=>({width:v.length*1.5} as TextMetrics)};
   const result=layout(design,sample(16),settings,ctx);
   assert.equal(result.pages.flatMap(p=>p.boxes).filter(b=>b.b.type==="table"&&!b.head&&b.index===0).length,16);
 }
});
