import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { freeSettlementRows, FreeSettlementCards, FreeSettlementPaymentCard, normalizeFreeReceiptColumns } from "../src/components/FreeSettlementCards";
import { settlementSummary } from "../src/components/InvoiceSettlements";
import { receiptRows } from "../src/lib/receiptHistory";
const first={id:"invoice-payment-one",date:"2026-12-21",time:"10:00",amount:100000,method:"نقداً",receivedBy:"موظف",notes:"دفعة أولى"};
const second={id:"invoice-payment-two",date:"2026-12-22",time:"11:00",amount:50000,method:"تحويل",receivedBy:"موظف"};
const voided={id:"invoice-payment-void",date:"2026-12-21",time:"12:00",amount:30000,cancelledAt:"2026-12-23"};
test("free payments use chronological receipt balances, preserving numbering after cancellation",()=>{
 const p=[second,first];
 const rows=freeSettlementRows(p,[voided],500000,20000);
 assert.deepEqual(rows.map(r=>[r.p.id,r.number,r.before,r.after]),[[first.id,1,480000,380000],[second.id,3,380000,330000]]);
 assert.deepEqual(rows,receiptRows([...p,voided],480000).filter(r=>!r.p.cancelledAt));
});
test("general summary and compact payment table use source receipts; cards are not shown initially",()=>{
 const payments=[second,first],summary=settlementSummary(500000,0,payments);
 const html=renderToStaticMarkup(createElement(FreeSettlementCards,{summary,gross:500000,discount:0,priorCredit:0,payments,cancelled:[],disabled:false,onAdd:()=>{},onAction:()=>{}}));
 for(const value of ["الملخص العام","500,000","150,000","350,000","تسديد 1","تسديد 2","400,000","100,000","50,000","المتبقي قبل التسديد","المتبقي بعد التسديد","نقداً","تحويل","إجراءات تسديد 1","جدول التسديدات","تخصيص أعمدة التسديد","تاريخ التسديد","2026-12-21","2026-12-22","المستلم"])assert.ok(html.includes(value),value);
 assert.ok(!html.includes("وقت التسديد")&&!html.includes(first.time)&&!html.includes(second.time));
 assert.ok(!html.includes("رقم الوصل")&&!html.includes(first.id)&&!html.includes(second.id));
 assert.ok(!html.includes("موعد السداد")&&!html.includes("تاريخ الاستحقاق"));
 assert.ok(!html.includes("ملاحظات تسديد 1")&&!html.includes("إرفاق ملف لتسديد 2"));
 assert.equal((html.match(/data-payment-money-strip/g)||[]).length,1);
 assert.ok(html.includes("<table"));
});

test("details card retains notes, attachments and the very same before and after values",()=>{
 const row=freeSettlementRows([second,first],[],500000)[0];
 const html=renderToStaticMarkup(createElement(FreeSettlementPaymentCard,{row,disabled:false,onNote:()=>{},onFiles:async()=>{}}));
 for(const value of ["تسديد 1","500,000","100,000","400,000","ملاحظات تسديد 1","دفعة أولى","إرفاق ملف لتسديد 1","مرفقات التسديد","نقداً","موظف","رقم الوصل","وقت السداد","10:00"])assert.ok(html.includes(value),value);
 assert.ok(!html.includes("إجراءات تسديد 1"));
});
test("column preferences validate unknown/duplicate fields and preserve logical table order",()=>{
 assert.deepEqual(normalizeFreeReceiptColumns(["paid","invalid","before","paid"]),["before","paid"]);
 assert.deepEqual(normalizeFreeReceiptColumns([]),normalizeFreeReceiptColumns(null));
 assert.ok(normalizeFreeReceiptColumns(undefined).includes("method"));
 assert.ok(!normalizeFreeReceiptColumns(undefined).includes("notes"));
 assert.deepEqual(normalizeFreeReceiptColumns(["receipt","time","paid","method","date"]),["paid","method","date"]);
 assert.deepEqual(normalizeFreeReceiptColumns(["receipt","time"]),normalizeFreeReceiptColumns(null));
 assert.deepEqual(normalizeFreeReceiptColumns(["receipt"]),normalizeFreeReceiptColumns(null));
 assert.ok(!normalizeFreeReceiptColumns(null).some(key=>String(key)==="receipt"));
});
