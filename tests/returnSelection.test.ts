import test from "node:test";
import assert from "node:assert/strict";
import type {Invoice,InvoiceItem} from "../src/types";
import {addReturnSelections,dispositionLimit,returnDispositionOptions,returnSourceLines} from "../src/lib/returnSelection";
import {applySalesReturn,previewSalesReturn,returnVersion} from "../src/lib/salesReturns";
const item=(id:string,quantity:number,unitPrice:number):InvoiceItem=>({id,details:"صنف متكرر",productId:"p",quantity,unitPrice,total:quantity*unitPrice,unitCost:5});
const invoice=(items:InvoiceItem[]):Invoice=>({id:"inv",invoiceNumber:"123",customerId:"c",customerName:"أحمد",customerPhone:"",date:"2026-12-26",createdAt:"2026-12-26",items,grandTotal:items.reduce((n,l)=>n+l.total,0),paidAmount:0,remainingAmount:items.reduce((n,l)=>n+l.total,0)});
test("select same named lines independently, preserve edited quantity and order, ignore duplicates and invalid ids",()=>{
 const inv=invoice([item("a",3,100),item("b",2,200)]);
 const first=addReturnSelections(inv,{},["b","missing","a","b"]);
 assert.deepEqual(Object.keys(first),["b","a"]);
 assert.equal(first.a.quantity,"1");assert.equal(first.b.disposition,"restock");
 first.a.quantity="2";
 assert.deepEqual(addReturnSelections(inv,first,["a","b"]),first);
 const result=previewSalesReturn(inv,[{lineId:"a",quantity:2,disposition:"restock"},{lineId:"b",quantity:1,disposition:"restock"}]);
 assert.equal(result.amount,400);
});
test("fractional stock return defaults to the eligible amount, no silent rounding up",()=>{
 const inv=invoice([item("a",0.25,100)]);
 assert.equal(addReturnSelections(inv,{},["a"]).a.quantity,"0.25");
});
test("fully returned line remains visible and locked in original paper selection",()=>{
 const inv=invoice([item("a",1,300),item("b",2,150)]);
 const product={id:"p",name:"صنف",quantity:1,salePrice:300,purchasePrice:5,createdAt:"2026-12-26"};
 const result=applySalesReturn(inv,[product as any],{id:"RET-1",at:"2026-12-26T10:00:00Z",reason:"اختبار",expected:returnVersion(inv),lines:[{lineId:"a",quantity:1,disposition:"restock"}],refundAmount:0,method:""});
 const lines=returnSourceLines(result.invoice);
 assert.equal(lines[0].sold,1);assert.equal(lines[0].available,0);assert.equal(lines[0].returned,1);
 assert.equal(lines[1].available,2);
 assert.deepEqual(Object.keys(addReturnSelections(result.invoice,{},["a","b"])),["b"]);
});
test("notebook stock is never invented and the correct disposition is proposed for legacy rows",()=>{
 const inv={...invoice([item("old",3,100),{...item("mixed",3,200),stockPostedQuantity:0.5,stockPostedProductId:"p"}]),embeddedSheetId:"sheet",invoiceExtras:{}};
 const lines=returnSourceLines(inv),old=lines[0],mixed=lines[1];
 assert.equal(old.stock,0);assert.deepEqual(returnDispositionOptions(inv,old),["legacy-untracked","credit-only"]);
 assert.equal(dispositionLimit(mixed,"restock"),0.5);assert.equal(dispositionLimit(mixed,"legacy-untracked"),2.5);
 assert.deepEqual(addReturnSelections(inv,{},["old","mixed"]),{old:{quantity:"1",disposition:"legacy-untracked"},mixed:{quantity:"0.5",disposition:"restock"}});
});
test("payment, separator, discount, and return adjustment never appear as selectable goods",()=>{
 const inv={...invoice([item("a",2,100),{...item("paid",1,50),isPaymentRow:true},{...item("subtotal",1,300),isSeparator:true},{...item("discount",1,-10),isDiscountRow:true},{...item("return",1,10),isSalesReturnAdjustment:true}]),embeddedSheetId:"s",invoiceExtras:{}};
 assert.deepEqual(returnSourceLines(inv).map(x=>x.id),["a"]);
 assert.deepEqual(Object.keys(addReturnSelections(inv,{},["paid","subtotal","discount","return","a"])),["a"]);
});

import {captureReturnPrint,captureKind,savePrintDesign} from "../src/studio/invoiceDesign";
import {salesReturnDocument} from "../src/lib/templatePrintData";
import {defaultPrintTemplate} from "../src/lib/documentTemplates";
import {preset,values} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import type {SystemSettings} from "../src/types";
test("return templates are independent; print contains distinct return and source invoice IDs",()=>{
 const original={...defaultPrintTemplate,id:"sale",documentKind:"sales" as const,isDefault:true,design:preset("sales")};
 const dedicated={...defaultPrintTemplate,id:"ret",documentKind:"salesReturns" as const,isDefault:true,design:preset("salesReturns")};
 const print=savePrintDesign([original],dedicated);
 assert.ok(print.find(t=>t.id==="sale")?.isDefault);
 assert.ok(print.find(t=>t.id==="ret")?.isDefault);
 const s={companyName:"متجر اختبار",currency:"د.ع",documentTemplates:{print}} as SystemSettings;
 assert.equal(captureKind(s,"sales")?.templateId,"sale");
 assert.equal(captureReturnPrint(s).templateId,"ret");
 const fallback={...s,documentTemplates:{print:[original]}} as SystemSettings;
 assert.equal(captureReturnPrint(fallback).templateId,"builtin-sales-return");
 const i=invoice([item("a",1,300)]);
 const r=applySalesReturn(i,[{id:"p",name:"صنف",quantity:1,salePrice:300,purchasePrice:5,createdAt:"2026-12-26"} as any],{id:"RET-123",at:"2026-12-26T10:00:00Z",reason:"اختبار",expected:returnVersion(i),lines:[{lineId:"a",quantity:1,disposition:"restock"}],refundAmount:0,method:""}).record;
 const doc=salesReturnDocument(r);
 assert.equal(doc.reference,"RET-123");assert.equal(values(doc,s)["رقم الفاتورة الأصلية"],"123");
 const boxes=layout(captureReturnPrint(fallback).design,doc,fallback,{font:"",measureText:(v:string)=>({width:v.length*1.5} as TextMetrics)}).pages.flatMap(p=>p.boxes);
 assert.ok(boxes.some(b=>b.lines.some(l=>l.includes("فاتورة مرتجعة"))));
 assert.ok(boxes.some(b=>b.lines.some(l=>l.includes("RET-123"))));
 assert.ok(boxes.some(b=>b.lines.some(l=>l.includes("الفاتورة الأصلية: 123"))));
});
