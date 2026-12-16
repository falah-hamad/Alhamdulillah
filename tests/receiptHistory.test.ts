import assert from "node:assert/strict";
import test from "node:test";
import { receiptRows, recordReceiptChanges } from "../src/lib/receiptHistory";
import { settlementSummary } from "../src/components/InvoiceSettlements";

const a = { id: "a", date: "2026-12-15", time: "12:00", amount: 75000 };
const b = { id: "b", date: "2026-12-15", time: "12:05", amount: 175000 };

test("receipt balances follow payment time, independent of display order", () => {
  const rows = receiptRows([b, a], 800000);
  assert.deepEqual(
    rows.map((r) => [r.p.id, r.before, r.after]),
    [
      ["a", 800000, 725000],
      ["b", 725000, 550000],
    ],
  );
});
test("editing then voiding preserves history, excludes the void and never duplicates it", () => {
  const edited = recordReceiptChanges(
    { installmentPayments: [a, b], settlementMode: "free" },
    [a, { ...b, amount: 125000 }],
    "2026-12-15T10:00Z",
  );
  const voided = recordReceiptChanges(edited, [a], "2026-12-15T11:00Z");
  const restored = recordReceiptChanges(JSON.parse(JSON.stringify(voided)), [a], "2026-12-15T11:05Z");
  assert.equal(restored.settlementMode, "free");
  assert.equal(restored.cancelledPayments?.length, 1);
  assert.match(restored.cancelledPayments![0].revisions![0].before, /175,000/);
  assert.equal(restored.cancelledPayments![0].amount, 125000);
  assert.equal(
    receiptRows([...restored.installmentPayments!, ...restored.cancelledPayments!], 800000)[1].after,
    725000,
  );
  assert.equal(settlementSummary(800000, 0, restored.installmentPayments!).receipts, 1);
  assert.equal(edited.installmentPayments!.length, 2);
});
