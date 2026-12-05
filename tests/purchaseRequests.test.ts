import assert from "node:assert/strict";
import test from "node:test";
import { applyRequestAction, quoteValue, type RequestAction } from "../src/lib/purchaseRequests";
import { applyPurchaseAction, purchaseTotals } from "../src/lib/purchaseWorkflow";
import type { Product, Supplier } from "../src/types";

const at = "2026-12-05";
const base = { id: "rfq-test", at };
const products: Product[] = [
  { id:"p1", name:"الأول", category:"عام", quantity:5, purchasePrice:1000, salePrice:2000, unitName:"قطعة" },
  { id:"p2", name:"الثاني", category:"عام", quantity:8, purchasePrice:400, salePrice:600, unitName:"متر" },
];
const supplier: Supplier = { id:"a",name:"المورد الأول",transactions:[],createdAt:at };
const second: Supplier = { ...supplier,id:"b",name:"المورد الثاني" };
const create: RequestAction = { ...base,type:"create",title:"شراء بضاعة",lines:[{productId:"p1",quantity:2},{productId:"p2",quantity:1.5}] };
const quote = (seller: Supplier, prices: number[]): RequestAction => ({ ...base,type:"quote",supplierId:seller.id,quoteId:"q-"+seller.id,reference:"رقم العرض",prices });

test("records two supplier offers on the same quantities, then accepts only the chosen one", () => {
  const newRequest = applyRequestAction(undefined,products,undefined,create).request;
  const first = applyRequestAction(newRequest,[],supplier,quote(supplier,[900,500])).request;
  const ready = applyRequestAction(first,[],second,quote(second,[1000,400])).request;
  assert.deepEqual(ready.quotes.map(q=>quoteValue(ready.lines,q.prices)),[2550,2600]);
  const convert: RequestAction = { ...base,type:"convert",quoteId:"q-a" };
  const approved = applyRequestAction(ready,products,supplier,convert);
  assert.equal(approved.orders?.length,1);
  const order = approved.orders![0];
  assert.equal(order.sourceRequestId,ready.id);
  assert.equal(order.sourceQuoteId,"q-a");
  assert.equal(approved.request.choice?.supplierId,supplier.id);
  assert.deepEqual(purchaseTotals(order),{ordered:2550,billed:0,paid:0,remaining:0});
  assert.equal(products[0].quantity,5);
  const replay = applyRequestAction(approved.request,products,supplier,convert);
  assert.equal(replay.orders,undefined);
  assert.throws(()=>applyRequestAction(approved.request,products,second,{...convert,quoteId:"q-b"}),/بالفعل/);
  const received = applyPurchaseAction({...supplier,purchaseOrders:approved.orders},products,{type:"receipt",orderId:order.id,at,eventId:"r1",reference:"وصل",quantities:{p1:2}});
  assert.equal(received.products[0].quantity,7);
});

test("rejects incomplete offers, invalid quantities, and conversion if the stock item unit changed", () => {
  assert.throws(()=>applyRequestAction(undefined,products,undefined,{...create,lines:[{productId:"p1",quantity:1.0001}]}),/الكمية/);
  const prior = applyRequestAction(undefined,products,undefined,create).request;
  assert.throws(()=>applyRequestAction(prior,[],supplier,quote(supplier,[1000])),/سعراً/);
  assert.throws(()=>applyRequestAction(prior,[],supplier,quote(supplier,[0,0])),/سعراً/);
  const ready = applyRequestAction(prior,[],supplier,quote(supplier,[1000,400])).request;
  assert.throws(()=>applyRequestAction(ready,[{...products[0],unitName:"علبة"},products[1]],supplier,{...base,type:"convert",quoteId:"q-a"}),/تغيّرت وحدته/);
});
