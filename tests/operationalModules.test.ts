import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSystemSettings, prepareBusinessSetupSave, pickBusinessSetupFields } from "../src/lib/businessSetup";
import { availablePriceModes, canCreateCreditSale, operationalRoutes, priceForSale, replenishment } from "../src/lib/operationalModules";

test("current preferences and enabled units both determine functional routes", () => {
  const base = normalizeSystemSettings({});
  assert.deepEqual(operationalRoutes(base), []);
  assert.equal(canCreateCreditSale(base), true);
  const fields = pickBusinessSetupFields(base);
  fields.businessSetup = { ...fields.businessSetup, salesModes: ["retail", "wholesale"], operationalNeeds: ["binLocations", "replenishment", "payroll"] };
  const enabled = prepareBusinessSetupSave(base, fields, false);
  assert.deepEqual(operationalRoutes(enabled), ["wholesale-prices", "stock-locations", "stock-replenishment"]);
  assert.deepEqual(availablePriceModes(enabled), ["retail", "wholesale"]);
  assert.equal(canCreateCreditSale(enabled), false);
  fields.businessSetup = { ...fields.businessSetup, enabledModules: ["sales"], salesModes: ["wholesale"], operationalNeeds: ["installments", "replenishment"] };
  const salesOnly = prepareBusinessSetupSave(base, fields, false);
  assert.deepEqual(operationalRoutes(salesOnly), ["wholesale-prices"]);
  assert.deepEqual(availablePriceModes(salesOnly), ["wholesale"]);
  assert.equal(canCreateCreditSale(salesOnly), true);
});

test("since wholesale never defaults to retail, an absent price isn't billed at zero or retail", () => {
  assert.equal(priceForSale({ salePrice: 12000 }, "wholesale"), null);
  assert.equal(priceForSale({ salePrice: 12000, wholesalePrice: 8500 }, "wholesale"), 8500);
  assert.equal(priceForSale({ salePrice: 12000, wholesalePrice: 8500 }, "retail"), 12000);
  assert.equal(priceForSale({ salePrice: 12000, wholesalePrice: 0 }, "wholesale"), 0);
  assert.equal(priceForSale({ salePrice: 12000, wholesalePrice: -1 }, "wholesale"), null);
});

test("replenishment uses the current stock, explicit limits and optional targets", () => {
  assert.deepEqual(replenishment({ quantity: 2, minStock: 4, reorderTarget: 15 }), { quantity: 2, minimum: 4, target: 15, suggested: 13 });
  assert.deepEqual(replenishment({ quantity: 5 }), { quantity: 5, minimum: 5, target: null, suggested: null });
  assert.deepEqual(replenishment({ quantity: 0, minStock: 0, reorderTarget: 1 }), { quantity: 0, minimum: 0, target: 1, suggested: 1 });
  assert.equal(replenishment({ quantity: 1, minStock: 0 }), null);
  assert.equal(replenishment({ quantity: 8, minStock: 3, reorderTarget: 15 }), null);
  assert.equal(replenishment({ quantity: 2, minStock: 4, reorderTarget: 4 })?.suggested, null);
});
