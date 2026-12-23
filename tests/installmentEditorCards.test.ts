import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InstallmentPlanEditor } from "../src/components/InstallmentPlanEditor";
import type { AccountingInvoiceInstallmentAgreement, AccountingInvoicePaymentEntry } from "../src/types";

const agreement: AccountingInvoiceInstallmentAgreement = {
  id:"a", createdAt:"2026-12-01", invoiceTotal:400000, discountAmount:0,
  netTotal:400000, downPayment:0, financedAmount:400000, installmentCount:4,
  firstDueDate:"2027-01-01", frequency:"monthly",
  installments:[1,2,3,4].map(i=>({id:"i"+i,amount:100000,dueDate:`2027-0${i}-01`}))
};
const payments: AccountingInvoicePaymentEntry[] = [
  {id:"first",installmentId:"i1",amount:100000,date:"2026-12-02"},
  {id:"second",installmentId:"i2",amount:60000,date:"2026-12-03"}
];
const render=(receipts:AccountingInvoicePaymentEntry[])=>renderToStaticMarkup(createElement(InstallmentPlanEditor,{
  agreement,payments:receipts,invoiceTotal:400000,discountAmount:0,onApply:()=>{},onClose:()=>{}
}));
function sections(markup:string){
  const editable=markup.split('aria-labelledby="editable-installments-title"')[1].split("</section>")[0];
  const protectedCard=markup.split('aria-labelledby="protected-installments-title"')[1]?.split("</section>")[0];
  return {editable,protectedCard};
}

test("mixed agreement separates only unpaid rows and count from read-only paid rows",()=>{
  const {editable,protectedCard}=sections(render(payments));
  assert.ok(protectedCard);
  assert.match(editable,/عدد الأقساط غير المسددة<input[^>]+value="2"/);
  assert.match(editable,/aria-label="القسط 3"/);
  assert.match(editable,/aria-label="القسط 4"/);
  assert.doesNotMatch(editable,/aria-label="القسط [12]"/);
  assert.match(protectedCard,/aria-label="القسط 1"/);
  assert.match(protectedCard,/aria-label="القسط 2"/);
  assert.doesNotMatch(protectedCard,/<input|<select|aria-label="القسط [34]"/);
  assert.match(protectedCard,/aria-expanded="true"/);
  assert.match(protectedCard,/200,000 د.ع/);
  assert.match(protectedCard,/160,000 د.ع/);
  assert.match(protectedCard,/40,000 د.ع/);
  assert.match(protectedCard,/مسدد جزئياً/);
  assert.match(protectedCard,/مسدد بالكامل/);
});

test("after removing all receipts for a row it appears in the editable card",()=>{
  const {editable,protectedCard}=sections(render(payments.slice(0,1)));
  assert.match(editable,/عدد الأقساط غير المسددة<input[^>]+value="3"/);
  assert.match(editable,/aria-label="القسط 2"/);
  assert.doesNotMatch(protectedCard!,/aria-label="القسط 2"/);
});

test("no paid installments shows no protected card and all four editable rows",()=>{
  const {editable,protectedCard}=sections(render([]));
  assert.equal(protectedCard,undefined);
  assert.match(editable,/عدد الأقساط غير المسددة<input[^>]+value="4"/);
  assert.match(editable,/aria-label="القسط 1"/);
});

test("all fully paid rows remain protected with zero editable count",()=>{
  const {editable,protectedCard}=sections(render(agreement.installments.map(row=>({id:"p"+row.id,installmentId:row.id,date:row.dueDate,amount:row.amount}))));
  assert.match(editable,/عدد الأقساط غير المسددة<input[^>]+disabled=""[^>]+value="0"/);
  assert.doesNotMatch(editable,/aria-label="القسط \d+"/);
  assert.match(editable,/لا توجد أقساط غير مسددة قابلة للتعديل/);
  assert.match(protectedCard!,/400,000 د.ع/);
});
