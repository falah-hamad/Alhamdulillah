import assert from "node:assert/strict";
import test from "node:test";
import { normalizeNavigationSearch, recordNavigationVisit, searchNavigation } from "../src/lib/navigationSearch";

const entries = [
  { id: "invoices", label: "فواتير البيع", groupLabel: "المبيعات" },
  { id: "pos", label: "نقطة البيع السريعة", groupLabel: "المبيعات" },
  { id: "purchase-invoices", label: "فواتير الشراء", groupLabel: "المشتريات" },
  { id: "wholesale-prices", label: "أسعار الجملة", groupLabel: "المبيعات" },
];

test("Arabic search accepts spelling and vowels, and local and English aliases", () => {
  assert.equal(normalizeNavigationSearch("أَسْعَـارُ الجملة"), "اسعار الجمله");
  assert.equal(searchNavigation(entries, "اسعار الجمله")?.[0]?.id, "wholesale-prices");
  assert.equal(searchNavigation(entries, "كاشير")?.[0]?.id, "pos");
  assert.equal(searchNavigation(entries, "POS")?.[0]?.id, "pos");
  assert.equal(searchNavigation(entries, "الشراء فواتير")?.[0]?.id, "purchase-invoices");
  assert.deepEqual(searchNavigation(entries, "   "), []);
});

test("search only ranks the routes it receives, not hidden features or alias records", () => {
  assert.deepEqual(searchNavigation(entries.filter(entry => entry.id !== "wholesale-prices"), "wholesale"), []);
  assert.deepEqual(searchNavigation(entries.filter(entry => entry.groupLabel !== "المبيعات"), "كاشير"), []);
  assert.equal(searchNavigation(entries, "فواتير البيع")[0].id, "invoices");
});

test("recent destinations move to front without duplicates or unbounded growth", () => {
  assert.deepEqual(recordNavigationVisit(["pos", "invoices", "ledger"], "invoices"), ["invoices", "pos", "ledger"]);
  const long = Array.from({ length: 25 }, (_, i) => String(i));
  assert.equal(recordNavigationVisit(long, "new").length, 12);
});
