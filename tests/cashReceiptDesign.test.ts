import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CashSettlementCard } from "../src/components/CashSettlementCard";
const receipt={id:"invoice-payment-real-receipt",directCash:true,amount:400000,date:"2026-12-23",time:"19:54",method:"نقداً",receivedBy:"موظف",notes:"اختبار"};
test("approved cash design displays every saved field without expanding",()=>{
 const html=renderToStaticMarkup(createElement(CashSettlementCard,{paid:500000,balance:0,receipts:[receipt],disabled:false,dirty:false,onAction:()=>{}}));
 for(const value of ["بطاقة التسديد الكامل","bg-[#e8f2ff]","مسددة بالكامل","500,000","400,000","رقم سند القبض","real-receipt","23/12/2026","07:54 PM","موظف","اختبار","غير محدد في السند","عرض سند القبض","طباعة السند"])assert.ok(html.includes(value),value);
 assert.ok(html.includes("إجمالي المسدّد يشمل التسديدات السابقة"));
});
test("does not invent a cash receipt or duplicate its identical amount",()=>{
 const base={paid:500000,balance:0,disabled:false,dirty:false,onAction:()=>{}};
 const html=renderToStaticMarkup(createElement(CashSettlementCard,{...base,receipts:[{...receipt,amount:500000}]}));
 assert.ok(!html.includes("مبلغ سند القبض الحالي"));
 const empty=renderToStaticMarkup(createElement(CashSettlementCard,{...base,receipts:[{...receipt,cancelledAt:"2026-12-23"}]}));
 assert.ok(empty.includes("لم يُسجّل سند نقدي مباشر مستقل"));
 assert.ok(!empty.includes("طباعة السند"));
});
