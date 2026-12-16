# Round 3 audit: Customers, messages, finance and pricing

Read-only. I checked the code and the running app (demo, both looks). I saved nothing live. The only test edit was one HSN code in the demo's in-memory catalogue. The live data had no customers owing money, no messages and no missing invoices, so those three flows are checked in code only (marked "code").

## 1. Task table

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Find a customer by phone | 2 | 2 | Menu + type in search. Both use `phoneHit`, so +91 or a leading 0 still matches (customers.ts:238). Checked in the app. |
| Open a customer | 2 | 2 | Menu + row click (customers/page.tsx:204; AroniumCustomers.tsx:266-274). |
| Add a business customer with GSTIN | 6 | 6 | Menu, Add, Name, Phone/email, GSTIN, Add/Save. Business name is optional. Aronium quietly fills it with the person's name (AroniumCustomers.tsx:453); Legacy leaves it blank (customers/page.tsx:324). |
| Add an address with city and pincode | 6 | 6 | Menu, row, + Add address, City, Pin, Add address (contact.tsx:322, 310). Same component in both. |
| Edit phone, email or address | 5 | 5 | Menu, row, edit field, Save contact. Address: Edit, field, Save (contact.tsx:100, 226). Email is read-only for customers who sign in themselves (contact.tsx:36). |
| Collect money owed | 4 (code) | 4 (code) | Menu, "Owe money" group, row, Collect payment. Amount and method come pre-filled (CustomerCredit.tsx:84-96). If the till has no open cash drawer, Cash fails with an error and an "Open the till" link, which is a detour (CustomerCredit.tsx:139). |
| Reply to a message | 2 (code) | 2 (code) | Menu + "Reply by email" (marks it replied) (support/page.tsx:123; AroniumMessages.tsx:123). |
| Set GST/HSN for a product, with feedback | 5 | 5 | Menu, search, HSN, Enter, rate. Feedback is a ✓ next to the row plus a toast (gst/page.tsx:258-269; AroniumGstHsn.tsx:101, 204). Checked in the app. |
| Issue missing invoices | 3 (code) | 3 (code) | Menu, "Issue all N", confirm (invoices/page.tsx:103, 109; AroniumInvoices.tsx:153, 160). |
| File last month's GST return | 2 | 2 | Menu + Download. It already opens on last month (returns/page.tsx:30, 113; AroniumTaxReturns.tsx:52, 182). |
| 20% off five products | 7 | 7 | Menu, 5 ticks, Start sale (20% is pre-filled) (SaleTool.tsx:22, 141). Aronium's "% off sale" menu entry opens the panel straight away. Add about 5 steps if each product has to be found with the search box. |
| Open price lists / payment types | 1 / 1 | 1 / 1 | One click in the menu in both designs. |

## 2. Problems, worst first

