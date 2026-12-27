import {test} from "node:test";
import assert from "node:assert/strict";
import type {AccountingSheet,Customer,Product} from "../src/types";
import {embeddedReturnInvoice,writeEmbeddedReturnInvoice} from "../src/lib/embeddedReturnInvoice";
import {applyInvoiceMovements,movementVersion} from "../src/lib/invoiceMovements";
import {accountingVersion,prepareEmbeddedStockSave} from "../src/lib/embeddedStock";
const date="2026-12-27T05:00:00Z";
const product:Product={id:"p1",name:"كرسي",quantity:10,purchasePrice:2000,salePrice:5000,category:"اختبار"};
const second:Product={id:"p2",name:"مصباح",quantity:20,purchasePrice:1000,salePrice:3000,category:"اختبار"};
const sheet:AccountingSheet={id:"s1",name:"فاتورة مرتجعات",createdAt:date,rows:[
 {id:"r1",details:"كرسي",productId:"p1",quantity:3,unit:"قطعة",unitPrice:5000,total:15000,unitCost:2000,stockPostedProductId:"p1",stockPostedQuantity:3},
 {id:"r2",details:"مصباح",productId:"p2",quantity:2,unit:"قطعة",unitPrice:3000,total:6000,unitCost:1000,stockPostedProductId:"p2",stockPostedQuantity:2}
],invoiceExtras:{status:"saved",settlementMode:"free"}};
const base:Customer={id:"c1",name:"عميل اختبار",phone:"",createdAt:date,accountingSheets:[sheet],accountingSheetRows:sheet.rows};
function fixture(){
 const i=embeddedReturnInvoice(base,sheet);
 const r=applyInvoiceMovements(i,[product,second],{id:"movement-1",at:date,reason:"رجع الزبون كرسي",expected:movementVersion(i),steps:[{id:"return",kind:"return",lineId:"r1",quantity:1,disposition:"restock"}]});
 return {local:writeEmbeddedReturnInvoice(base,r.invoice),products:[r.products[0],second]};
}
function firestoreRoundtrip<T>(value:T):T{
 // Firestore maps are decoded independently; order is not part of the value.
 // Undefined object fields are written as null by cleanForFirestore.
 return JSON.parse(JSON.stringify(value,(_k,v)=>v===undefined?null:v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
}
const create=(c:Customer):Customer=>({...c,activeAccountingSheetId:"s2",accountingSheets:[...c.accountingSheets!,{id:"s2",name:"فاتورة جديدة",createdAt:date,rows:[]}]});
test("cloud map reordering does not falsely reject creation of another invoice with existing histories",()=>{
 const {local,products}=fixture();const remote=firestoreRoundtrip(local);
 assert.equal(accountingVersion(remote),accountingVersion(local));
 assert.notEqual(JSON.stringify(remote.accountingSheets![0].invoiceMovements),JSON.stringify(local.accountingSheets![0].invoiceMovements));
 const prepared=prepareEmbeddedStockSave(local,create(local),products,"create",date,false);
 const final=prepareEmbeddedStockSave(remote,prepared.customer,[], "create",date,false);
 assert.equal(final.customer.accountingSheets!.length,2);
 assert.deepEqual(final.products,[]);
 assert.equal(accountingVersion({...remote,accountingSheets:[final.customer.accountingSheets![0]]}),accountingVersion(remote));
});
test("cloud order differences do not reject correction of an unrelated line; stock posts once",()=>{
 const {local,products}=fixture(),remote=firestoreRoundtrip(local),s=local.accountingSheets![0];
 const edited={...local,accountingSheets:[{...s,rows:s.rows.map(r=>r.id==="r2"?{...r,quantity:3,total:9000}:r)}]};
 const preview=prepareEmbeddedStockSave(local,edited,products,"correct",date,true);
 const committed=prepareEmbeddedStockSave(remote,preview.customer,[second],"correct",date,true);
 assert.equal(committed.products.length,1);
 assert.equal(committed.products[0].quantity,19);
 assert.equal(committed.customer.accountingSheets![0].rows.find(r=>r.isSalesReturnAdjustment)?.total,-5000);
 assert.equal(committed.customer.accountingSheets![0].salesReturns?.length,1);
});
test("genuine edit/deletion of movement record or return adjustment remains rejected",()=>{
 const {local,products}=fixture(),s=local.accountingSheets![0];
 const movementChanged={...local,accountingSheets:[{...s,invoiceMovements:s.invoiceMovements!.map(b=>({...b,reason:"tampered"}))}]};
 assert.throws(()=>prepareEmbeddedStockSave(local,movementChanged,products,"bad",date,true),/تغيّر سجل المرتجعات/);
 const adjustmentChanged={...local,accountingSheets:[{...s,rows:s.rows.map(r=>r.isSalesReturnAdjustment?{...r,total:0}:r)}]};
 assert.throws(()=>prepareEmbeddedStockSave(local,adjustmentChanged,products,"bad",date,true),/تغيّر سجل المرتجعات/);
});
test("creation does not revalidate or alter untouched legacy stock markers",()=>{
 const {local}=fixture(),s=local.accountingSheets![0];
 // Old imported rows may carry a marker without a positive sellable quantity.
 // Do not reinterpret them simply because another invoice was created.
 const legacyRow={id:"legacy-stock",details:"بند قديم",productId:"missing",quantity:0,unit:"",unitPrice:100,total:0,stockPostedQuantity:1,stockPostedProductId:"missing"};
 const legacy={...local,accountingSheets:[{...s,rows:[...s.rows,legacyRow]}]};
 const r=prepareEmbeddedStockSave(legacy,create(legacy),[],"create",date,false);
 assert.equal(r.customer.accountingSheets!.length,2);
 assert.deepEqual(r.customer.accountingSheets![0].rows.at(-1),legacyRow);
 assert.equal(r.products.length,0);
});
test("actual return record data cannot be overwritten even when reference IDs match",()=>{
 const {local,products}=fixture(),s=local.accountingSheets![0];
 const bad={...local,accountingSheets:[{...s,salesReturns:s.salesReturns!.map(r=>({...r,amount:r.amount+1}))}]};
 assert.throws(()=>prepareEmbeddedStockSave(local,bad,products,"bad",date,true),/تغيّر سجل المرتجعات/);
});
