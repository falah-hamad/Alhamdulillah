# Unified customer invoice edit

The Notebook uses one edit control, for an already issued eligible invoice. The
draft is based on the effective sale rows, not the pre-return snapshot. Saving
a financial difference opens the cause selection: registration correction or
customer movement. Each change is still recorded separately in one atomic
transaction, using existing checked stock, payment and installment logic.
Draft/new invoices continue their existing creation path. Non-financial
formatting can be saved without generating a fictitious financial movement.

- A correction has an explicit `origin=correction` on the movement batch and
  internal settlement record. The stock journal labels the inverse of a wrong
  posting as an adjustment. A correction is not presented as a physical
  receipt of damaged goods. Real customer movements use the existing explicit
  receipt/delivery confirmation. Earlier records without the optional origin
  keep their existing semantics; no stored history is rewritten.
- Return, addition, quantity and price differences are still posted with stable
  row identifiers. Replacing products can generate the return and addition as
  separate changes in the same save; independent changes are not falsely
  declared a product exchange.
- The normal invoice and print path use the current effective quantities and
  net values. The first snapshot is retained for evidence, not rendered as a
  parallel default invoice. Old unsupported/malformed projections are not
  silently recomputed by guessing. Existing receipt, credit, installment,
  stock and reference protections remain in effect.
- The unified change log is the only customer-facing movement register. It
  filters by cause and type, prints active records, and offers single/multiple
  deletion using the existing checked inverse transaction. Deleted steps no
  longer appear in the customer invoice/history; their cancellation proof is
  retained atomically in the stored history and displayed with deleted
  invoices in the administrative activity log. Older historical changes
  without reliable row/stock evidence remain read-only; existing correction
  logs at customer scope are not assigned to a guessed invoice.
- Existing sales/credit settlement services remain available where required.
  Correction entries are excluded from physical-return listing/print reports;
  customer credit, if any, remains available in financial settlement.

Verification: focused numerical tests include both causes, actual current
quantity, immutable original snapshot, exact reversal, preserved receipts,
and presentation-only edits. Guest/mobile browser verification uses synthetic
invoices only; production account, physical printing and signed-in cloud
transactions require separate validation.
