import assert from "node:assert/strict";
import test from "node:test";
import { applyPurchaseAction, purchaseTotals, type PurchaseAction } from "../src/lib/purchaseWorkflow";
import type { Product, Supplier } from "../src/types";

const stock: Product = { id: "p1", name: "صنف", purchasePrice: 1000, salePrice: 1500, quantity: 3, category: "عام" };
const supplier: Supplier = { id: "s1", name: "مورد", transactions: [], createdAt: "2026-12-04" };
const meta = { at: "2026-12-04T10:00:00.000Z", orderId: "ord1" };
const create: PurchaseAction = { ...meta, type: "create", note: "test", lines: [{ productId: stock.id, ordered: 5, unitCost: 1000 }] };
const event = (reference: string) => ({ ...meta, reference, eventId: reference });

function harness() {
  let s = supplier, p = stock;
  return {
    apply(action: PurchaseAction) {
      const result = applyPurchaseAction(s, [p], action);
      s = { ...s, purchaseOrders: result.orders };
      p = result.products[0] ?? p;
      return result;
    },
    get stock() { return p; },
    get order() { return s.purchaseOrders![0]; },
  };
}

test("purchase order, two receipts, invoice, return and payment are linked without duplicate stock or supplier debt", () => {
  const h = harness();
  h.apply(create);
  assert.equal(h.stock.quantity, 3);
  assert.equal(purchaseTotals(h.order).remaining, 0);
  const first: PurchaseAction = { ...event("recv1"), type: "receipt", quantities: { p1: 2 } };
  h.apply(first);
  h.apply(first);
  assert.equal(h.stock.quantity, 5);
  assert.equal(h.stock.stockMovements?.length, 1);
  assert.throws(() => h.apply({ ...event("inv-1"), type: "invoice" }), /أكمل/);
  assert.throws(() => h.apply({ ...event("bad-receipt"), type: "receipt", quantities: { p1: 4 } }), /غير متاحة/);
  h.apply({ ...event("recv2"), type: "receipt", quantities: { p1: 3 } });
  h.apply({ ...event("inv-1"), type: "invoice" });
  assert.equal(h.stock.quantity, 8);
  assert.equal(purchaseTotals(h.order).remaining, 5000);
  assert.throws(() => h.apply({ ...event("inv-1"), type: "invoice" }), /مفوتر/);
  h.apply({ ...event("return-1"), type: "return", quantities: { p1: 1 } });
  assert.equal(h.stock.quantity, 7);
  assert.equal(h.stock.stockMovements?.[0].quantity, -1);
  const pay: PurchaseAction = { ...event("payment-1"), type: "payment", amount: 3000 };
  h.apply(pay);
  h.apply(pay);
  assert.deepEqual(purchaseTotals(h.order), { ordered: 5000, billed: 4000, paid: 3000, remaining: 1000 });
  assert.throws(() => h.apply({ ...event("overpay"), type: "payment", amount: 1001 }), /ما يتجاوز/);
  assert.throws(() => h.apply({ ...event("refund"), type: "return", quantities: { p1: 2 } }), /استرداد/);
  assert.equal(h.stock.quantity, 7);
});

test("invalid product, duplicate line, deleted supplier and unsupported quantities leave inputs unchanged", () => {
  assert.throws(() => applyPurchaseAction(supplier, [], create), /راجع/);
  assert.throws(() => applyPurchaseAction({ ...supplier, isDeleted: true }, [stock], create), /المورد/);
  assert.throws(() => applyPurchaseAction(supplier, [stock], { ...create, lines: [...create.lines, ...create.lines] }), /مختلفاً/);
  assert.throws(() => applyPurchaseAction(supplier, [stock], { ...create, lines: [{ productId: "p1", ordered: 1.2345, unitCost: 1000 }] }), /راجع/);
  assert.equal(stock.quantity, 3);
  assert.equal(supplier.purchaseOrders, undefined);
});
