import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InvoicePaymentFields } from "../src/components/InvoicePaymentFields";
const value={amount:"",date:"2026-12-23",time:"19:54",method:"نقداً",receivedBy:"موظف",notes:""};
const props={value,onChange:()=>{}};
test("cash amount is a static card, not an editable or readonly input",()=>{
 const html=renderToStaticMarkup(createElement(InvoicePaymentFields,{...props,fixedAmount:500000}));
 assert.ok(html.includes('data-static-payment-amount="true"'));
 assert.ok(html.includes('500,000'));
 assert.equal((html.match(/<input/g)||[]).length,5);
 assert.ok(!html.includes('type="number"'));
 assert.ok(!html.includes('contenteditable'));
 assert.ok(!html.includes('tabindex'));
});
test("credit and installment amount remain editable with same other fields",()=>{
 const standard=renderToStaticMarkup(createElement(InvoicePaymentFields,props));
 const full=renderToStaticMarkup(createElement(InvoicePaymentFields,{...props,fixedAmount:500000}));
 assert.ok(standard.includes('type="number"'));
 assert.ok(!standard.includes('data-static-payment-amount'));
 assert.equal((standard.match(/<input/g)||[]).length,6);
 assert.equal(standard.slice(standard.indexOf('تاريخ التسديد')),full.slice(full.indexOf('تاريخ التسديد')));
 const supplier=renderToStaticMarkup(createElement(InvoicePaymentFields,{...props,showReceiver:false}));
 assert.ok(!supplier.includes("مستلم المبلغ")&&!supplier.includes("وقت التسديد"));
});
