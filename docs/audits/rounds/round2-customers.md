# Round 2 fresh audit: Customers, messages, finance and pricing

Scope: read-only. I traced the code and checked part of it live at localhost:3000 (`?demo=1`). Customers and messages read the live database, and I saved nothing there.
Paths: L = `src/app/admin/**` (Legacy), A = `src/components/admin/shells/Aronium*.tsx`.
Legacy's menu tree shows every page at once on a wide screen, so opening a page there is one click (AdminNav.tsx:63).

## 1. Tasks

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Find a customer by phone | 2 | 2 | Searching the full number with +91 finds nothing when the saved number has no 91. Checked live: "+91 99206-70691" gave 0 rows, "99206 70691" gave 1 (customers/page.tsx:63, AroniumCustomers.tsx:94) |
| Open a customer | 2 | 2 | – |
| Add a business customer with GSTIN | 6 | 6 | Aronium does not require a phone or email before saving, so the database refuses after you click (AroniumCustomers.tsx:443 vs 0090 sql `admin_add_customer`) |
| Add an address with city and pincode | 7 | 7 | Customers, search, open, + Add address, city, pin, Add address (contact.tsx:264) |
| Edit phone, email or address | 5 | 5 | Phone: Customers, search, open, type, Save contact (contact.tsx:61). In Aronium there are two Save buttons. The toolbar Save only saves the account and says "Nothing changed yet" while a typed phone is unsaved (AroniumCustomerView.tsx:160) |
| Collect money owed | 4 (+X to find who owes) | 4 (+X) | Neither customer list shows or filters by "owes". The only list is Reporting › Unpaid sales, and its customer names are not links (reports-config.tsx:349). Cash with the drawer closed is refused, with a link to the till (CustomerCredit.tsx:139) |
| Reply to a message | 2 | 3 | Aronium needs a row selected before Reply works (AroniumMessages.tsx:131) |
| Set GST/HSN for a product, with feedback | 5 | 6 | Aronium: HSN sits under the Tax rates › "Product taxes (HSN)" tab (aronium-menu.tsx:136). Both need a search because the list starts on "Missing HSN" (gst/page.tsx:32, AroniumGstHsn.tsx:32). Feedback is good in both (toast plus a ✓ tick) |
| Issue missing invoices | 4 (+1) | 4 (+1) | +1 "Show all of them" when the orders are older than this month (invoices/page.tsx:95, AroniumInvoices.tsx:146) |
| File last month's GST return | 3 | 3 | Opens on last month already (returns/page.tsx:30, AroniumTaxReturns.tsx:52) |
| 20% off five products | 7 | 8 | Aronium needs an extra "% off sale" click to open the panel (AroniumPromotions.tsx:143). 20 is pre-filled in both (SaleTool.tsx:22) |
| Open price lists / payment types | 1 / 1 | 1 / 1 | – |

## 2. Problems, worst first

1. **An invoice is issued silently from the Legacy customer page.**
   - The "Invoice" link on a paid order without an invoice opens the print page, and that page issues the invoice number dated today (customers/view/page.tsx:170-175 → orders/print/page.tsx:60).
   - The "Credit note" link does the same for credit notes (view/page.tsx:176, print/page.tsx:61).
   - The Invoices page asks first for exactly this action, because these are tax documents that cannot be undone (invoices/page.tsx:108).
   - Fix: show the link only when `invoice_number` is set. Otherwise send the user to Invoices to confirm.
2. **Aronium customer page: typed phone, email or address is lost on a tab switch.**
   - Type a new phone, click Orders, come back: the phone is gone with no question. Verified live.
   - An open address draft is lost the same way. The leave guard only covers leaving the page (AroniumCustomerView.tsx:213, contact.tsx:25,95).
   - Fix: run askDiscard on tab change, or keep General mounted (hidden).
3. **AddressEditor: clicking "Edit" on another address while a draft is open replaces the draft without asking** (contact.tsx:169). Both designs.
   - Fix: `askDiscard(typed) && open(...)`.
4. **Phone search misses the same number written with +91** (customers/page.tsx:63, AroniumCustomers.tsx:94). Both designs.
   - Fix: compare only the last 10 digits of both, as `samePhone` already does.
