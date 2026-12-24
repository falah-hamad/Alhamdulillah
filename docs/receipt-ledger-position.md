# Preserve the position of a receipt in a running customer ledger

The former template timeline required every line and payment to have precise
dates. An old ledger with one undated movement therefore put all the receipts
at the bottom, even if the original debt book retained their separators.

- Keep the saved merchandise order. Recover each legacy separator's position
  from its exact preceding row, not from an invented date. Existing receipt
  entries receive a recovered position only when an original matched marker
  provides reliable evidence; generated trailing mirrors aren't evidence.
- When recording a new payment, keep the ID of the last existing purchase row
  in the payment record. Following purchases appear after it. A new opening
  receipt can explicitly precede the first row. Corrections/voids don't recreate
  payments or stock; the anchor is presentation metadata.
- For older unanchored entries, use the date interval bounded by known preceding
  and following movements. One missing timestamp no longer causes every other
  receipt to lose its location. If the exact position cannot be determined,
  preserve its amount, display an explicit warning, and allow the user to use
  the receipt action «موضع التسديد في الكشف» to select the preceding row; apply
  and save via existing settlement controls. No invented dates or accounting
  values.
- Running amounts use the document's stored rows and active receipts, not the
  current balance of a linked document. For a frozen item reference, the stored
  snapshot amount is the visible row amount. Untimed discounts, summary-only
  references, unresolved earlier receipts or discrepancies still make historic
  balance uncertain. Final invoice totals remain authoritative.
- The renderer and its customizable receipt band are unchanged. The new
  ordering applies equally to the screen, print and PDF.

References from the existing template study: Daftra customer statement
customization, Microsoft paginated dynamic report groups, Odoo report fields.
This is not a migration, a new receipt, or a change to stock or account posting.
