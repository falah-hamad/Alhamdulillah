import assert from "node:assert/strict";
import test from "node:test";
import type { Invoice } from "../src/types";
import { creditLimit, issueCredit, nextCycle, repeatableLines, salesBranches } from "../src/lib/salesBranches";
import { getInvoiceLedgerTotals } from "../src/lib/debtLedgerSources";
import { searchNavigation } from "../src/lib/navigationSearch";

const date = "2027-01-31";
const original: Invoice = {
  id: "first", invoiceNumber:"A", customerId:"c", customerName:"فلاح", customerPhone:"", createdAt:date, date,
  grandTotal:592000, paidAmount:92000, remainingAmount:500000,
  items: [
    {id:"product", productId:"p", details:"صنف",quantity:2,unitPrice:296000,total:592000},
    {id:"receipt", details:"تسديد", quantity:1, unitPrice:92000,total:92000,isPaymentRow:true}
  ]
};

test("all seven sales destinations are in order and searchable by name", () => {
  assert.deepEqual(Object.values(salesBranches), ["إدارة الفواتير","إنشاء فاتورة","إشعارات دائنة","الفواتير المرتجعة","الفواتير الدورية","مدفوعات العملاء","إعدادات المبيعات"]);
  const entries = Object.entries(salesBranches).map(([id,label]) => ({id,label,groupLabel:"المبيعات"}));
  for (const entry of entries) assert.equal(searchNavigation(entries,entry.label)[0].id,entry.id);
  assert.equal(searchNavigation(entries,"مرتجعات المبيعات")[0].id,"returns");
});

test("credit reduces outstanding sales once without moving cash or merchandise", () => {
  const updated = issueCredit(original, 50000, "فرق سعر", date);
  const balance = getInvoiceLedgerTotals(updated);
  assert.deepEqual([balance.sales,balance.paid,balance.remaining,balance.quantity],[542000,92000,450000,2]);
  assert.equal(original.items.length,2);
  assert.deepEqual(repeatableLines(updated),[original.items[0]]);
  assert.equal(creditLimit(issueCredit(updated,450000,"تعديل",date)),0);
  for (const n of [-2,0,NaN,1.001,450001]) assert.throws(() => issueCredit(updated,n,"فرق",date));
  assert.throws(() => issueCredit(updated,2," ",date));
});

test("weekly and monthly cycles skip issued dates and resume at month end", () => {
  const source: Invoice = {...original, repeatPlan:{active:true,frequency:"monthly",first:date}};
  const issued = (key:string) => ({...original,repeatSource:original.id,repeatDate:key});
  assert.equal(nextCycle(source,[]),date);
  assert.equal(nextCycle(source,[issued(date)]),"2027-02-28");
  assert.equal(nextCycle(source,[issued(date),issued("2027-02-28")]),"2027-03-31");
  source.repeatPlan!.frequency = "weekly";
  assert.equal(nextCycle(source,[issued(date)]),"2027-02-07");
  source.repeatPlan!.active = false;
  assert.equal(nextCycle(source,[]),"");
});
