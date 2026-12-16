# Legacy admin audit: making every task short and human-usable

The same audit as the Aronium report, run on the Legacy design: every task traced from the menu click to the saved result, steps counted, and each step asked "why is this needed?". Legacy was audited on its own first; the Aronium report was only read afterwards, for the comparison. Checked in the code and in the running admin (Chrome, `?look=current&demo=1`).

## 1. What Legacy is

Legacy is the first admin design (`"current"` in `src/lib/admin-style.ts`). It is a labelled menu tree that is always open, a home screen that lists what needs doing, and pages shaped around one job each (To pack, Ready to dispatch, Customer requests). It uses the shop's own words: Orders, Stock, Purchase bills, Team.

A lot of the admin is **shared** between the two designs, so it behaves the same whichever design is picked:

- The till (`/admin/counter`) is Aronium's till for everyone (`counter/page.tsx`, `Till.tsx:21`).
- Add a product (`products/new`) and the full product page (`products/edit`) have no design switch.
- The "Add or adjust" stock dialog (`ProductStock.tsx`), Customer credit, the import planner and every database rule are shared.
- Payment types, Tax rates, Price lists, Promotions and Countries have **no Legacy version**: they always draw the Aronium screen (`payment-types/page.tsx:8` and the other four).

## 2. Why tasks are still long in Legacy: six root causes

1. **Things are created hidden, often without saying so.** New products start as drafts, boxes as "not sold", collections, FAQs, menu links and banners as off. FAQs and menu links give no message at all (`pages/page.tsx:237`, `menus/page.tsx:31`).
2. **Stock counting starts off.** A new product only counts stock if nothing else in the shop is uncounted (`admin-data.ts:263`), and the Stock page opens on "Counted" (`stock/page.tsx:45`), so new products are one filter away.
3. **Three ways to edit a product, each saving differently.** The card panel saves as you go, the table saves when you leave a cell, the full page waits for Save (`ProductEditor.tsx:84-88`, `ProductTable.tsx:317`, `ProductPage.tsx:517`). Publishing has three different rules for the same reason.
4. **Database rules the screen doesn't know about.** "Cancel order" is offered on paid orders and then refused; Delete is offered on ordered products and then refused; Edit simply vanishes on paid orders.
5. **Screens that aren't in the menu.** Payment types, Tax rates, Price lists, Promotions and Countries can only be reached by typing the address, and the Counter sales tab has no desktop menu entry.
6. **Deletes that don't ask, and edits that are lost without warning.** FAQs, menu links and homepage sections delete on one tap; Storefront and Settings drop typed changes when you click away.

## 3. Your two examples, in Legacy *(verified in Chrome)*

### "Adding stock gives a redirect and a message that the bill is not present"

**Doesn't happen in Legacy.** The Legacy Stock page has no "Stock in" button: each row has its own "Add or adjust" button that opens the add-stock dialog on the spot, and the header button goes to the Purchase bills *list*, not an empty bill viewer. Nothing in the Legacy menu links to the bill viewer without a bill.

### "A product I just added doesn't appear in the add-stock list"

**Half fixed in Legacy.**

- From the product's own page, "Add or adjust in Inventory" opens Stock focused on that product: `?product=` is honoured, the filter switches to "Everything" and a "Show all" link appears (`stock/page.tsx:45,51,180-183`). Aronium ignores this link.
- From the menu, Inventory › Stock still opens on "Counted", and the new product is usually not counted (root cause 2), so it is hidden under "Not counted".
- Turning counting on is one toggle in the row (`stock/page.tsx:262`), with Undo.

### Adding a box of stock in Legacy

