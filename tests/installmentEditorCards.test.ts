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

test("invoice amount is read-only and paid card precedes editable distribution",()=>{
  const markup=render(payments);
  assert.match(markup,/إجمالي مبلغ الفاتورة<input[^>]+readOnly=""[^>]+value="400,000 د.ع"/);
  assert.ok(markup.indexOf('aria-labelledby="installment-details-title"')<markup.indexOf('aria-labelledby="protected-installments-title"'));
  assert.ok(markup.indexOf('aria-labelledby="protected-installments-title"')<markup.indexOf('aria-labelledby="editable-installments-title"'));
  assert.match(markup,/الأقساط المسددة \(2\)/);
  assert.match(markup,/المتبقي من دين الفاتورة<\/dt><dd[^>]*><bdi>240,000 د.ع/);
  const {editable}=sections(markup);
  assert.match(editable,/المطلوب توزيعه<\/dt><dd[^>]*><bdi>200,000 د.ع/);
  assert.match(editable,/المبلغ الموزع<\/dt><dd[^>]*><bdi>200,000 د.ع/);
  assert.match(editable,/المتبقي للتوزيع<\/dt><dd[^>]*><bdi>0 د.ع/);
  assert.match(editable,/role="progressbar"[^>]+aria-valuenow="100"/);
});

test("distribution bar reflects deficit, excess and separate remaining invoice debt",()=>{
  function renderWith(amount:number){
    const changed={...agreement,installments:agreement.installments.map((row,i)=>i===3?{...row,amount}:row)};
    return renderToStaticMarkup(createElement(InstallmentPlanEditor,{agreement:changed,payments,invoiceTotal:400000,discountAmount:0,onApply:()=>{},onClose:()=>{}}));
  }
  const deficit=renderWith(70000);
  assert.match(deficit,/المتبقي للتوزيع<\/dt><dd[^>]*><bdi>30,000 د.ع/);
  assert.match(deficit,/role="progressbar"[^>]+aria-valuenow="85"/);
  assert.match(deficit,/المتبقي من دين الفاتورة<\/dt><dd[^>]*><bdi>240,000 د.ع/);
  const excess=renderWith(120000);
  assert.match(excess,/الزيادة في التوزيع<\/dt><dd[^>]*><bdi>20,000 د.ع/);
  assert.match(excess,/role="progressbar"[^>]+aria-valuenow="100"/);
  assert.match(excess,/المبلغ الموزع أكبر من المطلوب/);
});

test("invoice gross total stays distinct from financed amount after discount and down payment",()=>{
  const discounted={...agreement,invoiceTotal:500000,discountAmount:50000,netTotal:450000,downPayment:50000};
  const markup=renderToStaticMarkup(createElement(InstallmentPlanEditor,{agreement:discounted,payments,invoiceTotal:500000,discountAmount:50000,onApply:()=>{},onClose:()=>{}}));
  assert.match(markup,/إجمالي مبلغ الفاتورة<input[^>]+readOnly=""[^>]+value="500,000 د.ع"/);
  assert.match(markup,/مبلغ التقسيط<\/dt><dd[^>]*><bdi>400,000 د.ع/);
  assert.match(markup,/المتبقي من دين الفاتورة<\/dt><dd[^>]*><bdi>240,000 د.ع/);
});

test("distribution strip and shared controls form one blue group, before individual rows",()=>{
  const {editable}=sections(render(payments));
  const group=editable.indexOf('aria-label="ضبط الأقساط غير المسددة"');
  const strip=editable.indexOf('aria-label="متابعة توزيع الأقساط"');
  const amount=editable.indexOf('aria-label="مبلغ القسط في الاتفاقية"');
  const count=editable.indexOf("عدد الأقساط غير المسددة<input");
  const rate=editable.indexOf("معدل السداد<select");
  const start=editable.indexOf("بدء الأقساط القابلة للتعديل");
  const individual=editable.indexOf('aria-label="القسط 3"');
  assert.ok(group>=0&&group<strip&&strip<amount&&amount<count&&count<rate&&rate<start&&start<individual);
  assert.match(editable.slice(group,individual),/rounded-t-2xl[^"]*bg-\[#e8f2ff\]/);
  assert.match(editable.slice(group,individual),/rounded-b-2xl[^"]*bg-\[#e8f2ff\]/);
});
