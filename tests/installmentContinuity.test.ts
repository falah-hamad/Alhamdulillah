import test from "node:test";
import assert from "node:assert/strict";
import {restoreSplitInstallments,editedSchedule} from "../src/lib/installmentContinuity";
import type {AccountingInvoiceExtras} from "../src/types";

const dueDate="2027-01-01";
const receipt={id:"receipt",amount:99000,date:dueDate,installmentId:"first"};
const legacy:AccountingInvoiceExtras={installmentPayments:[receipt],installmentAgreement:{
  id:"agreement",createdAt:"2026-12-22",netTotal:800000,invoiceTotal:800000,discountAmount:0,
  downPayment:0,financedAmount:800000,installmentCount:8,frequency:"monthly",firstDueDate:dueDate,
  installments:[{id:"first",dueDate,amount:99000,movedAmount:1000,balanceAction:"reschedule"},
    {id:"rescheduled-100-1",amount:1000,dueDate},
    ...Array.from({length:7},(_,i)=>({id:"r"+i,amount:100000,dueDate:"2027-0"+(i+2)+"-01"}))]}};

test("legacy split restores eight monthly installments while preserving payment",()=>{
  const restored=restoreSplitInstallments(legacy);
  const plan=restored.installmentAgreement!;
  assert.equal(plan.installments.length,8);
  assert.equal(plan.installments[0].amount-receipt.amount,1000);
  assert.equal(plan.installments.reduce((n,r)=>n+r.amount,0),800000);
  assert.deepEqual(restored.installmentPayments,[receipt]);
  assert.equal(restoreSplitInstallments(restored),restored);
  assert.equal(legacy.installmentAgreement!.installments.length,9);
});
test("receipts on the split remainder follow the original installment",()=>{
  const payment={...receipt,id:"extra",amount:500,installmentId:"rescheduled-100-1"};
  const result=restoreSplitInstallments({...legacy,installmentPayments:[receipt,payment]});
  assert.deepEqual(result.installmentPayments![1],{...payment,installmentId:"first"});
});
test("never merge two ambiguous matching amounts",()=>{
  const duplicate=structuredClone(legacy);
  duplicate.installmentAgreement!.installments.push({id:"rescheduled-101-2",amount:1000,dueDate});
  assert.equal(restoreSplitInstallments(duplicate),duplicate);
});
test("editing keeps partial identity, rejects deletion and any reduction below paid",()=>{
  const input=[{id:"first",amount:100000,allocated:9900000,remaining:1000,dueDate}];
  assert.deepEqual(editedSchedule(input,[{id:"new",amount:100000,dueDate}]),[{id:"first",amount:100000,dueDate}]);
  assert.equal(editedSchedule(input,[]),null);
  assert.equal(editedSchedule(input,[{id:"new",amount:98000,dueDate}]),null);
});
