# Admin panel audit: making every task short and human-usable

Date: 17 Dec 2026 · Scope: everything under `/admin` · Method: each task traced in the code from the menu click to the saved result. Nothing was run against the live database, so step counts are read from the code. Items marked *(verified)* were re-checked line by line; the rest were traced by area reviewers and carry file:line evidence.

## 1. What the backend is for

Babajee's admin runs one shop, online and at the counter: the catalogue (products, options, boxes, bundles, photos, GST/HSN), stock (counts, supplier bills, average buying price), selling (online orders through to delivery, phone orders, a counter till with cash drawer and credit), customers and messages, GST-compliant invoices, credit notes and returns, the storefront's content and colours, staff roles, and analytics. It's built on Next.js with Supabase (Postgres RPCs in `supabase/migrations`).

The work it does is sound: stock movements are logged, invoices and credit notes follow GST rules, and the database refuses unsafe changes. The problems are in **how a person gets a task done**.

## 2. Why tasks are long: six root causes

Almost every long path below comes from one of these.

1. **Two complete admins.** Every screen exists twice: "Aronium-style" (the default, `components/admin/shells/*`, about 21k lines) and "Legacy" (`app/admin/**/page.tsx`, about 11k lines). They behave differently, not just look different. Some links from the default design drop you into Legacy screens with other rules, for example the menu's "Add a product" and "Full page" product editing.
2. **Copied till-software chrome.** The default design copies a desktop POS back office (Aronium). Dozens of controls are permanently disabled and only explain themselves in tooltips: Cash register, User, External document, Due date, Loyalty, Void reasons, Reset database, "120 - Stock return", and others. A few buttons are mislabelled, such as a "Help" button that opens Stock history and another that opens Sign-ins. Some steps exist only because the copied software had them, such as "Select document type" before entering a bill.
3. **Hidden state that filters things out.** Whether something appears depends on state the user can't see: stock "counted / not counted", draft / published, the box feature switched on for the group. A new product can be invisible on one screen and visible on another.
4. **Save first, then come back.** A new product can't get options or photos until it's saved and reopened. A new customer can't get a GSTIN until it's saved and reopened. A bill can't be marked paid until it's posted and reopened.
5. **New things start hidden.** New banners, menu links, pages, FAQs, collections and boxes are created switched off, so each needs a second "show" step.
6. **Links that lose their target.** Links carry `?product=…` or `?show=low`, but the default Stock screen never reads them. "Stock in" opens a bill viewer with no bill. "Ship…" leaves the list. After a receipt prints, the till doesn't come back.

## 3. Your two examples, explained *(verified)*

### "Adding stock gives a redirect and a message that the bill is not present"

The Stock screen's **Stock in** button (`AroniumStock.tsx:266`, tooltip "Enter a supplier bill") links to `/admin/inventory/purchases/bill` **without a bill id**. That page only *displays* an existing bill, so it always shows **"Bill not found. Back to Purchases"** (`AroniumPurchaseBill.tsx:113-120`). Bills are actually entered elsewhere: Purchase bills → Add → "Select document type" → OK.

### "A product I just added doesn't appear in the add-stock list"

Three things combine:

- A product created from the menu's **Add a product** (`/admin/products/new`) is saved as a **draft** (`new/page.tsx:57`). Its stock counting is **off** unless every other option in the shop already counts stock (`admin-data.ts:263`). A new option added later follows the same kind of rule (`admin-data.ts:420-425`).
- The Stock screen opens on **"Counted"** only (`AroniumStock.tsx:64, 109-110`), so an uncounted product isn't in the list. You have to know to switch to "Not counted" or "Everything".
- Every "Add or adjust stock in Inventory" link from the product editor (`AroniumProductEditor.tsx:462, 724, 825`, `ProductPage.tsx:414`), and "Open product stock" in Stock history (`AroniumStockHistory.tsx:79`), passes `?product=<id>`. The default Stock screen never reads the address (`AroniumStock.tsx` has no `useSearchParams`), so you land on the full list with the product hidden. The low-stock alert's `?show=low` is ignored the same way.

Posting stock to a product switches its counting on (`0064_gstin_fallback.sql`, admin_post_receipt). The data is fine; only the screen hides it.

### Adding a box of stock today

