import test from "node:test";
import assert from "node:assert/strict";
import {invoicePaper,writePaper} from "../src/lib/invoicePaper";
import {sale,sheetDoc,preset,sample} from "../src/studio/model";
import {settlementTimeline,type SettlementTimeline} from "../src/studio/settlementPresentation";
import {layout} from "../src/studio/layout";
import {defaultReceiptDesign} from "../src/studio/receiptDesign";
import {lastPurchasedRow,recoverReceiptPositions} from "../src/lib/receiptPosition";
import {updateCashReceipts} from "../src/lib/receiptHistory";
import type {Invoice,InvoiceItem,Customer,AccountingSheet,SystemSettings} from "../src/types";
const good=(id:string,total:number,createdAt?:string)=>({id,details:id,quantity:1,unitPrice:total,total,...(createdAt?{createdAt}:{})});
const pay=(id:string,paidAmount:number)=>({id,details:"تسديد",quantity:0,unitPrice:0,total:0,isSeparator:true,paidAmount});
const invoice={id:"inv",invoiceNumber:"1",customerId:"c",customerName:"اختبار",date:"2026-10-08",createdAt:"2026-10-08",
 items:[good("بضاعة أولى",100000),pay("p1",50000),good("بضاعة ثانية",30000),pay("p2",20000),good("بضاعة ثالثة",500),pay("p3",500)],
 grandTotal:130500,paidAmount:70500,remainingAmount:60000} as Invoice;
