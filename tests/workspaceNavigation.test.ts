import assert from "node:assert/strict";
import test from "node:test";
import { financePage, FINANCE_PAGES, WORKSPACE_PAGES } from "../src/lib/workspaceNavigation";

test("finance routes resolve to unique real tab IDs in sidebar order", () => {
  const routes = Object.keys(FINANCE_PAGES);
  const tabs = routes.map(route => financePage(route)?.[0]);
  assert.equal(new Set(tabs).size, tabs.length);
  assert.deepEqual(tabs, ["summary", "accounts", "journals", "ledger", "trial", "income", "balance"]);
  assert.deepEqual(financePage("finance-ledger"), ["ledger", "دفتر الأستاذ"]);
  assert.equal(financePage("cash-flow"), undefined);
  assert.equal(financePage("toString"), undefined);
});

test("workspace route labels are unique and don't claim missing purchase operations", () => {
  assert.equal(new Set(Object.values(WORKSPACE_PAGES)).size, Object.keys(WORKSPACE_PAGES).length);
  assert.match(WORKSPACE_PAGES["supplier-purchases"], /المسجّلة/);
  assert.equal(Object.hasOwn(WORKSPACE_PAGES, "purchase-orders"), false);
});