| # | Step |
|---|---|
| 1 | Inventory › Stock (opens on "Counted") |
| 2 | If the product is new: click "Not counted" or "Everything" |
| 3 | Search or scroll to the loose-piece row (boxes aren't rows) |
| 4 | "Add or adjust" in that row: one plain button, not one of 13 toolbar buttons |
| 5 | In the popup, find the box option and click "+ Add stock" |
| 6 | How many |
| 7 | Price: still required, "Add 24 to stock" stays greyed out until it is filled |
| 8 | Price is each / total |
| 9 | GST rate |
| 10 | Exclusive / Inclusive |
| 11 | "Add N to stock" |
| 12 | "Done" |

**10–12 steps, against Aronium's 10–13.** Legacy saves the toolbar hunt and the double-click trap, but the dialog is the same shared component with the same required price. It could be **4**: Stock › row › how many › Add.

## 4. Every elongated path

"Now" counts every click, required field and confirmation from the menu. "Could be" is the count after the fixes in section 6.

### 4.1 Inventory

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Add stock to one counted product | 6 | 3 | Row button, but a price is always required, even with no bill | `stock/page.tsx:266`, `ProductStock.tsx:129` |
| Add stock to a brand-new product | 8–9 | 3 | From the menu it's under "Not counted"; from the product page the link works | `stock/page.tsx:45`, `admin-data.ts:263` |
| Add a box of stock | 10–12 | 4 | Section 3 | `ProductStock.tsx` |
| Enter a supplier bill | 6 + 2/line | 5 + 2/line | Opens straight on the form; supplier and bill no. are required; type a product name to add a line; Post shows the total | `purchases/page.tsx:107,255-335`, `LineEditor.tsx:52-64` |
| Bill already posted | 1 extra | 1 | Good: "Bill N from X is already posted. These lines will be added to it." with Add to it / Don't post | `purchases/page.tsx:316-327` |
| Opening stock | 4 + 2/line | same | Good: its own button, no supplier or bill number | `purchases/page.tsx:110,261` |
| Start or stop counting | 1 | 1 | Good: toggle in the row, Undo on the message, a plain question before stopping | `stock/page.tsx:120-131,307-315` |
| Set a buying price | 3 | 3 | Good: "Set buying price" in the row | `stock/page.tsx:269` |
| Low stock → fix it | 1 from home | 1 | Home lists "N tracked options running low" as a link; the pop-up alert still has no link | `app/admin/page.tsx:76-86`, `LowStockWatch.tsx:52` |

### 4.2 Catalogue

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Add a simple product with a photo, live | 10, 1 save | 5 | 3-field form (name, type, optional price) → full page as a draft → photo → **HSN** → Active → Save. Going Active needs a photo and an HSN code | `new/page.tsx:57,65`, `ProductPage.tsx:172-177` |
| Same, the quick way | 6 | 6 | The Products table adds a row inline and can go live with no photo or HSN check, but it's behind a Table toggle | `ProductTable.tsx:362-438` |
| Add a product with options | 7 + 3/option | 4 + 2/option | Rename "Default" after adding the second option | `ProductPage.tsx:338-350` |
| Add a box/pack | ~12, 3 screens | 4 | The type must have "Comes in boxes" on (Categories); box sizes are a fold under the options; the box is created hidden | `useProductParts.ts:112,135`, `Boxes.tsx:77,214` |
| Set a price | 3 | 3 | Good: click the price on the card, type, Enter | `ProductEditor.tsx:55-82` |
| Set GST / HSN | 3 / 5 | 3 / 3 | The slab is one tap; HSN only on the full page (a panel HSN field exists but isn't used) | `Pricing.tsx:109,504`, `ProductEditor.tsx:300` |
| Publish | 3 unchecked or 2 checked | 3, one rule | Card, table and bulk skip the photo/HSN rule; only the full page enforces it. Labels differ: Active, On the shop, Make Active | `ProductPage.tsx:193`, `ProductBasics.tsx:18` |
| Delete an ordered product | 3, then refused | 3 | "X has been ordered, so it stays. Hide it instead." There is no "Hide" control; a bulk delete stops at the first refusal | `products/page.tsx:215-226` |
| Create a category | 3 | 3 | Good: "+" in the category bar on Products, stays on the page | `AdminCategoryBar.tsx:93` |
| Delete a category with products | dead end | 3 | "Move them to another type first (on each product)"; the count includes hidden archived products | `categories/page.tsx:144,224-226` |
| Import a sheet | ~8 | 4 | Good preview; new products always come in as drafts | `product-import-run.ts:55` |
| Create a collection | 5 + 2/product | 3 + 2/product | Created off the shop (it says so); products can't be added from the product page | `collections/page.tsx:87` |
| Approve reviews | 1 each | 1 for all | Inline Publish; no "Publish all" | `reviews/page.tsx:123` |

### 4.3 Orders and the till

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Record a payment | 3 | 3 | Good: "Mark paid" on the Payment pending row | `orders/page.tsx:102` |
| Pack / deliver in bulk | 2 + N | 2 + N | Good: tick and "Mark N as packed". No bulk ship; bulk also moves orders with an open customer request | `list.tsx:34`, `orders/page.tsx:121,310` |
| Ship an order | 5–6 | 3 | "Ship…" opens the order; "← Orders" comes back to All, not the tab you were on | `order/view:91,236` |
| Add or fix tracking | ~7, wipes the courier | 3 | No edit: move back to Packed, ship again | `Steps.tsx:100` |
| Cancel a paid order | 8, refused first | 4 | "Cancel order" is offered, then refused (invoice issued); the refund that follows has restock **off** | `order-status.ts:72-81`, `0051:458`, `OrderForms.tsx:65` |
| Edit a paid order | impossible, no reason | n/a | The button disappears without a word | `orders/view:183` |
| Customer request | 4 | 3 | Good: own tab with a count, "Review" on the row, "Accept and refund" preset | `nav-data.tsx:35` |
| Phone order | 6 (existing customer) | 4–5 | Full address required even for pickup; "Payment already received" records no method; drafts and archived products are offered | `new/page.tsx:133,181`, `OrderForms.tsx:251-253` |
| Counter sale, exact cash | 5 (+3 first sale) | 3 | Shared till: drawer must be open; auto-print leaves the till | `0086:217`, `Till.tsx:351` |
| Card sale | not possible out of the box | 1 | Default methods are UPI, Bank transfer, Cash | `0056:31` |
| Sale on credit | ~8 after items | 4 | Off by default; can't create a customer from the till | `Till.tsx:162` |
| Print invoices in bulk | only from 2 tabs | any tab | Ticks exist only on To pack and On the way | `orders/page.tsx:162,212` |
| Packing slip / label | not built | 2 | Print does invoices and credit notes only | `print/page.tsx:43` |
| Find an old order | 1000 cap | 1 | The list stops at the newest 1000; Counter sales tab has no desktop menu entry | `orders/admin.ts:7`, `nav-data.tsx:29-41` |

### 4.4 Customers, messages and finance

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Find a customer by name or phone | 2 | 2 | Good: one box searches name, email, phone, city and tag | `customers/page.tsx:51-59,147` |
| Open a customer | 1 | 1 | Good: the row opens the page | `customers/page.tsx:183` |
| Add a business customer | ~8 | 4 | No business/GSTIN fields on Add; set them on the customer page afterwards | `customers/page.tsx:262`, `view/page.tsx:385-421` |
| Add an address | silent loss | 1 | Only when creating; city, state and pincode are dropped if the street is empty | `customers/page.tsx:283`, `0027:143` |
| **Edit phone, email or address** | **impossible** | 2 | Read-only; the database function has no fields for them | `0066:93-100` |
| Delete a group | 1, no question | 2 | Deletes without asking | `groups.tsx:128` |
| Collect money owed | ~8 | 3 | Through the till; pick the customer again | `CustomerCredit.tsx:50`, `TillMore.tsx:258` |
| Reply to a message | 4 | 2 | No count in the menu; the staff note can be overwritten by Mark replied | `support/page.tsx:39,106-121` |
| Set GST/HSN | 2 per product, no feedback | 2 | Bad HSN silently not saved; good per-category fill | `gst/page.tsx:174-216` |
| Issue missing invoices | dead end | 1 | Banner says open each order; no list, no button | `invoices/page.tsx:56-58` |
| GST return / Tally | 4 | 2 | Starts on this month; warnings appear after download | `returns/page.tsx:212,257` |
| Add a payment method | 4, blocked by bank checks | 1 | Saving the tab also validates IFSC/UPI | `settings/page.tsx:169-173` |
| Run a "20% off" sale | ~5 × each product | 4 | No percent tool; Price lists and Promotions aren't in the Legacy menu | `nav-data.tsx:23-123` |

### 4.5 Getting around, storefront and settings

| Task | Now | Could be | What makes it long | Evidence |
|---|---|---|---|---|
| Know what needs doing today | 0 | 0 | Good: "7 things need you" and a Pending actions list, each a link | `app/admin/page.tsx:76-110` |
| Find any page | 1 | 1 | Good: labelled tree, always open. Search misses ~10 pages ("stock" finds Purchase bills; "banner", "faq", "menu" find nothing) | `AdminSearch.tsx:17-36` |
| Add a banner | 8 | 5 | Added at the bottom; picture needs another Save; created off (it says so) | `banners/page.tsx:37,126` |
| Add an FAQ | 7 | 4 | Created hidden with no message; clear "New question?" first; × deletes at once | `pages/page.tsx:237,296` |
| Add a menu link | 6 | 4 | Created hidden with no message; type the address by hand; × deletes at once | `menus/page.tsx:31,106,117` |
| Add a staff member | 4 | 4 | Good: the sign-up rule is shown first. The role drop-down on a row changes it instantly | `team/page.tsx:145,186` |
| Shipping settings | 4 | 3 | "Save delivery and couriers" doesn't save couriers: 3 Save buttons on one tab | `settings/page.tsx:500,561,627` |
| Run a report | 4 | 3 | 33 report buttons in one block; the chosen report isn't in the address | `reports/page.tsx:21` |
| Sign in | dead end | 2 | Shared: "Go to your account" with no way back | `RequireAdmin.tsx:26-35` |

## 5. UI/UX pain points (seen in the running admin)

### 5.1 What Legacy does well

- **Home says what to do.** "Good morning · 7 things need you: 3 customer requests, 1 to pack, 2 to ship, 1 low on stock", then a Pending actions list where every line is a link.
- **Every page is named in the menu**, with live counts next to To pack, Ready to dispatch, On the way and Customer requests.
- **Contrast is fine.** Body text 19:1, muted text and headings 5.1:1, buttons 19:1 (Stock page, measured). No disabled-button walls: 0 disabled buttons on Stock, against Aronium's 5 of 13.
- **Phones work.** At 390px the Stock, Orders and Products pages fit (no sideways scroll): tables turn into stacked cards (`admin.css:383-410`). Aronium's tables are 1,093–1,200px wide at the same width.
- **One action per row, in words.** "Add or adjust", "Set buying price", "Mark paid", "Review", not icons or double-clicks. 1 tooltip on the Stock page, against Aronium's dependence on tooltips.

### 5.2 Small targets

On the Stock page, 788 of 799 clickable things are under 32px tall and 409 are under 24px: menu links, row buttons and chips. The ↑ ↓ × buttons on Storefront are 28px, with a delete-at-once × next to ↓ (`admin.css:3294`).

### 5.3 Deletes and lost work

- × on FAQs, menu links and homepage sections deletes with no question and no undo, though the help guide promises Undo (`legacy-data.ts:523`).
- Storefront and Settings don't warn before you leave with unsaved typing (`kit.tsx:38-45` isn't used there).
- A Settings mistake shows at the top of the page while the Save bar is at the bottom (`settings/page.tsx:199,222`).

### 5.4 Same thing, different words

"Type" and "Category"; "Active", "On the shop" and "Make Active"; "Drafts" in the menu but `need=hidden` in the address; "Profit and GST" under Finance opens Analytics. "Current" in a Storefront help line means the painted walk-in design, while "current" is also Legacy's own internal name.

### 5.5 The add-stock dialog (shared)

The same dialog as Aronium: "+ Add stock" and "Stock adjustment" look like plain text, not buttons; "Add 24 to stock" stays greyed out without saying a price is missing; "each / total" and "Exclusive / Inclusive" barely show which is chosen.

### 5.6 Phone details

The menu becomes a sideways strip of sections with the scrollbar hidden, so nothing says more sections are off-screen (`admin.css:33-44`). The search box uses 15.2px text, so iPhones zoom in when it is tapped. Back links marked `adm-only-narrow` are hidden at every width (`admin.css:3818`).

## 6. What to fix in Legacy, in order

**Dead ends and traps**

1. [ ] "Cancel order" on paid orders: offer "Refund" instead, with restock on (shared, `order-status.ts:72-81`, `OrderForms.tsx:65`).
2. [ ] Edit phone, email and address on the customer page (new database function).
3. [ ] Keep city, state and pincode when the street is empty (`0027:143`).
4. [ ] "Issue all N missing invoices" button, and a count that respects the chosen period.
5. [ ] Delete a category with products: "Move N products to…" in the dialog.
6. [ ] Delete an ordered product: offer Archive in the same dialog; don't stop a bulk delete at the first refusal.
7. [ ] Put Payment types, Tax rates, Price lists, Promotions, Countries and Counter sales in the Legacy menu, each with a Legacy-styled page.

**Shorter paths**

8. [ ] New products count stock from the start, and Stock opens on "Everything".
9. [ ] Add stock without a price when there's no bill (keep the price for bills).
10. [ ] Boxes: add box sizes from the product without the category switch, and make new boxes sellable.
11. [ ] One publish rule everywhere, and say what's missing.
12. [ ] New FAQs, menu links, banners and collections: "Save and show", or say plainly that they're hidden.
13. [ ] Ship from the list and keep the tab; edit tracking without un-shipping; bulk ship.
14. [ ] Search finds every page (Stock, Banners, FAQs, Menus, Invoices, Counter).

**Safety and clarity**

15. [ ] Ask before deleting FAQs, menu links, homepage sections and groups; ask before a role change.
16. [ ] Warn before leaving Storefront and Settings with unsaved changes; show Settings errors next to the Save bar.
17. [ ] One name per thing (Category, On the shop); fix "Save delivery and couriers"; show the add-stock price rule in words.
18. [ ] Bigger touch targets (32px rows, 44px on phones) and 16px inputs on phones.