1. **GST return downloads even when the shop's GSTIN or state is missing.** The app shows "GST can't be split into CGST/SGST/IGST" (seen live in Aronium), but Download stays enabled and does not ask first. The CA gets a wrong file. returns/page.tsx:113; AroniumTaxReturns.tsx:182. Fix: disable Download, or ask before it, while a blocking check is shown.
2. **Aronium's "Add promotion" is a different process from Legacy.** It is the most visible button, but it opens a full-screen MRP editor with greyed-out name and date fields, and it never changes the price. Someone wanting "20% off" lands in the wrong tool. Double-clicking a % off sale row also opens this editor, where ✕ clears the MRP of a running tool sale. AroniumPromotions.tsx:101, 172, 183, 284-512. Legacy has no such editor. Fix: make "% off sale" the main Add button, and open End sale (not the MRP editor) for rows from the tool.
3. **Aronium customer page: × can lose a half-typed address without asking.** × only checks account and contact changes. The page-level Save ignores the address draft too, and the "press Save" bar doesn't mention it. AroniumCustomerView.tsx:80, 164, 376-379. (Links are still guarded by useLeaveGuard in contact.tsx:138; router.push is not.) Fix: report the address draft's dirty state up and include it.
4. **Aronium messages: typing a staff note, then pressing a row's Email/WhatsApp sends two updates at once.** The note box saves on blur with status "open", and the click sends "replied". If they arrive in the wrong order, the message flips back to Open. Legacy skips the blur save in this case. AroniumMessages.tsx:182-184 vs support/page.tsx:116. Fix: skip the blur save when focus moves into the grid's Reply cell, or carry the draft in the reply call (unverified race).
5. **Collect payment records money at once, with no confirmation and no undo shown.** CustomerCredit.tsx:131. Fix: a confirm line ("Collect ₹X by Cash?") or an Undo on the notice.
6. **Blank First/Last name next to a filled name.** Seeded customers have an empty first_name/last_name while the heading shows "Simran Dhillon" (seen live). Typing only a first name then replaces the whole name. customers/view/page.tsx:429-436; AroniumCustomerView.tsx:236-243. Fix: when both are empty, pre-fill them by splitting full_name.
7. **Two designs, two different add-customer results.** Aronium copies the person's name in as the business name when only a GSTIN is given; Legacy leaves it blank (AroniumCustomers.tsx:453 vs customers/page.tsx:324). The invoice buyer name may differ. Fix: pick one rule for both.
8. **Legacy customer links drop `?demo` and `?look`.** Clicking a customer in a Legacy preview opened Aronium with a bare menu (seen live). customers/page.tsx:202-206 build the href without adminHref. This only affects previews and demo. Fix: wrap the href in adminHref.
9. **Disabled menu items and buttons without a reason.**
   - Price lists' right-click items (Copy markup, Delete price, Delete all prices, New/Copy/Edit/Delete price list) have no `reason` (AroniumPriceLists.tsx:146-162).
   - Messages toolbar: Open, Mark replied, Close and Reopen only get the generic fallback tooltip (AroniumMessages.tsx:148-153).
   - Legacy payment-type rename Save gives no reason when the name is empty (legacy.tsx:102).
   Fix: add a `reason` to each.
10. **Changing a single HSN or price has no undo.** Clearing a product's HSN or changing a price saves on blur ("HSN cleared"), with no undo (gst/page.tsx:258; AroniumGstHsn.tsx:204; legacy.tsx:390). Esc does restore an unsaved price. Fix: Undo on the toast.
11. **Aronium customer page has no "Issue invoice" on its orders; Legacy does** (customers/view/page.tsx:185 vs AroniumCustomerView.tsx:128-133). Minor process gap.

## 3. Safety list

**Legacy**
- Removing a tag saves at once, but Undo is offered (OK) (customers/view/page.tsx:261).
- Address Remove asks inline, with no undo (contact.tsx:234-247).
- Payment type Remove asks inline, with no undo (legacy.tsx:115-131).
- Collect payment: no confirmation, no undo (CustomerCredit.tsx:131).
- Clearing an HSN or changing a price on blur: no undo (gst/page.tsx:258; legacy.tsx:390).
- Misleading default: blank First/Last name fields for seeded customers (view/page.tsx:431).
- GST returns download allowed while the shop's GSTIN is missing (returns/page.tsx:113).

**Aronium**
- A half-typed address is lost on × without a question (AroniumCustomerView.tsx:164).
- Collect payment: no confirmation, no undo (shared component).
- Address Remove asks inline, with no undo (shared component).
- The MRP editor's ✕ on a running tool sale clears its MRP without asking until Save (AroniumPromotions.tsx:485).
- Possible note-vs-reply race that reopens a replied message (AroniumMessages.tsx:182).
- Misleading default: business name filled with the person's name (AroniumCustomers.tsx:453); blank First/Last name (AroniumCustomerView.tsx:238).
- GST returns download allowed while the shop's GSTIN is missing (AroniumTaxReturns.tsx:182).
- Customer group delete asks first (OK); supplier "Delete" only sets it inactive, and says so (OK).

**Not verified in the app:** Collect money, Reply to a message and Issue missing invoices (the live data had no such rows). The message race is reasoned from the code only.