| # | Step |
|---|---|
| 1 | Inventory → Stock (opens on "Counted") |
| 2 | If the product is new: notice it's missing, click "Not counted" or "Everything" |
| 3 | Search or scroll, then click the product's row. Boxes aren't rows; pick the loose-piece row. |
| 4 | Find "Add or adjust" among 13 toolbar buttons. Double-clicking a counted row opens *Quick inventory* (set the count) instead. |
| 5 | In the popup, find the box option and click "+ Add stock" |
| 6 | How many |
| 7 | Price. Required even when there's no bill: the button stays disabled and the server says "Each line needs a price". |
| 8 | Price is each / total |
| 9 | GST rate |
| 10 | GST exclusive / inclusive |
| 11 | (Optional) open "From a supplier bill?": supplier, bill no., date |
| 12 | "Add N to stock" |
| 13 | "Done" to close the popup |

**Now: 10–13 actions. Could be 4:** Stock → type the product name → on the row, `+` → type quantity (price pre-filled with the last buying price, GST from the product) → Enter. A bill stays optional, under a "Bill details" link.

The supplier-bill route is longer still: Purchase bills → Add → "Select document type" dialog → OK → bill no. → supplier → find each product in a tree → quantity, price and GST per line → Post. This route demands a supplier and bill number. Without them, the only routes are "Opening stock" or the popup above.

## 4. Every elongated path

"Now" and "Could be" count the user's actions, including the menu click.

### 4.1 Inventory

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Add stock to one product | 10–13 | 4 | See section 3: hidden "Not counted", popup inside a popup, price always required | `AroniumStock.tsx:64,264-270`, `ProductStock.tsx:129` |
| Add stock to a brand-new product | 12–15 | 4 | The above, plus working out that it's under "Not counted" | `admin-data.ts:263` |
| Enter a supplier bill | 9 + 3/line | 5 + 2/line | "Select document type" dialog, product tree, fake columns (Discount, Due date, Payments tab) | `AroniumPurchases.tsx:183,383-403,540-555` |
| "Stock in" button | dead end | 1 | Opens a bill viewer with no bill: "Bill not found" | `AroniumStock.tsx:266` |
| Fix a wrong bill | void + re-enter | edit lines | "Edit" opens a read-only bill; the only fix is Delete (void) and type it all again | `AroniumPurchases.tsx:187-189` |
| Mark a bill paid | 5 | 2 | Only possible after posting, by reopening the bill | `AroniumPurchases.tsx:615, 791-798` |
| Set a count (stocktake) | 4 | 3 | OK. "Recalculate" only reloads; Print and Save as PDF are the same button | `AroniumStock.tsx:245,260-261` |
| Low-stock alert → fix it | 3+ | 1 | The toast has no link; `?show=low` is ignored | `LowStockWatch.tsx:51,58` |
| Turn on counting for all | buried | 1 | Only offered on Purchases, after an opening-stock bill exists | `AroniumPurchases.tsx:842-848` |

### 4.2 Catalogue

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Add a simple product with a photo | ~8, 2 saves | 4 | Photos blocked until saved: "Save the product first, then add its photos" | `AroniumProductEditor.tsx:631` |
| Add a product with sizes/options | 6 + 3/option, 2 saves | 3 + 2/option | Options tab hidden until saved | `AroniumProductEditor.tsx:460` |
| Add a box/pack | ~12, 2 screens | 4 | Group must have "sold in boxes" on (Categories); the box is created hidden | `AroniumProductEditor.tsx:764`, `useProductParts.ts:134` |
| Set GST | 7 | 2 | GST is forced through an HSN dialog; the slab is locked until a valid HSN is typed | `AroniumProductEditor.tsx:1041-1043` |
| Publish | 2 or blocked | 2 | List: no checks. Legacy full page: needs name, price, photo **and HSN** | `ProductPage.tsx:171-176` |
| Delete an ordered product | 3, then refused | 3 | Fails after confirming; the dialog should offer "Archive" | `AroniumProducts.tsx:261` |
| Create a category from Products | 4, 2 screens | 3 | "New group" only navigates away | `AroniumProducts.tsx:348-350` |
| Delete a category with products | dead end | 3 | "Move them to another group first (on each product)", and there's no bulk move | `AroniumProductGroups.tsx:88` |
| Import a sheet | ~7 | 3 | New products always draft; unknown category rejects the row; stock ignored on uncounted products | `product-import-run.ts:55`, `product-import.ts:188,324` |
| Create a collection | 4 + N | 3 + N | Created off the shop; products can't be added from the product editor | `AroniumCollections.tsx:106` |
| Approve reviews | 2 each | 1 / all | No inline or bulk approve | n/a |

**Four ways to create a product, each with a different result** (draft or live, counting on or off): the Aronium slide-in, menu "Add a product" (Legacy page, draft), "Edit in table" blank row, and Import (draft). There should be one.

