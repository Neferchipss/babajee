# Round 1 audit: customers, finance, pricing (fresh)

Counts L/A: find by phone 2/2; open 3/3; add business GSTIN 7/6; add address 7/8; edit contact 5/5 (address 6/7); collect owed 4/4; reply 3/3; set GST/HSN w/ feedback 5/6; issue missing invoices 3/3 (7 for last month); GST return 3/3; 20% off five 8/8; open price lists 2/1.

Problems worst first:
1. GST returns "Issue them in Invoices" link has no dates (gst-returns-load.ts:37); Invoices opens on This month (finance/invoices/page.tsx:26, AroniumInvoices.tsx:30) → dead end. Pass from/to; add "Last month" to RangePicker (RangePicker.tsx:13-20).
2. uninvoicedPaidIn only looks in period (lib/orders/customers.ts:254) — show all-time count too.
3. "Issue all" creates legal invoices with no question; partial failures unnamed (invoices/page.tsx:81, AroniumInvoices.tsx:132).
4. "Set all N" HSN/GST on a category: no question/undo (gst/page.tsx:198,165; AroniumGstHsn.tsx:267,234).
5. HSN warning for past invoices can't be cleared; link misleading; wording "on its invoice" (gst-returns-load.ts:79).
6. Rename/delete payment type leaves till list/cash method stale (pricing/legacy.tsx:102,120; AroniumPaymentTypes.tsx:143,212; 0086:435,443).
7. Price box silently reverts ₹0/empty (pricing/legacy.tsx:364) — inline error.
8. Sale rule: anything priced below MRP counts as on sale; End sale/End all sets price back to MRP → raises real-MRP products (percent-sale.ts:11; legacy.tsx:424). Only treat tool-started sales; record what the sale changed.
9. Aronium customer grid: Tax number "(none)" for GSTIN customers (AroniumCustomers.tsx:99); Active always ticked (104); Tax exempt always off (106); "Help" opens Sign-ins (178).
10. Heading keeps old name after save (customers/view/page.tsx:334; AroniumCustomerView.tsx:75).
11. Disabled w/o reason: Aronium Fill missing/Set on all (AroniumGstHsn.tsx:264-267); new customer Save (AroniumCustomers.tsx:423); promotion Save (AroniumPromotions.tsx:411); Collect payment hidden for no money rights (CustomerCredit.tsx:49).
12. Half-done batch saves without counts (SaleTool.tsx:45, AroniumPriceLists.tsx:117, AroniumPromotions.tsx:249).
13. Design differences: category GST rate alone (Legacy) vs HSN required (Aronium) (gst/page.tsx:143 vs AroniumGstHsn.tsx:216); Aronium bulk % price + MRP editor not in Legacy; End all only Legacy; Aronium addresses on extra tab (AroniumCustomerView.tsx:330); Legacy business tick before GSTIN (customers/page.tsx:314).
14. Raw DB errors shown (lib/orders/core.ts:13).
15. Aronium new customer Active off silently ignored (AroniumCustomers.tsx:401-406).
16. GST/HSN pages start on "Missing HSN only" (gst/page.tsx:30, AroniumGstHsn.tsx:30) — editing an existing one needs filter change.
17. Sale tool one tick per product (SaleTool.tsx:90) — add search/select-all filtered.
Safety Legacy: Add customer Esc loses typed (customers/page.tsx:246; ui.tsx:384); account box edits lost on leave (view/page.tsx:320); price silently reverts; Set all no ask; Issue all no ask; payment type breaks till; End all raises MRP; tags Backspace removes last tag (view/page.tsx:307).
Safety Aronium: new customer panel Esc/× loses (aronium-help.tsx:95); customer page unsaved account lost (AroniumCustomerView.tsx:137,145); promotion editor loses on Esc/×/Back (AroniumPromotions.tsx:217,261,267,414); message note lost on panel close (AroniumMessages.tsx:201); Set on all no ask; Issue all no ask; payment type till; Active ignored; misleading grid; tags Backspace (AroniumCustomerView.tsx:397).
