# Customer movement cancellation

## User workflow
In the existing invoice's movement history select one, several, or every
visible active movement. Review the exact financial and inventory effect,
enter a reason, then confirm. Cancelled movements remain in a separate
history, including the original transaction, cancellation date/reason,
financial before/after, and inventory adjustment; they can produce a
cancellation certificate. Active reports omit cancelled movements. Original
invoice and real customer receipts are not deleted.

## Accounting and integrity
- Each new movement step stores a compact diff of changed invoice lines,
  linked return / credit records, changed relevant settings and installment
  plan, after the preceding step. It can therefore reverse independently
  of other unchanged rows. Multi-selection is processed in reverse history
  order in memory and written as one Firestore transaction (or guest journal).
- Standalone return documents store their own diff. Legacy embedded returns
  can be reversed if their adjustment and quantity are verifiable; old
  additions, increases, pricing changes and provable original native
  returns have conservative fallback checks. Unlinked or ambiguous old
  documents are not guessed or silently deleted.
- Stock movements are verified by the original IDs and signed quantities.
  Reversal posts a linked adjustment at cancellation time and never
  restores an old absolute stock snapshot; insufficient stock or missing
  provenance blocks the entire operation. Damaged (received + scrapped)
  returns are reversed as both original stock entries, leaving net stock
  unchanged. Untracked returns never create a fabricated stock movement.
- Return and discount adjustments must reverse exactly, while receipt
  balances stay fixed. Dependent later rows, credits used elsewhere, actual
  refunds, unsupported legacy installment distributions, insufficient stock,
  altered paid installments or an undocumented resulting credit balance
  require explicit financial correction before cancellation. When these
  conditions are encountered, no invoice or product is written.
- The new cancellation ID and target IDs make retries idempotent; current
  version and stock are checked again when saving. Audit records are
  protected by existing invoice-history identity guards. Cancellation is
  not a physical new customer return or a cash refund.
- No destructive cleanup or migration of historic records. POS returns use
  their separate POS workflow; this is the invoice ledger workflow.

## Sources used
[Daftra deletion and restore workflow](https://docs.daftra.com/tutorial/حذف-فاتورة-مرتجعة/)
and [Odoo reversal/physical return separation](https://www.odoo.com/documentation/19.0/applications/finance/accounting/customer_invoices/credit_notes.html).
Master keeps the ease of selecting documents while retaining an audit record
and checks instead of unrestricted deletion.