### 4.3 Orders and the till

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Cancel a paid order | 4, then refused *(verified)* | 3 | "Cancel order" is offered on paid/packed orders, but paying issues the invoice and the database then refuses: "Invoice X is issued, so this order can't be cancelled…" | `order-status.ts:72-81`, `0051:455-458` |
| Edit a paid order | impossible | n/a | "Edit" shows on paid orders but is always greyed out (invoice issued) | `AroniumOrderDoc.tsx:229` |
| Ship an order | 4, leaves the list | 3 | "Ship…" jumps to the order page | `AroniumOrders.tsx:123` |
| Add or fix tracking after shipping | ~7, rewrites history | 3 | No edit. Step back to Packed (wipes the courier), then ship again. | `Steps.tsx:100` |
| Counter sale, exact cash | 6 (+2 first sale of the day) | 4 | Auto-print leaves the till for a receipt page with no way back; the closed cash drawer blocks the first sale | `Till.tsx:331-333`, `receipt/page.tsx:58-61` |
| Counter sale, card/UPI | 4 after items | 2 | Pre-filled amount isn't counted until "+ Add payment" is pressed | `Till.tsx:889-895,983` |
| Sale on credit | 8 after items + a setting | 4 | Off by default; the customer must already exist and can't be created from the till | `Till.tsx:162` |
| Exchange at the counter | refund + new sale | 1 flow | No exchange; two refund engines with different behaviour | `TillMore.tsx:69` |
| Phone order | 7+ | 5 | "Walk-in customer" placeholder but a full address is required; "Save as paid" records no payment method | `AroniumNewSale.tsx:156,221,422` |
| Customer request | 5 | 3 | Accept/Decline only inside the order; Accept disabled on unpaid orders | `AroniumOrderDoc.tsx:316,368` |
| Log a contact (phone/walk-in order) | 3, then refused | hidden | "This order has no customer account to log against." | `PaymentForms.tsx:110` |
| Till: unpriced product | dead end | 2 | "set one with Price", but Price is disabled when discounts are off | `Till.tsx:176,453` |
| Packing slip / address label | not built | 2 | Print only does invoices and credit notes | `orders/print/page.tsx:43` |
| Find an old order | not possible | 1 | The list silently stops at 1000 orders | `orders/admin.ts:7` |

**Why a product is missing from a picker.** The till hides only archived products and loads them once (no refresh). New order hides nothing but fails at Save on stock or price. Legacy pickers search names only, show 8 results and cache the catalogue for the whole session. Each picker uses different rules.

### 4.4 Customers, messages and finance

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Find a customer by phone | 3 | 1 | Search looks in one field picked in a dropdown (default Name) | `AroniumCustomers.tsx:44,84-91` |
| Open a customer | 3 | 1 | Double-click opens a side panel; the page is a link inside it | `AroniumCustomers.tsx:238,461` |
| Add a business customer | ~9 | 3 | GSTIN disabled on create; panel closes and the customer disappears from view | `AroniumCustomers.tsx:293-297,406` |
| Add a customer's address | silent loss | 1 | City/state/pincode dropped unless the street is filled | `0027:47`, `AroniumCustomers.tsx:375` |
| **Edit phone, email or address** | **impossible** | 2 | Read-only in both designs; no database function for it | `customers.ts:200` |
| Collect money owed | ~8 | 3 | Must go to the till → ≡ → Credit payments → find the customer again; drawer must be open | `CustomerCredit.tsx:50`, `0086:446` |
| Reply to a message | 4 | 2 | Reply happens in email; "Mark replied" is a separate step; messages don't show on the customer's page | `AroniumMessages.tsx:111-113` |
| Set GST/HSN for products | 2 each, no feedback | 2 | Saves silently; invalid HSN silently not saved; "Default (18%)" always counted as missing | `AroniumGstHsn.tsx:50,60-67,174` |
| Find an invoice | scan a month | 1 | No search by number or customer | `AroniumInvoices.tsx:96-101` |
| Issue missing invoices | dead end | 1 | Banner says to open each order; no list, no button; count ignores the period | `AroniumInvoices.tsx:107-109` |
| Issue a credit note | ~5, other area | 2 | Only by refunding from the order | `0051:268-295` |
| File a GST return | 3 | 1 | Defaults to *this* month; warnings appear after download, without links | `AroniumTaxReturns.tsx:56,68-69` |
| Run a "20% off" sale | ~12, 2 screens | 4 | "Promotion" only sets the struck-through MRP; the price is lowered separately in Price lists | `AroniumPromotions.tsx:17-22` |
| Edit payment methods | 3 places | 1 | Payment types screen, Shop settings text list, till override | `settings/page.tsx:168`, `CounterSettings.tsx:25` |

