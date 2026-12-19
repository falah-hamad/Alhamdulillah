import test from "node:test";
import assert from "node:assert/strict";
import { fillMessage, fromInvoice, prepareTemplateLines, safeDocumentUrl } from "../src/lib/documentTemplates";
import { templateDocuments } from "../src/lib/templatePrintData";
import type { Invoice, Product } from "../src/types";

const real = {
  id:"inv-1",invoiceNumber:"0001",customerId:"c1",customerName:"عميل",date:"2026-12-01",createdAt:"2026-12-01",
  items:[{id:"s",productId:"p1", details:"سلعة",quantity:2,unitPrice:25000,total:50000},
    {id:"d",details:"خصم",quantity:0,unitPrice:-2000,total:-2000,isDiscountRow:true},
    {id:"r",details:"تسديد",quantity:0,unitPrice:10000,total:10000,isPaymentRow:true}],
  grandTotal:48000,paidAmount:10000,remainingAmount:38000,
} as Invoice;
const stock=[{id:"p1",name:"سلعة",quantity:3,purchasePrice:12000}] as Product[];
test("ready invoice uses editable products and discount, no copied customer, receipts or stock writes",()=>{
  const t=fromInvoice(real,"تجربة","t");
  assert.deepEqual(t.lines,[{productId:"p1",quantity:2,price:25000}]);
  assert.equal(t.discount,2000);
  assert.equal("customerId" in t,false);
  assert.equal("paidAmount" in t,false);
  const draft=prepareTemplateLines(t,stock,()=>"new");
  assert.equal(draft[0].id,"new");assert.equal(draft[0].total,50000);assert.equal(stock[0].quantity,3);
  assert.throws(()=>prepareTemplateLines({...t,lines:[...t.lines,...t.lines]},stock,()=>""),/المخزون/);
  assert.throws(()=>prepareTemplateLines(t,[],()=>""),/غير متاح/);
});
test("print projection preserves the same invoice totals, keeps discounts but doesn't print payments as goods",()=>{
  const list=templateDocuments("sales",{invoices:[real],receipts:[],customers:[],suppliers:[],products:stock,records:[],entries:[],accounts:[],appointments:[]});
  assert.equal(list[0].id,real.id);
  assert.equal(list[0].rows.length,2);
  assert.deepEqual(list[0].totals?.map(t=>t[1]),[48000,10000,38000]);
  assert.equal(real.items.length,3);
});
test("draft rendering requires known values and storage-link policy rejects other origins",()=>{
  assert.equal(fillMessage("أهلاً {{العميل}}، فاتورة {{رقم_الفاتورة}}",{العميل:"فلاح",رقم_الفاتورة:"5"}),"أهلاً فلاح، فاتورة 5");
  assert.throws(()=>fillMessage("{{الاستحقاق}}",{}),/غير متاحة/);
  assert.ok(!safeDocumentUrl("javascript:alert(1)"));
  assert.ok(!safeDocumentUrl("https://firebasestorage.googleapis.com.example.org/x"));
});
