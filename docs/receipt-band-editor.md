# Editable repeated receipt band (2026-12-24)

## Product decision and research

The previous option rendered a title and value in one text string. The user
needs the receipt separator in the ledger to work like a selectable object in
the same existing template editor. Study references:

- [Odoo Studio PDF reports](https://www.odoo.com/documentation/19.0/applications/studio/pdf_reports.html):
  distinguish data-bound fields from static labels; edit dynamic tables and
  conditional content in a report, not operational accounting data.
- [Microsoft paginated report data regions](https://learn.microsoft.com/en-us/sql/reporting-services/report-design/tablix-data-region-report-builder-and-ssrs):
  repeat detail groups, measure cells independently, and allow their rows and
  columns to expand with different data.
- [Daftra's customer statement customization](https://docs.daftra.com/tutorial/تخصيص-طباعة-كشف-حساب-العميل/):
  configurable movement columns, branding, and the same output for PDF/print.

## Approach

- Keep the existing `التسديدات والأقساط` tab; turn on the existing receipt
  presentation feature, then choose `تحرير تصميم التسديد` or click a displayed
  receipt on paper. A contextual ribbon provides data, layout, selected item
  typography and dimensions, background and borders.
- A template contains a bounded optional nested `settlementDesign` with stable
  field keys (not values). Independent label/value content and style remain
  anchored to the same key; the field order is explicitly controlled. Vertical,
  horizontal, card, and free layouts share one receipt-band renderer.
- Column weights or the vertical label width maintain the table width; a
  selected cell can be resized from its handle. Free items use band-relative
  percentage width/x and millimeter y/height, with drag and numeric coordinates.
  A repeatable local image or rectangle/ellipse supplies the background; text
  remains selectable text over it. Text expands to its measured height; headings
  and edges can be hidden without hiding or deleting data. Free overlap is
  reported explicitly; oversized free designs request resizing, not clipping.
- Old templates have a null editor design and unchanged output until
  the user edits the band. Disabling display preserves the saved design.
  Templates retain undo/redo, local draft, save/reopen, default selection and
  print/PDF behavior. Validate nested input and image limits when loading.
- The renderer consumes the already reconciled movement timeline; it never
  creates, edits, confirms or cancels a receipt. Purchases after a receipt,
  cancelled receipts, discounts, credits and missing dates keep their existing
  semantics, including explicit unknown historical balance. Don't rename a
  cumulative gross purchase total as if it were the previous net debt; the
  compact preset uses the before-payment debt for its first row.
- Page layout uses physical paper units, respects narrow paper and wraps long
  notes. A band stays together when possible. Long table/card content continues
  with measured text; a freely composed group is kept together and rejects
  impossible page dimensions. Table-following fields use the true band end.

## Verification

Unit tests cover independent labels/values; ordered fields; date/method/discount;
four display modes; hidden heads; weights and borders; free position and image;
legacy imports and safe input validation; repeated values, cancelled receipts,
source isolation; long note on narrow pages. Test the actual browser workflow
with isolated guest data including resize, save/reopen, invoice default,
print HTML and PDF text extraction. No signed-in business data is required or
mutated, and a physical printer is outside this test.

## Ready-made styles

The receipt editor now includes a modal visual gallery of eight styles: emerald
ledger, professional blue, violet cards, classic gold, ink-friendly, dark,
soft rose and modern slate. Samples use the existing paper renderer with
synthetic receipt amounts. Applying a style is one undoable change to the
existing receipt design; it preserves field selection, field labels and order,
hidden field cache, and free-layout positions. The actual receipt movements,
recorded positions, dates, amounts and stock remain untouched. The user can
still change every style parameter after applying the preset.