### 4.5 Getting around, storefront and settings

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Know what needs doing today | not shown | 0 | Default home is charts only (no links); Legacy's to-do list isn't used | `AroniumDashboard.tsx`, `app/admin/page.tsx:73-85` |
| Find any page | 2–4 + icon guessing | type + Enter | Menu opens collapsed as 19 unlabelled icons; search isn't shown in the default design | `AroniumShell.tsx:30-34`, `shells.css:8-12` |
| Change a banner | 7 | 4 | Created hidden; uploaded picture needs another Save | `AroniumBanners.tsx:58,195` |
| Edit an FAQ | 5 | 3 | Sub-tab, double-click, markdown | `AroniumPages.tsx:28,36` |
| Add a menu link | 7 | 4 | Created hidden | `AroniumMenus.tsx:49` |
| Add a staff member | 4–12 | 4 | 1–9 "access level" stepper (only 5 values mean anything); the "must have signed up" rule only shows after Save | `AroniumUsers.tsx:25,240` |
| Shipping settings | 5 | 4 | "My company" opens on a duplicate "Company data" form; dead tabs (Void reasons, My logo, Reset database) | `AroniumCompany.tsx:199-273` |
| Sign in to the admin | 3+ | 2 | "Go to your account" has no return link; the owner lands on /account | `RequireAdmin.tsx:27-33` |

Menu names are the till software's, not the shop's: Documents = Orders, Product groups = Categories, My company = Store settings, Users & security = Team.

## 5. UI/UX pain points (seen in the running admin)

Checked in Chrome against the dev server in sample-data mode (`?demo=1`), default design, 1440px wide and phone width (390px). Measurements were taken from the page. Screenshots in the HTML version of this report sit under the sections they illustrate.

### 5.1 You can't see what state things are in
- **Selected and unselected look the same.** In the Add stock form, "each / total" and "Exclusive / Inclusive" show no difference between the chosen option and the other one: identical colour, no border, no fill (`stk-seg` buttons; `aria-pressed` is set but nothing is drawn). You can't tell whether the price is per piece or for the lot, or whether GST is inside it. The rule is written for the Legacy look (`stock/stock.css`) and doesn't apply inside the default design.
- **On/off switches** (Negative quantity, Zero quantity, Active products…) are small grey blocks whose on state is hard to tell from off.
- **Three coloured number boxes** (red 0 / blue 0 / green 183) on Stock have no labels. Their meaning (below zero / none left / in stock) is only in a hover tooltip.
- **"Active" column mixes ✓ and the word "Draft"**, and products can show ✓ Active with an empty Price.

### 5.2 Buttons that are off without saying why
- Stock's toolbar has 13 buttons and 5 are greyed out until you click a row. Nothing tells you to pick a row first. Products has 20 buttons, 9 greyed out. In total there are about 87 permanently or conditionally disabled controls in the default design's screens.
- "Add 24 to stock" stays disabled until a price is typed, with no message and no tooltip. The rule ("needs a price") is never shown.
- New product: the **Name box is red before you've typed anything**, so the error shows up early on an empty form, while the real requirements are never stated.
- 249 hover tooltips carry information that should be on screen. Tooltips don't exist on a phone or tablet.

### 5.3 The important thing isn't where you look
- **Price is not on the New product's first screen**; it's under a second tab, "Price & tax". The first tab shows greyed-out fields instead (Unit of measurement, Default quantity, Age restriction).
- **Add stock is three layers deep**: select a row → "Add or adjust" → a popup with two text-styled options ("+ Add stock", "Stock adjustment") that don't look like buttons → the form.
- **Home shows nothing to act on.** On today's date, 4 of 6 tiles say "No data to display" and one is a huge "0". Orders waiting, requests and low stock appear only as small badges in the menu.
- **"Stop counting" sits between "Suppliers" and "Buying price"**, styled the same as harmless buttons, though it changes how checkout limits sales.

