import test from "node:test";
import assert from "node:assert/strict";
import {withSettlement,settlementChanged,type SettlementExtras} from "../src/lib/settlementDraft";

test("independent save and cancel preserve the other draft",()=>{
  const saved: SettlementExtras={discountValue:5,settlementMode:"free",dueDate:"2027-01-01"};
  const draft: SettlementExtras={discountValue:10,settlementMode:"cash",cashDate:"2026-12-22",paymentMethod:"بطاقة"};
  const payment=withSettlement(saved,draft);
  assert.equal(payment.discountValue,5);
  assert.ok(!("dueDate" in payment));
  assert.equal(payment.paymentMethod,"بطاقة");
  const invoice=withSettlement(draft,saved);
  assert.equal(invoice.discountValue,10);
  assert.equal(invoice.dueDate,saved.dueDate);
  assert.equal(settlementChanged(saved,invoice),false);
  assert.equal(settlementChanged(saved,payment),true);
  assert.deepEqual(withSettlement(invoice,payment),draft);
  assert.deepEqual(withSettlement(payment,invoice),saved);
});
