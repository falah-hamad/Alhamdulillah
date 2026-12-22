import test from "node:test";
import assert from "node:assert/strict";
import {recordPlanChanges} from "../src/lib/installmentDetails";
import type {AccountingInvoiceInstallmentAgreement as Plan} from "../src/types";

const original:Plan={id:"plan",createdAt:"2026-12-22",invoiceTotal:200,netTotal:200,discountAmount:0,financedAmount:200,downPayment:0,
  installmentCount:2,frequency:"monthly",firstDueDate:"2027-01-01",
  installments:[{id:"a",amount:100,dueDate:"2027-01-01"},{id:"b",amount:100,dueDate:"2027-02-01"}]};
test("audit changes are scoped to a stable installment ID and survive agreement edits",()=>{
  const saved=recordPlanChanges(original,{...original,info:[{id:"b",note:"B",reminder:"2027-01-28T10:00"}]},"2026-12-23","Sam");
  assert.equal(saved.info?.length,1);
  assert.equal(saved.info?.[0].changes?.length,2);
  const edited=recordPlanChanges(saved,{...original,installments:original.installments.map(i=>i.id==="b"?{...i,dueDate:"2027-02-03"}:i)},"2026-12-24","Sam");
  assert.equal(edited.info?.[0].note,"B");
  assert.equal(edited.info?.[0].changes?.length,3);
  assert.deepEqual(recordPlanChanges(edited,edited,"2026-12-25","Sam"),edited);
  assert.equal(original.info,undefined);
});
