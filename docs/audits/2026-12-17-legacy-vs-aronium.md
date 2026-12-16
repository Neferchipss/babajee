# Legacy vs Aronium: where each admin design stands

An honest side-by-side of the two admin designs, task by task, from the two audits of 17 December 2026 (`2026-12-17-admin-simplification-audit.md` for Aronium, `2026-12-17-legacy-admin-audit.md` for Legacy). Step counts start at the menu click and end at the saved result.

## 1. The short answer

**Legacy is the better design for running the shop day to day.** In the tasks people do most (finding things, knowing what needs doing, adding stock, adding products, packing orders, finding and opening customers, reading the screen on a phone) it is shorter, plainer and has fewer dead ends. Its two examples from the first audit, the "bill not found" dead end and the stock link that ignores the product, don't happen in Legacy.

**Aronium wins in a few specific places:** the pricing and management screens are in its menu (Legacy users can't find them), shipping doesn't lose your tab, and the GST return is one click closer.

**Most of the worst problems are the same in both**, because they live in shared code and database rules: cancelling or editing a paid order, editing a customer's phone or address, the missing-invoices dead end, the till, the required price on add-stock, and boxes created hidden. Picking a design doesn't fix those; fixing them fixes both.

## 2. Scorecard by area

| Area | Tasks compared | Legacy better | Aronium better | Same | Verdict |
|---|---|---|---|---|---|
| Getting around (home, menu, search, phone) | 6 | 5 | 0 | 1 | **Legacy**, clearly |
| Inventory | 8 | 5 | 0 | 3 | **Legacy** |
| Catalogue | 13 | 6 | 1 | 6 | **Legacy** |
| Orders | 12 | 3 | 2 | 7 | **Legacy, slightly** |
| Till | 4 | 0 | 0 | 4 | **Same**: it's one shared till |
| Customers and messages | 7 | 3 | 0 | 4 | **Legacy** |
| Finance and pricing | 5 | 0 | 3 | 2 | **Aronium** |
| Storefront and settings | 7 | 4 | 1 | 2 | **Legacy** (but see safety, section 5) |
| **Total** | **62** | **26** | **7** | **29** | **Legacy** |

## 3. Task by task

### 3.1 Getting around

| Task | Legacy | Aronium | Better | Why |
|---|---|---|---|---|
| Know what needs doing today | 0: home lists it, with links | not shown: charts only | **Legacy** | "7 things need you" and a Pending actions list vs four "No data" tiles |
| Find any page | 1: labelled tree, always open | 2–4: 19 unlabelled icons, no search | **Legacy** | Words beat icons; Legacy's search still misses ~10 pages |
| Waiting orders | count beside each order tab | a badge on the menu | **Legacy** | Counts per job: To pack 1, Ready to dispatch 2 |
| Phone (390px) | fits: tables become cards | tables 1,093–1,200px wide | **Legacy** | No sideways scrolling |
| Words | shop words: Orders, Stock, Team | till words: Documents, Users & security | **Legacy** | |
| Sign in | dead end | dead end | Same | Shared component |

### 3.2 Inventory

| Task | Legacy | Aronium | Better | Why |
|---|---|---|---|---|
| "Stock in" | no such button | dead end: "Bill not found" | **Legacy** | Legacy only links to the bills list |
| Add stock to a counted product | 6 | 10–13 | **Legacy** | Row button vs toolbar hunt and double-click trap |
| New product in Stock, via its link | works | ignored | **Legacy** | Legacy honours `?product=` |
| New product in Stock, via the menu | hidden under Not counted | hidden under Not counted | Same | Both open on "Counted" |
| Add a box of stock | 10–12 | 10–13 | Same | Same shared dialog and required price |
| Enter a supplier bill | 6 + 2/line | 9 + 3/line | **Legacy** | No "Select document type" step, no fake columns |
| Start or stop counting | 1, row toggle, Undo | toolbar button | **Legacy** | |
| Low stock → fix it | 1 from home | 3+ | Same pop-up | Legacy's home link helps; the pop-up has no link in either |

### 3.3 Catalogue

| Task | Legacy | Aronium | Better | Why |
|---|---|---|---|---|
| Simple product with a photo | 10, 1 save | ~8, 2 saves | **Legacy** | No "save, then reopen" before photos; Aronium is fewer clicks but blocks photos |
| Product with options | 7 + 3/option | 6 + 3/option, tab hidden until saved | **Legacy** | Nothing hidden |
| Box/pack | ~12, 3 screens | ~12, 2 screens | Same | Category switch, box created hidden |
| Set GST | 3 (slab) / 5 (HSN) | 7, slab locked behind HSN | **Legacy** | |
| Publish | rules differ by route | rules differ by route | Same | Shared gate |
| Delete an ordered product | 3, then refused | 3, then refused | Same | |
| Create a category | 3, stay on Products | 4, 2 screens | **Legacy** | |
| Delete a category with products | dead end | dead end | Same | |
| Import | ~8 | ~7 | Same | Shared planner |
| Collection | 5 + 2N | 4 + N | **Aronium** | Slightly fewer per product |
| Reviews | 1 each | 2 each | **Legacy** | Inline Publish |
| Set a price | 3 | 3 | Same | |
| Bulk edit | spreadsheet table (behind a toggle) | not measured | **Legacy** | Real bulk editing for name, price, category, status |

### 3.4 Orders and the till

| Task | Legacy | Aronium | Better | Why |
|---|---|---|---|---|
| Customer request | 4 | 5 | **Legacy** | Own tab with count; Review on the row |
| Phone order | 6 | 7+ | **Legacy** | No "Walk-in customer" placeholder fighting the address rule |
| Record a payment | 3 | not measured | **Legacy** | "Mark paid" on the row |
| Ship an order | 5–6, loses the tab | 4 | **Aronium** | |
| Find an old order | 1000 cap, Counter sales hidden on desktop | 1000 cap | **Aronium** | |
| Cancel a paid order | refused | refused | Same | Shared rule; Legacy's follow-up refund has restock off |
| Edit a paid order | button vanishes | button greyed | Same | Neither says why |
| Fix tracking | ~7 | ~7 | Same | |
| Packing slip | not built | not built | Same | |
| Till unpriced item | dead end | dead end | Same | |
| Log a contact on a phone order | refused | refused | Same | |
| Pack / deliver in bulk | 2 + N | not measured | Same | Neither has bulk ship |
| Counter sale (cash, card, credit, exchange) | 5 / 1–4 / ~8 / 2 flows | 6 / 4 / 8 / 2 flows | Same | One shared till |

### 3.5 Customers, finance and pricing

| Task | Legacy | Aronium | Better | Why |
|---|---|---|---|---|
| Find by phone | 2 | 3 | **Legacy** | One box searches every field |
| Open a customer | 1 | 3 | **Legacy** | Row opens the page, no side panel |
| Add a business customer | ~8 | ~9 | **Legacy** | Lands on the new customer's page |
| Add an address | silent loss | silent loss | Same | Database rule |
| Edit phone, email, address | impossible | impossible | Same | Database rule |
| Collect money owed | ~8 | ~8 | Same | Shared till path |
| Reply to a message | 4 | 4 | Same | |
| Set GST/HSN | 2 each, no feedback | 2 each, no feedback | Same | Legacy adds per-category fill |
| Issue missing invoices | dead end | dead end | Same | |
| GST return | 4 | 3 | **Aronium** | One click closer |
| 20% off sale | ~5 per product, by hand | ~12, 2 screens | **Aronium** | Legacy has no percent tool in its menu |
| Payment types, tax rates, price lists, promotions, countries | type the address | in the menu | **Aronium** | Legacy can't find them, and gets Aronium screens when it does |

### 3.6 Storefront and settings

| Task | Legacy | Aronium | Better | Why |
|---|---|---|---|---|
| Add staff | 4 | 4–12 | **Legacy** | Plain roles; the sign-up rule is shown first |
| Edit an FAQ | 3–4 | 5 | **Legacy** | Type in place; no double-click, no markdown |
| Shipping settings | 4 | 5 | **Legacy** | A tab, not a duplicate company form |
| Run a report | 4 | not measured | **Legacy** | |
| Banner | 8 | 7 | Same | Both created hidden; Legacy says so |
| Menu link | 6 | 7 | Same | Both created hidden; Legacy says nothing |
| Delete things | × deletes at once | asks | **Aronium** | Counted under safety, section 5 |

## 4. Why Legacy is simpler

The difference isn't the colours. Legacy is built around **jobs**, Aronium around **documents**:

- Legacy's menu is the list of jobs (To pack, Ready to dispatch, Customer requests), each with a count. Aronium's menu is document types.
- Legacy puts the next action on the row in words ("Add or adjust", "Mark paid", "Review"). Aronium puts actions in a toolbar that greys out until a row is selected, and uses double-click.
- Legacy's home tells you what to do. Aronium's home shows charts.
- Legacy's tables become cards on a phone. Aronium's stay desktop-wide.

## 5. Where Legacy is honestly worse

- **Screens missing from its menu**: Payment types, Tax rates, Price lists, Promotions, Countries, and the Counter sales tab on desktop.
- **Unsafe deletes**: × on FAQs, menu links, homepage sections and customer groups deletes at once; a staff role changes on one pick.
- **Lost work**: Storefront and Settings don't warn before you leave with unsaved typing; Settings errors appear far from the Save bar.
- **Three ways to edit a product** that save differently and publish under different rules.
- **Small targets**: most clickable things on Stock are under 32px tall.
- **Shipping round-trip** loses the tab you were on.

## 6. What this means for the fix rounds

Keep both designs, and let them differ only in look and feel:

1. **Make the processes the same, using Legacy's as the model**: a to-do home with links, labelled menu entries for every page, actions on the row in words, Stock that finds the product it was sent for, bill entry without a document-type step, phone tables as cards.
2. **Bring Aronium's few wins to Legacy**: every pricing and management screen in the menu with a Legacy look, ship without losing the tab, the percent price tool, and confirmations before deleting.
3. **Fix the shared problems once**, so both designs get them: refund instead of cancel on paid orders, edit customer contact and address, issue missing invoices, add stock without a price, new products counted from the start, boxes sellable when created, one publish rule, safe deletes, unsaved-changes warnings.
