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

import {movementEditorRows,deriveEditorMovements} from "../src/lib/movementEditorDiff";
import {currentSheet,originalInvoice} from "../src/lib/invoiceViews";
import {invoicePaper} from "../src/lib/invoicePaper";
import {sheetTotals} from "../src/lib/sheetReferences";
import {getInvoiceLedgerTotals} from "../src/lib/debtLedgerSources";
import {writeEmbeddedReturnInvoice} from "../src/lib/embeddedReturnInvoice";

for(const embedded of [true,false])for(const origin of ["correction","customer"] as const)test("current invoice quantity/total after return, increase and repeat reduction; original edition frozen "+embedded+" "+origin,()=>{
 let invoice=embeddedReturnInvoice(customer,sheet);
 if(!embedded)invoice={...invoice,embeddedSheetId:undefined,id:"native"};
 let stock=[product];
 function edit(id:string,quantity:number,kind:"correction"|"customer"){
  const rows=movementEditorRows(invoice);
  assert.equal(rows.filter(r=>r.productId==="p").length,1);
  const draft=rows.map(r=>r.productId==="p"?{...r,quantity,total:quantity*3000}:r);
  const d=deriveEditorMovements(invoice,draft,invoice.invoiceExtras!,stock,{id,at,expected:movementVersion(invoice),origin:kind});
  const result=applyInvoiceMovements(invoice,stock,d.request);
  recordEdition(invoice,result.invoice,result.batch,d.request,settings,"اختبار");
  stock=result.products;invoice=embedded?embeddedReturnInvoice(writeEmbeddedReturnInvoice(customer,result.invoice),writeEmbeddedReturnInvoice(customer,result.invoice).accountingSheets![0]):result.invoice;
  const display=currentSheet(invoicePaper(invoice));
  assert.equal(display.rows.filter(r=>r.productId==="p").length,1);
  assert.equal(display.rows.find(r=>r.productId==="p")?.quantity,quantity);
  assert.equal(display.rows.find(r=>r.productId==="p")?.total,quantity*3000);
  assert.equal(sheetTotals(display.rows,display.invoiceExtras).netTotal,300000+quantity*3000);
  assert.equal(getInvoiceLedgerTotals(invoice).sales,300000+quantity*3000);
  assert.equal(stock[0].quantity,100-quantity);
 }
 edit("return1",5,"customer");
 edit("increase2",10,"correction");
 edit("reduce3",5,origin);
 const snaps=editions(invoice);
 assert.equal(snaps.length,3);
 const last=invoice.invoiceMovements!.at(-1)!.steps[0];
 assert.equal(last.invoiceQuantityBefore,10);assert.equal(last.invoiceQuantityAfter,5);
 assert.equal(JSON.parse(snaps[0].local![0]).paper.rows[0][1],10);
 assert.equal(JSON.parse(snaps[2].local![0]).paper.rows[0][1],10);
 assert.equal(JSON.parse(snaps[2].local![1]).paper.rows[0][1],5);
 assert.equal(originalInvoice(invoice)?.items[0].quantity,10);
 assert.equal(originalInvoice(invoice)?.grandTotal,330000);
});

test("different prices and actual payment chronology remain separate; totals and original remain correct",()=>{
 const source=embeddedReturnInvoice(customer,sheet);
 const returned=applyInvoiceMovements(source,[product],{id:"r",at,reason:"اختبار",expected:movementVersion(source),steps:[{kind:"return",id:"s",lineId:"r",quantity:5,disposition:"restock"}]});
 const increase={id:"a",at,reason:"اختبار",expected:movementVersion(returned.invoice),steps:[{kind:"increase" as const,id:"s",lineId:"r",productId:"p",quantity:5,unitPrice:4000,discount:0}]};
 const differentlyPriced=applyInvoiceMovements(returned.invoice,returned.products,increase);
 assert.equal(movementEditorRows(differentlyPriced.invoice).filter(r=>r.productId==="p").length,2);
 assert.equal(sheetTotals(currentSheet(invoicePaper(differentlyPriced.invoice)).rows, differentlyPriced.invoice.invoiceExtras).netTotal,335000);
 const samePrice=applyInvoiceMovements(returned.invoice,returned.products,{...increase,steps:[{...increase.steps[0],unitPrice:3000}]});
 const paid={...samePrice.invoice,invoiceExtras:{...samePrice.invoice.invoiceExtras,installmentPayments:[{id:"receipt",amount:100000,date:"2026-12-28",method:"نقدي",ledgerAfterRowId:"r"}]}};
 assert.equal(movementEditorRows(paid).filter(r=>r.productId==="p").length,2);
 assert.equal(currentSheet(invoicePaper(paid)).rows.filter(r=>r.productId==="p").length,2);
 assert.equal(getInvoiceLedgerTotals(paid).remaining,230000);
 assert.equal(originalInvoice(paid)?.grandTotal,330000);
});
