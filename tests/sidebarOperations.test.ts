import assert from "node:assert/strict";
import test from "node:test";
import type { Customer, Invoice, Product, Supplier } from "../src/types";
import { DEFAULT_ACCOUNTS, validateJournalEntry } from "../src/lib/generalLedger";
import { expenseJournalLines, inventoryReportRows, purchaseReportRows, reportEnabled, saleReportRows, stockCountPatch } from "../src/lib/sidebarOperations";

const at = "2026-12-04";
const item: Product = {id:"p",name:"صنف",category:"عام",quantity:8,purchasePrice:1000,salePrice:2000};
test("stock count saves the exact counted quantity and a reason, including zero, without touching product settings", () => {
  const data = { id:"move",at,expected:8,counted:0,reason:"عد الصنف" };
  const patch = stockCountPatch(item,data);
  assert.deepEqual(Object.keys(patch).sort(),["quantity","stockMovements"]);
  assert.equal(patch.quantity,0);
  assert.equal(patch.stockMovements[0].quantity,-8);
  assert.match(patch.stockMovements[0].note,/عد الصنف/);
  assert.equal(item.quantity,8);
  assert.throws(() => stockCountPatch({...item,quantity:7},data),/المخزون تغيّر/);
  assert.throws(() => stockCountPatch(item,{...data,counted:8}),/مطابقة/);
  assert.throws(() => stockCountPatch(item,{...data,counted:-1}),/أدخل كمية/);
  assert.throws(() => stockCountPatch(item,{...data,reason:"  "}),/سبب/);
});
test("operating reports derive amounts from posted sources, not duplicated summaries or drafts", () => {
  const c = {id:"c",name:"عميل"} as Customer;
  const inv = {id:"i",customerId:c.id,date:at,grandTotal:9999,paidAmount:2000,
    items:[{id:"sale",details:"صنف",quantity:1,unitPrice:5000,total:5000},{id:"paid",details:"تسديد",quantity:1,unitPrice:2000,total:2000,isPaymentRow:true}]} as Invoice;
  const sales=saleReportRows([c],[inv,{...inv,id:"deleted",isDeleted:true}]);
  assert.equal(sales.length,1);
  assert.deepEqual([sales[0].amount,sales[0].paid,sales[0].remaining],[5000,2000,3000]);
  const lines = [{productId:"p",name:"صنف",unit:"قطعة",ordered:5,received:5,returned:1,unitCost:1500}];
  const supplier: Supplier = {id:"s",name:"مورد",createdAt:at,transactions:[],purchaseOrders:[
    {id:"pending",createdAt:at,note:"",lines,events:[]},
    {id:"billed",createdAt:at,note:"",lines,invoice:{reference:"B-1",at},events:[{id:"payment",type:"payment",reference:"وصول",amount:1000,at}]},
  ]};
  const purchases=purchaseReportRows([supplier]);
  assert.equal(purchases.length,1);
  assert.deepEqual([purchases[0].amount,purchases[0].paid,purchases[0].remaining],[6000,1000,5000]);
  assert.deepEqual(inventoryReportRows([item,{...item,id:"trash",isDeleted:true}]).map(p=>[p.quantity,p.estimate]),[[8,8000]]);
  assert.equal(reportEnabled("purchases-report",["reports","suppliers"]), false);
  assert.equal(reportEnabled("purchases-report",["reports","suppliers","inventory"]), true);
});
test("a recorded expense uses balanced real journal lines and rejects unrelated funding accounts", () => {
  const accounts = DEFAULT_ACCOUNTS.map(a=>({...a,createdAt:at}));
  const lines=expenseJournalLines(accounts,"6100","1000",2000,"إيجار");
  assert.equal(validateJournalEntry(lines,accounts),null);
  assert.deepEqual(lines.map(l=>[l.accountId,l.debit,l.credit]),[["6100",2000,0],["1000",0,2000]]);
  assert.throws(()=>expenseJournalLines(accounts,"6100","1200",2000,"إيجار"),/صندوقاً/);
  assert.throws(()=>expenseJournalLines(accounts,"6100","1000",0,"إيجار"),/مبلغاً/);
});