const customer={id:"c",name:"اختبار"} as Customer;
const values=(t:SettlementTimeline)=>settlementTimeline(t).steps.map(s=>s.kind==="item"?"بند "+s.index:[s.display.values["المسدّد"],s.display.values["المتبقي قبل التسديد"],s.display.values["المتبقي بعد التسديد"]]);
const expected=["بند 0",[50000,100000,50000],"بند 1",[20000,80000,60000],"بند 2",[500,60500,60000]];
test("original undated inline markers stay between merchandise, with true running balances",()=>{
 const original=JSON.stringify(invoice);
 const sheet=invoicePaper(invoice);
 assert.deepEqual(sheet.invoiceExtras!.installmentPayments!.map(p=>p.ledgerAfterRowId),["بضاعة أولى","بضاعة ثانية","بضاعة ثالثة"]);
 assert.deepEqual(values(sheetDoc(customer,sheet).settlementTimeline!),expected);
 assert.deepEqual(values(sale(invoice,customer,[],true).settlementTimeline!),expected);
 assert.equal(settlementTimeline(sheetDoc(customer,sheet).settlementTimeline!).warning,"");
 assert.equal(JSON.stringify(invoice),original);
});
test("appending goods and saving/reopening a converted ledger never moves existing payments down",()=>{
 const sheet=invoicePaper(invoice);
 const added={...sheet,rows:[...sheet.rows,{...good("جديدة",1000,"2026-12-24T13:00:00"),unit:"قطعة"}]};
 const saved=writePaper(invoice,added);
 assert.deepEqual(values(sheetDoc(customer,invoicePaper(saved)).settlementTimeline!),[...expected,"بند 3"]);
 assert.equal(saved.paidAmount,70500);assert.equal(saved.remainingAmount,61000);
});
test("known receipt stays in place even if other receipt has no recoverable position",()=>{
 const data:SettlementTimeline={lines:[{index:0,id:"a",amount:100000,at:"2026-10-01"},{index:1,id:"b",amount:30000,at:"2026-10-03"}],
 receipts:[{id:"anchored",amount:50000,ledgerAfterRowId:"a"},{id:"unknown",amount:20000}],net:130000,paid:70000,discount:0};
 const steps=settlementTimeline(data);
 assert.deepEqual(steps.steps.map(s=>s.kind==="item"?s.index:s.display.values["المسدّد"]),[0,50000,1,20000]);
 assert.ok(steps.warning);assert.equal(steps.summary.values["المتبقي بعد التسديد"],60000);
 assert.equal(steps.steps[1].kind==="payment"&&steps.steps[1].display.values["المتبقي قبل التسديد"],"غير متاح");
});
test("bounded date evidence places a receipt even when an earlier purchase lacks its timestamp",()=>{
 const data:SettlementTimeline={lines:[{index:0,id:"a",amount:70000},{index:1,id:"b",amount:30000,at:"2026-10-02"},{index:2,id:"c",amount:30000,at:"2026-10-04"}],receipts:[{id:"p",amount:50000,date:"2026-10-03"}],net:130000,paid:50000,discount:0};
 assert.deepEqual(values(data),["بند 0","بند 1",[50000,100000,50000],"بند 2"]);
});
test("same-day unanchored ambiguity remains visible, and manual placement resolves it",()=>{
 const base:SettlementTimeline={lines:[{index:0,id:"a",amount:100000,at:"2026-10-03"},{index:1,id:"b",amount:30000,at:"2026-10-03"}],receipts:[{id:"p",amount:50000,date:"2026-10-03"}],net:130000,paid:50000,discount:0};
 assert.ok(settlementTimeline(base).warning);
 assert.deepEqual(values({...base,receipts:[{...base.receipts[0],ledgerAfterRowId:"a"}]}),["بند 0",[50000,100000,50000],"بند 1"]);
});
test("new receipts anchor only to existing actual goods and same-slot payments retain saved order",()=>{
 const rows=[{...good("a",100000),unit:"قطعة"},{...good("empty",0),details:"",unit:"قطعة"}];
 assert.equal(lastPurchasedRow(rows),"a");assert.equal(lastPurchasedRow([]),null);
 const data:SettlementTimeline={lines:[{index:0,id:"a",amount:100000},{index:1,id:"b",amount:30000}],
 receipts:[{id:"p1",amount:50000,ledgerAfterRowId:"a",date:"2026-10-04"},{id:"p2",amount:20000,ledgerAfterRowId:"a",date:"2026-10-02"},{id:"void",amount:10000,ledgerAfterRowId:"a",cancelledAt:"2026-10-05"}],net:130000,paid:70000,discount:0};
 assert.deepEqual(values(data),["بند 0",[50000,100000,50000],[20000,50000,30000],"بند 1"]);
});
test("mirrored payment appended by writePaper is not trusted as original position",()=>{
 const items=[good("a",100000),good("b",30000),{...good("p",50000),isPaymentRow:true}] as InvoiceItem[];
 const [p]=recoverReceiptPositions([{id:"p",amount:50000,date:"2026-10-03"}],items);
 assert.equal(p.ledgerAfterRowId,undefined);
});
test("manual placement is a display-only correction, keeps cash and payment amounts, and logs revision",()=>{
 const old={settlementMode:"cash" as const,installmentPayments:[{id:"r",amount:100000,date:"2026-10-03",directCash:true}]};
 const next=updateCashReceipts(old,[{...old.installmentPayments[0],ledgerAfterRowId:"a"}],"2026-12-24T13:00:00");
 assert.equal(next.settlementMode,"cash");assert.equal(next.installmentPayments![0].amount,100000);
 assert.equal(next.installmentPayments![0].ledgerAfterRowId,"a");assert.equal(next.installmentPayments![0].revisions!.length,1);
});
test("real print renderer emits the three receipt bands in their original slots",()=>{
 const d=preset("sheets");d.settlementDisplay=true;d.settlementFields="المسدّد|المتبقي بعد التسديد";d.settlementDesign=defaultReceiptDesign(d);
 const pages=layout(d,sheetDoc(customer,invoicePaper(invoice)),{currency:"د.ع"} as SystemSettings,{font:"",measureText:s=>({width:s.length*1.2} as TextMetrics)}).pages;
 const sequence=pages.flatMap(p=>p.boxes).filter(q=>(q.b.type==="table"&&q.index===0&&!q.head)||q.receipt?.field==="المسدّد"&&q.receipt.part==="value").map(q=>q.lines.join(""));
 assert.deepEqual(sequence,["بضاعة أولى","50,000 د.ع","بضاعة ثانية","20,000 د.ع","بضاعة ثالثة","500 د.ع"]);
});
test("position-only edit leaves original legacy marker rows and source amounts intact",()=>{
 const source=invoicePaper(invoice);
 const changed={...source,invoiceExtras:{...source.invoiceExtras!,installmentPayments:source.invoiceExtras!.installmentPayments!.map(p=>p.id==="p1"?{...p,ledgerAfterRowId:"بضاعة ثانية"}:p)}};
 const after=writePaper(invoice,changed);
 assert.deepEqual(after.items.filter(r=>r.isSeparator).map(r=>[r.id,r.paidAmount]),[["p1",50000],["p2",20000],["p3",500]]);
 assert.equal(after.remainingAmount,60000);assert.equal(after.paidAmount,70500);
 assert.equal(after.invoiceExtras!.installmentPayments![0].ledgerAfterRowId,"بضاعة ثانية");
});
test("retained zero separator beats a regenerated same-ID trailing mirror",()=>{
 const items=[good("a",100000),pay("p",0),good("b",30000),{...good("p",50000),isPaymentRow:true}] as InvoiceItem[];
 const [p]=recoverReceiptPositions([{id:"p",amount:50000,date:"2026-10-03"}],items);
 assert.equal(p.ledgerAfterRowId,"a");
 const duplicate=[good("a",100000),pay("p",50000),good("b",30000),pay("p",50000),good("c",500)] as InvoiceItem[];
 assert.equal(recoverReceiptPositions([{id:"p",amount:50000,date:"2026-10-03"}],duplicate)[0].ledgerAfterRowId,undefined);
});
test("undated markers remain undated even after saving the converted invoice",()=>{
 const sheet=invoicePaper(invoice);
 const saved=writePaper(invoice,sheet);
 const p=sheetDoc(customer,invoicePaper(saved)).settlementTimeline!;
 assert.ok(p.receipts.every(r=>r.date===undefined));
 assert.deepEqual(values(p),expected);
});