### 5.4 Readability and contrast
- **White on the accent blue (#1BA1E2) is 2.9:1**, below the 4.5:1 minimum for text. That blue marks the selected item everywhere: menu, tabs, the Counted/Not counted switch, the category tree, the primary button.
- Greyed-out labels: 3.7:1.
- Selected table row: white text on the same blue (2.9:1).
- Numbers are written several ways on one screen: "671.13K", "4,19,550.00" (no ₹), "₹4,271.19", "₹5,040".
- Columns that are always empty for most rows (Code, Cost price, Cost, Cost incl. tax on Stock; Barcode, Tax on Products) take up width and make the useful columns harder to scan.

### 5.5 Small targets, mouse-only habits
- 46 of 79 clickable things on Stock are under 32px tall and 37 are under 24px (24px is the WCAG minimum; 44px is the comfortable touch size). Most of these are toolbar icons, tree rows and table rows.
- 32 places rely on **double-click** to open or edit. That can't be discovered, and on a tablet it doesn't work.
- Right-click context menus duplicate toolbar actions, and some actions are found mainly there.
- The menu can be folded into unlabelled icons. When folded, the names are hover-only.

### 5.6 Phone and tablet
- **Tables don't fit.** At 390px, Stock's table is 1,200px wide, Orders 1,105px and Products 1,093px, so each needs about three screens of sideways scrolling.
- **Products on a phone is all toolbar.** The first screen is 20 buttons and the category tree; the product list starts below the fold. The tab row is cut off ("Product grou…").
- **Text boxes use 15px text**, so iPhones zoom the page in each time you tap a field.
- On a wide screen the content stops at about 1,000px and leaves the right third empty. The product side-panel opens far to the right with a gap between it and the list.

### 5.7 Language and labels
- The till software's words, not the shop's: Documents (= Orders), Product groups (= Categories), "100 - Purchase", "External document" (= bill number), Quick inventory, Recalculate stock quantities, Mov. avg. price, My company, Users & security.
- Mislabelled buttons: "Help" on Stock opens Stock history; "Help" on Customers opens Sign-ins; "Learn more" in the product editor opens the Stock screen.
- A "Stock in" button that leads to "Bill not found", and an error tab literally labelled "Not found".

### 5.8 What a fixed screen should do (the pattern for every page)
1. **One clear primary action per screen**, drawn as the only filled button ("+ Add stock", "+ New product", "Ship"). Everything else is secondary.
2. **Actions on the row, not in a toolbar that needs a selection first.** A row shows its own `+ Stock`, `Edit`, `⋯` buttons; a single click opens it; no double-click.
3. **Hide what doesn't work.** No disabled-forever controls, no tooltip-only explanations. When a button can't be used, say why in words next to it.
4. **Show state in the control itself.** A filled chip for the chosen option, a labelled switch ("Counting: On").
5. **Most important fields first.** Product: Name, Price, Category, Photo, all on screen one. Stock: product, quantity, price pre-filled.
6. **Contrast at least 4.5:1**: darken the accent to about #0B6FA8 for white text, or use dark text on the current blue.
7. **Phone layout:** rows become cards (name, stock, price, one action), the toolbar collapses into one "Actions" menu, inputs use 16px text, targets are at least 44px.
8. **Shop words throughout** (Orders, Categories, Bill no., Store settings, Team) and one money format (₹ with Indian grouping).

## 6. What to fix, in order

**A. Dead ends and errors (small changes, biggest relief)**
1. Stock: open on "Everything", read `?product=` and `?show=`, and point "Stock in" at the bill entry form.
2. One way to create a product: counting **on** from 0, one starting status; the menu's "Add a product" opens the same editor.
3. On invoiced orders, replace Cancel with "Cancel & refund", and hide Edit and "back to unpaid".
4. Let staff edit a customer's phone, email and address; stop dropping partial addresses.
5. Low-stock toast links to the low list; the dashboard gets the to-do list (to pack, unpaid, requests, low stock).
6. Remove or hide every permanently disabled control and dead tab, and fix mislabelled buttons.
7. Make chosen options visible (each/total, incl./excl. GST, switches), say why a button is off, and raise the accent-blue contrast to 4.5:1.

**B. Shorten the everyday paths**
8. Add stock in one line on the Stock grid (quantity → Enter; price and GST pre-filled; bill optional).
9. Bills: skip "Select document type", don't require supplier/bill no. for a plain stock-in, allow editing a posted bill's lines.
10. New product: options, photos and GST slab on the first screen; boxes on any product, created visible.
11. Till: stay on the till when printing, count the pre-filled payment, open the drawer inline, create a customer from the till, add an exchange.
12. Ship from the list, edit tracking, Accept/Decline requests from the list.
13. New banners, links, pages, collections: visible on create (or a "Publish" tick in the form).
14. One search box that searches everything, in every design; a labelled menu in shop words.

**C. Structural**
15. Choose **one** admin design and delete the other. This removes about half the admin code and every "it works differently over there" problem. If both must stay, move behaviour into shared components so the designs differ only in looks.
