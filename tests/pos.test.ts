import {test} from "node:test";
import assert from "node:assert/strict";
import {activities,adjustSale,availableHolds,checkSale,drawer,ownerRights,posPages,totals,type Stamp,type Session,type Hold,type Move} from "../src/lib/pos";
import {getInvoiceLedgerTotals} from "../src/lib/debtLedgerSources";
import type {Invoice,Product} from "../src/types";
import {searchNavigation} from "../src/lib/navigationSearch";
const stamp:Stamp={day:"2026-12-18",at:"2026-12-18T10:00:00Z",device:"device",terminal:"desk",session:"one",operator:"seller",staff:"employee",shift:"morning"};
const later={...stamp,session:"two",at:"2026-12-18T17:00:00Z"};
const session:Session={...stamp,id:"one",opening:100,kind:"session"};
function ticket(paid=90,method="نقدي"):Invoice{
 return {id:"a",customerName:"A",customerPhone:"",customerId:"c",createdAt:stamp.at,date:stamp.day,invoiceNumber:"123",
  grandTotal:90,paidAmount:paid,remainingAmount:90-paid,
  pos:{...stamp,total:90,discount:10,cost:50,paid,method,heldId:"saved"},
  items:[{id:"i",productId:"p",quantity:2,unitPrice:50,unitCost:25,total:100,details:"Item"},
    {id:"d",isDiscountRow:true,total:-10,unitPrice:-10,quantity:0,details:"Discount"},
    {id:"r",isPaymentRow:true,total:paid,unitPrice:paid,quantity:1,details:"Payment"}]};
}
const other={id:"alt",salePrice:60,purchasePrice:30,quantity:10,name:"Other"} as Product;
test("all 12 POS routes are distinct and searchable",()=>{
 const entries=Object.entries(posPages).map(([id,label])=>({id,label,groupLabel:"نقاط البيع"}));
 assert.equal(entries.length,12);
 for(const e of entries)assert.equal(searchNavigation(entries,e.label)[0].id,e.id);
 assert.equal(searchNavigation(entries,"كاشير")[0].id,"pos");
});
test("completed holds disappear; cancelled holds are not sales",()=>{
 const holds=[{id:"saved"},{id:"unused"},{id:"void",cancelled:true}] as Hold[];
 assert.deepEqual(availableHolds(holds,[ticket()]),[holds[1]]);
 assert.deepEqual(activities([]),[]);
});
test("cash drawer excludes card, adds manual movements and refunds in the correct session",()=>{
 const returned=adjustSale(ticket(),"i",1,undefined,0,"نقدي",later);
 const rows=activities([returned,ticket(90,"بطاقة")]);
 const moves=[{session:"one",amount:-15},{session:"one",amount:5}] as Move[];
 assert.equal(drawer(session,rows,moves).expected,180);
 assert.equal(drawer({...session,id:"two"},rows,moves).expected,55);
 assert.equal(totals(rows).net,135);
 assert.equal(totals(rows).profit,60);
 assert.equal(totals(rows).count,2);
 assert.equal(getInvoiceLedgerTotals(returned).remaining,0);
 assert.equal(adjustSale(returned,"i",1,undefined,0,"نقدي",later).grandTotal,0);
});
test("credit return decreases outstanding amount before refund",()=>{
 const original=ticket(20);
 const updated=adjustSale(original,"i",1,undefined,0,"نقدي",later);
 assert.equal(updated.remainingAmount,25);
 assert.equal(updated.paidAmount,20);
 assert.equal(updated.items[0].quantity,1);
 assert.equal(original.items[0].quantity,2);
 assert.equal(adjustSale(original,"i",2,undefined,0,"نقدي",later).posAdjustments![0].change,-20);
});
test("exchange replaces inventory and collects only the difference",()=>{
 const invoice=adjustSale(ticket(),"i",1,other,1,"نقدي",later);
 assert.equal(invoice.grandTotal,105);
 assert.equal(invoice.posAdjustments![0].change,15);
 assert.equal(invoice.items.find(i=>i.productId===other.id)?.quantity,1);
 assert.equal(totals(activities([invoice])).cash,105);
 assert.equal(getInvoiceLedgerTotals(invoice).remaining,0);
 assert.throws(()=>adjustSale(ticket(),"i",3,other,1,"نقدي",later));
 assert.throws(()=>adjustSale(ticket(),"i",1,other,11,"نقدي",later));
});
test("staff controls and discount limit are enforced at checkout",()=>{
 checkSale(100,10,false,ownerRights,10);
 assert.throws(()=>checkSale(100,11,false,ownerRights,10));
 assert.throws(()=>checkSale(100,1,false,{...ownerRights,discount:false},20));
 assert.throws(()=>checkSale(100,0,true,{...ownerRights,credit:false},10));
 assert.throws(()=>checkSale(100,0,false,{...ownerRights,sell:false},10));
});
