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

import {lockedScheduleEdit, installmentLockMessage} from "../src/lib/installmentContinuity";
test("full and partial paid rows retain ID, amount, due date and index through agreement edits",()=>{
  const base=[1,2,3,4].map((i)=>({id:String(i),amount:100000,dueDate:"2027-0"+i+"-01"}));
  const old=base.map((r,i)=>({...r,allocated:i===0?10000000:i===1?4000000:0,remaining:i===0?0:i===1?60000:100000}));
  const edited=[...base.slice(0,2),{...base[2],amount:150000,dueDate:"2027-03-02"},{...base[3],amount:50000}];
  assert.deepEqual(lockedScheduleEdit(old,edited),edited);
  for(const index of [0,1]){
    assert.equal(lockedScheduleEdit(old,base.map((r,i)=>i===index?{...r,amount:101000}:r)),null);
    assert.equal(lockedScheduleEdit(old,base.map((r,i)=>i===index?{...r,dueDate:r.dueDate.slice(0,8)+"02"}:r)),null);
    assert.equal(lockedScheduleEdit(old,base.filter((_,i)=>i!==index)),null);
  }
  assert.equal(lockedScheduleEdit(old,[base[1],base[0],...base.slice(2)]),null);
  assert.match(installmentLockMessage(old[0]),/بالكامل/);
  assert.match(installmentLockMessage(old[1]),/جزئياً/);
  const unlocked=old.map((r,i)=>i===1?{...r,allocated:0,remaining:100000}:r);
  assert.ok(lockedScheduleEdit(unlocked,base.map((r,i)=>i===1?{...r,amount:101000}:r)));
});
