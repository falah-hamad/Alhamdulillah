import assert from "node:assert/strict";
import test from "node:test";
import { buildUnifiedInstallments, installmentCadence, installmentsByAmount, reopenUnifiedInstallments } from "../src/lib/unifiedInstallments";

test("equal distribution and month-end dates", () => {
  const rows=buildUnifiedInstallments([],3,"2027-01-31",65000000);
  assert.deepEqual(rows.map(x=>x.dueDate),["2027-02-28","2027-03-31","2027-04-30"]);
  assert.deepEqual(rows.map(x=>x.amount),[216666,216666,216668]);
});
test("one amount or date can be changed without a separate mode", () => {
  const rows=buildUnifiedInstallments([{amount:"150000",period:{every:"3",unit:"days"}},{fixedDate:"2026-12-31"}],3,"2026-12-21",65000000);
  assert.deepEqual(rows.map(x=>x.amount),[150000,250000,250000]);
  assert.deepEqual(rows.map(x=>x.dueDate),["2026-12-24","2026-12-31","2027-01-03"]);
  assert.deepEqual(rows[1].period,{every:"7",unit:"days"});
});
test("old uneven schedules reopen unchanged and explicit amounts remain fixed", () => {
  const old=[{amount:175000,dueDate:"2027-01-22"},{amount:475000,dueDate:"2027-04-02"}];
  const draft=reopenUnifiedInstallments(old,65000000,"2026-12-21");
  assert.deepEqual(buildUnifiedInstallments(draft,2,"2026-12-21",65000000).map(({amount,dueDate})=>({amount,dueDate})),old);
});
test("reopening a saved automatic/manual mix preserves the distinction", () => {
  const old=[{amount:150000,dueDate:"2026-12-24"},{amount:250000,dueDate:"2026-12-31"},{amount:250000,dueDate:"2027-01-03"}];
  const draft=reopenUnifiedInstallments(old,65000000,"2026-12-21",old.map((r,i)=>({amount:String(r.amount),date:r.dueDate,every:"3",unit:"days",amountAuto:i>0})));
  assert.deepEqual(buildUnifiedInstallments(draft,3,"2026-12-21",65000000).map(x=>x.automatic),[false,true,true]);
  draft[0].amount="200000";
  assert.deepEqual(buildUnifiedInstallments(draft,3,"2026-12-21",65000000).map(x=>x.amount),[200000,225000,225000]);
});
test("cannot build invalid installment counts; no silently invented date", () => {
  assert.deepEqual(buildUnifiedInstallments([],61,"2026-12-21",1000),[]);
  const rows=buildUnifiedInstallments([{period:{every:"",unit:"days"}}],2,"2026-12-21",1000);
  assert.deepEqual(rows.map(x=>x.dueDate),["",""]);
});

test("legacy monthly calendar stays exact and its standard dates remain linked", () => {
  const start="2027-01-31";
  const old=buildUnifiedInstallments([],3,start,90000);
  const draft=reopenUnifiedInstallments(old,90000,start,undefined,"months",true);
  assert.deepEqual(buildUnifiedInstallments(draft,3,start,90000).map(x=>x.dueDate),["2027-02-28","2027-03-31","2027-04-30"]);
  draft[0].period={every:"2",unit:"weeks"};
  assert.deepEqual(buildUnifiedInstallments(draft,3,start,90000).map(x=>x.dueDate),["2027-02-14","2027-02-28","2027-03-14"]);
});

test("cadence shows a mixed schedule when actual due date intervals differ", () => {
  assert.deepEqual(installmentCadence(["2026-12-24","2026-12-31","2027-01-03"],"2026-12-21"),{kind:"mixed"});
  assert.deepEqual(installmentCadence(["2026-12-24","2026-12-31","2027-01-07"]),{kind:"regular",every:1,unit:"weeks"});
});
test("cadence stays monthly at month end even when month lengths differ", () => {
  assert.deepEqual(installmentCadence(["2027-02-28","2027-03-31","2027-04-30"],"2027-01-31"),{kind:"regular",every:1,unit:"months"});
  assert.deepEqual(installmentCadence(["2027-02-28","2027-03-31","2027-04-30"]),{kind:"regular",every:1,unit:"months"});
});

test("agreement start is first due date, not invoice date plus repeat interval", () => {
  const rows = buildUnifiedInstallments([],3,"2026-12-22",60000000,{firstDate:"2027-01-05",period:{every:"1",unit:"weeks"}});
  assert.deepEqual(rows.map(r=>r.dueDate),["2027-01-05","2027-01-12","2027-01-19"]);
  assert.deepEqual(rows.map(r=>r.amount),[200000,200000,200000]);
});

test("a user can still customize a particular installment under agreement defaults", () => {
  const rows=buildUnifiedInstallments([{amount:"150000"},{fixedDate:"2027-01-15"}],3,"2026-12-22",60000000,{firstDate:"2027-01-05",period:{every:"1",unit:"weeks"}});
  assert.deepEqual(rows.map(r=>r.amount),[150000,225000,225000]);
  assert.deepEqual(rows.map(r=>r.dueDate),["2027-01-05","2027-01-15","2027-01-22"]);
  assert.deepEqual(installmentCadence(rows.map(r=>r.dueDate)),{kind:"mixed"});
});

test("agreement first due date retains calendar anchor on month ends", () => {
  const rows=buildUnifiedInstallments([],4,"2026-12-22",60000000,{firstDate:"2027-01-31",period:{every:"1",unit:"months"}});
  assert.deepEqual(rows.map(r=>r.dueDate),["2027-01-31","2027-02-28","2027-03-31","2027-04-30"]);
});

test("agreement amount computes count and exact final remainder in cents", () => {
  assert.deepEqual(installmentsByAmount(60000000,170000).map(x=>Number(x.amount)),[170000,170000,170000,90000]);
  assert.deepEqual(installmentsByAmount(1000,3.33).map(x=>Number(x.amount)),[3.33,3.33,3.33,0.01]);
  assert.deepEqual(installmentsByAmount(60000000,0),[]);
  assert.deepEqual(installmentsByAmount(60000000,1),[]);
});
