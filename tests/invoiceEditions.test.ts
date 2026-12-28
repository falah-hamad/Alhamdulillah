import {test} from "node:test";
import assert from "node:assert/strict";
import type {SystemSettings,Customer,AccountingSheet,Product} from "../src/types";
import {embeddedReturnInvoice} from "../src/lib/embeddedReturnInvoice";
import {applyInvoiceMovements,movementVersion,type MovementRequest} from "../src/lib/invoiceMovements";
import {recordEdition,editions} from "../src/lib/invoiceEditions";

const at="2026-12-28T10:00:00Z";
const settings={currency:"د.ع"} as SystemSettings;
const product={id:"p",name:"صبانة 20",quantity:90,purchasePrice:1200,salePrice:3000,category:"عدد"} as Product;
const sheet:AccountingSheet={id:"s",name:"1",createdAt:at,invoiceExtras:{status:"saved",settlementMode:"free"},rows:[
 {id:"r",details:product.name,unit:"قطعة",quantity:10,unitPrice:3000,total:30000,productId:"p",stockPostedProductId:"p",stockPostedQuantity:10,unitCost:1200},
 {id:"other",details:"باقي الفاتورة",unit:"قطعة",quantity:1,unitPrice:300000,total:300000}
]};
const customer:Customer={id:"c",name:"فلاح",phone:"",createdAt:at,accountingSheets:[sheet]};
for(const origin of ["correction","customer"] as const)test("invoice versions and reversal: "+origin,()=>{
 const invoice=embeddedReturnInvoice(customer,sheet);
 const req:MovementRequest={id:"m",origin,at,expected:movementVersion(invoice),reason:"اختبار",steps:[{id:"s",kind:"return",lineId:"r",quantity:3,disposition:"restock"}]};
 const r=applyInvoiceMovements(invoice,[product],req);
 const files:string[]=[];
 recordEdition(invoice,r.invoice,r.batch,req,settings,"فلاح",origin==="customer"?(_,json)=>files.push(json):undefined);
 const [entry]=editions(r.invoice);
 const [before,after]=(entry.local||files).map(x=>JSON.parse(x));
 assert.equal(entry.number,2);
 assert.equal(before.paper.rows[0][1],10);
 assert.equal(after.paper.rows[0][1],7);
 assert.equal(after.balance.sales,321000);
 assert.equal(r.products[0].quantity,93);
 assert.equal(r.products[0].stockMovements?.at(-1)?.type,origin==="correction"?"adjustment":"return");
 assert.equal(applyInvoiceMovements(r.invoice,r.products,req).duplicate,true);
 const cancel={...req,steps:[],id:"cancel",cancelIds:[r.batch.steps[0].id],expected:movementVersion(r.invoice)};
 const undone=applyInvoiceMovements(r.invoice,r.products,cancel);
 recordEdition(r.invoice,undone.invoice,undone.batch,cancel,settings,"فلاح");
 assert.deepEqual(editions(undone.invoice).map(e=>e.after),[321000,330000]);
 assert.equal(editions(r.invoice).length,1);
 assert.equal(editions(undone.invoice)[1].local?.[1].includes('"local":'),false);
});