5. **Aronium "New customer" lets you click Save with no phone and no email.** The database then refuses: "Add a phone number or an email…".
   - Pin code is not checked or limited to digits in the form either; only the database refuses it (AroniumCustomers.tsx:443, :483).
   - Legacy checks both before the button is enabled (customers/page.tsx:350).
   - Fix: add both reasons to `why`.
6. **The "Default address" tick is misleading.**
   - Unticking it on the default address is ignored by the database without saying so (contact.tsx:245; 0090 sql `is_default = case when … then true else is_default`).
   - "Make default" saves with no toast (contact.tsx:173).
   - Fix: hide the tick on the current default, and toast "Default address changed".
7. **A partly failed add leaves you stuck.**
   - If the customer is created but the business details fail, the dialog or panel stays open with "X was added, but…". There is no link to the new customer, and pressing Add again is refused as a duplicate (orders/customers.ts:245; customers/page.tsx:309; AroniumCustomers.tsx:434).
   - Fix: go to the new customer's page with a warning toast.
8. **Collect money: no way to see who owes.** See the table. Fix: add an "Owes" column or group to Customers, and link the customer names in the Unpaid sales report.
9. **The email field accepts typing for customers who sign in themselves.** Only after Save does it say they must change it themselves (contact.tsx:56). Fix: make it read-only for those accounts and give the reason.
10. **Aronium "Tax exempt" switch does nothing** (AroniumCustomers.tsx:571). There are also many greyed Aronium-only fields (Building number, District…, lines 469-481). Fix: remove the switch, or show it disabled.
11. **The two designs follow different processes.**
    - Add customer: Legacy has Area and Tags; Aronium has neither, but has Active and Supplier switches (AroniumCustomers.tsx:466-526 vs customers/page.tsx:319-333).
    - Export: Aronium exports all customers; Legacy exports the filtered view (AroniumCustomers.tsx:180 vs customers/page.tsx:157).
    - Promotions: Aronium has "Add promotion" (an MRP editor); Legacy does not. "Stop showing MRP" acts immediately in Legacy (legacy.tsx:618) but asks first in Aronium (AroniumPromotions.tsx:188).
    - Messages: Legacy shows Reply on every card; Aronium needs a row selected.
    - Invoices: in Aronium they sit under Orders, not under Tax rates beside Tax returns.
12. **The GST return check "Open Orders" link goes to the unfiltered order list** (gst-returns-load.ts:105). Fix: link to the affected orders.
13. **An invalid HSN typed in a row (Legacy ProductRow, Aronium HsnCell) is not saved,** with a red note. Leaving the page then loses it with no question (gst/page.tsx:256, AroniumGstHsn.tsx:201). Minor.

## 3. Safety list

**Legacy**
- Customer page "Invoice" and "Credit note" links issue tax documents dated today, with no question and no undo (view/page.tsx:170-180).
- Address "Edit" on another address throws away the open draft without asking (contact.tsx:169).
- Unticking "Default address" is silently ignored (contact.tsx:245).
- Tag × removes and saves at once, with no undo (view/page.tsx:296). Low risk.
- "Stop showing MRP" acts at once, with no question and no undo (legacy.tsx:618).
- Pre-filled defaults: 20% in the sale tool (SaleTool.tsx:22), and the full amount owed plus the first payment type in Collect (CustomerCredit.tsx:84-96). Convenient, but one click commits them.

**Aronium**
- Typed phone, email, or address draft is lost on a customer-page tab switch, verified live (AroniumCustomerView.tsx:213).
- Address "Edit" on another address throws away the draft (contact.tsx:169).
- Unticking "Default address" is silently ignored (contact.tsx:245).
- Toolbar Save says "Nothing changed yet" while the contact has unsaved typing (AroniumCustomerView.tsx:88,160).
- The "Tax exempt" switch looks live but does nothing (AroniumCustomers.tsx:571).
- Tag × removes at once, with no undo (AroniumCustomerView.tsx:419).
- Same Collect and 20% defaults as Legacy.

**Not verified:**
- Whether Escape, pressed twice quickly in a dirty Legacy dialog, gets past the discard question (Chrome's close-watcher behaviour) (ui.tsx:392). Not tried, because a native confirm would block the tab.
- Any saving flow. Customers, messages and finance read the live database, so I traced those in code only.
- Messages live in either design.
