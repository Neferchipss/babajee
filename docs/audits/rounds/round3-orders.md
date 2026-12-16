# Round 3 fresh audit: Orders and the till

Read-only. Traced in code (file:line below) and checked in the running app (demo, both looks): the order list, the order page of a paid order with an open request (BJ-1531), and the till with its Payment panel. Nothing was saved. No sale was completed, so the auto-print freeze never came up.

Menu facts behind the counts:
- **Legacy:** the sidebar shows every Orders page directly (To pack, Ready to dispatch, and so on). Opening one is 1 click.
- **Aronium:** the side menu has only "Orders". Its pages are tabs across the top (aronium-menu.tsx:44-59), so it is Orders + tab = 2 clicks.
- **Aronium list:** clicking a row only selects it. Opening it takes a double-click (counted as 1) or Open (AroniumOrders.tsx:372-373).
- **Till:** the same component in both designs (counter/page.tsx). "Till" is 1 click in both menus.
- **Print counts:** a print includes the browser's print window as 1 step.

## 1. Tasks

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Handle a customer request | 4 | 5 | Accepting goes to a second screen, the refund form (Request.tsx:300-311 → 226). Aronium needs Orders + tab. |
| Phone order, existing customer | 6 | 7 | Customer search and product search are two type-then-pick pairs (new/page.tsx:325, 226, 210; AroniumNewSale.tsx:254, 573). |
| Record a payment | 3 | 4 | Tab, Mark paid, "Paid by X" (PaymentForms.tsx:73). Already minimal. |
| Ship an order | 4 | 5 | Tab, Ship…, tracking number, Mark as shipped. A blank tracking number costs one more press (Ship.tsx:59). |
| Find an order older than the newest 1000 | 3 | 3 | Search box (Legacy) or Customer / Order number box (Aronium) also queries the database (list.tsx:70-87). Code only: the shop has 548 orders. |
| Cancel a paid order (refund) | 4 | 5 | Open the order, Cancel and refund, Refund ₹X (view/page.tsx:370; AroniumOrderDoc.tsx:391). Not offered from the list. |
| Edit a paid order (or learn why not) | 2 | 3 | Learn why not: paying issues the invoice, so no paid order can be edited (order-status.ts editBlock). Both designs say why, in words under the status. |
| Fix tracking after shipping | 5 | 6 | Legacy: "Edit tracking" is a small link inside the Customer card (view/page.tsx:694). Aronium: toolbar button (AroniumOrderDoc.tsx:386). |
| Print a packing slip | 4 | 5 | Tick or select, Packing slip, print window (page.tsx:208; AroniumOrders.tsx:269). |
| Till: sell an item with no price | 6 | 6 | Till, type, tile → Price panel opens by itself (Till.tsx:274), type price, OK, F12. |
| Log a contact on a phone order | 4 | 5 | Payment pending tab, Log, pick an outcome, Log it (PaymentForms.tsx:168, 206). |
| Pack 5 orders | 3 | 4 | Tab, Tick all, Mark 5 as packed, when those 5 are the whole To pack tab. Otherwise tick each one (+4). |
| Cash sale, exact money | 4 | 4 | Till, type, tile, F12. If the drawer is shut at the first sale, the drawer panel comes first (Till.tsx:441-446). |
| Card sale | 4 | 4 | Card is a quick key (Cash plus the next two ways to pay; Till.tsx:639). |
| Sale on credit | 10 | 10 | "Sales on account" is off in this shop (checked live). Owner path: Till, item (2), F10, "Turn them on", close the panel, Customer, type, pick, Acct. With it already on: 7. See problem 1. |
| Exchange an item | 9 | 9 | Till, Refund, receipt number, Find, pick the line, ⇄ Exchange, new item (2), F12 (TillMore.tsx:178-236). |

No task is an X.

## 2. Problems, worst first

1. **Turning on credit sales from Payment leads nowhere (Till.tsx:224, 1284-1297).** After "Turn them on", "On account" is still greyed: "Pick the customer's account first (Customer)". The panel has no way to pick a customer, so the owner must close it, open Customer, pick, then press Acct. Turning it on is also a one-click, shop-wide settings change with no confirmation, only a toast (Till.tsx:227-233).
   - Fix: on that message, add a "Pick the customer" link that sets accountNext and opens the Customer panel. Confirm before saving the setting.
2. **A held exchange is lost silently (Till.tsx:142, 171-177).** The exchange is not saved with the ticket. Reloading, or leaving the till by Management or Open, drops it with no warning. The ticket comes back without it, so the customer is charged full price. `leaving()` only mentions the ticket.
   - Fix: store the exchange with the ticket, or include it in the leave guard and the leaving toast.
3. **Refunding and closing a request are two separate saves (Request.tsx:240-243; view/page.tsx:948-952; same in AroniumOrderDoc).** If the refund saves and closing the request fails, the form stays open on the old order data. Pressing Refund again tries a second refund.
   - Fix: one database call, or close the form after the refund and say "refund saved, the request is still open".
4. **Legacy and Aronium handle an order with an open request differently.**
   - Legacy hides the next-step button without saying why (view/page.tsx:317), but the road above still lets you mark it packed or shipped.
   - Aronium greys the button and says "answer the customer's request first" (AroniumOrderDoc.tsx:381).
   - Fix: give Legacy the same sentence and the same block on the road.
5. **Legacy says nothing about why a shipped or delivered order can't be edited (view/page.tsx:350, 377).** The Edit button and the "Edit:" line appear only for pending, paid and packed orders. Aronium explains (AroniumOrderDoc.tsx:387).
   - Fix: show the editBlock() sentence for every status.
6. **The Refund / Return button is greyed with no reason until something is picked (OrderForms.tsx, `problem` shown only if picked, typed or shipping).** In "Return items" the dialog opens with a disabled button and no sentence.
   - Fix: always show the problem text, or put it in the button's title.
7. **Payment "Done" is enabled at a ₹0.00 total when a line has no price (seen live).** complete() catches it and reopens Price. The Price panel itself accepts 0 (Till.tsx:1581, `n >= 0`) and only then toasts.
   - Fix: require more than 0 in the price panel, and say "price the items first" on Done.
8. **Bulk "Mark N as packed / delivered" saves at once (page.tsx:138-154; AroniumOrders.tsx:173-188).** There is no confirmation and no bulk undo. Undoing means stepping each order back on its road.
   - Fix: offer an Undo on the toast.
9. **Aronium costs one more click than Legacy on every order task (aronium-menu.tsx:44-59).** The Orders pages are tabs, not menu entries.
   - Fix: list the busy tabs (Payment pending, To pack, Ready to dispatch, Customer requests) as quick entries under Orders, as Products already does.
10. **The Aronium list's Search button only reloads the list (AroniumOrders.tsx:278-281).** The filters already apply as you type, so the button suggests searching only happens when it is pressed.
    - Fix: rename it Refresh, or make it focus the first filter.

## 3. Safety list

**Legacy**
- Bulk "Mark N as packed / delivered": no question, no undo (page.tsx:138).
- Refund then closing the request is not one save. A retry can try to refund twice (view/page.tsx:948-952; Request.tsx:240).
- Misleading default: Ship fills in the courier last used on this device, or the shop's first courier (Ship.tsx:42-44). That is easy to miss when this parcel goes with another courier.
- Notes, comments and dialogs are guarded: closing asks first (useLeaveGuard; Dialog `dirty`). I found no case of typed work lost there.

**Aronium**
- The same bulk risk (AroniumOrders.tsx:173) and the same two-save refund (AroniumOrderDoc accept / act).
- The same courier default (shared ShipForm).
- The new-order page and the order page's notes are guarded (AroniumNewSale.tsx:60; AroniumOrderDoc.tsx:115).

**Till (both designs)**
- A held exchange is dropped silently on reload or leaving (Till.tsx:142, 171-177).
- "Turn them on" changes a shop setting with one click and no confirmation (Till.tsx:227-233).
- Void order: tapped twice to arm, then gone with no undo. It is recorded in the Voided items report (Till.tsx:836).
- An unfinished ticket stays on the device for whoever opens the till next. Seen live: a ₹0 "boc test" ticket from another session came back.
- If the sale fails after an exchange refund, the refund still went through. It is said plainly (Till.tsx:519).

**Not verified**
- No save was made in either design. All counts come from code plus screens.
- The older-than-1000 search is code only (548 orders).
- The first sale with the drawer shut was not run.
- The auto-print setting's value was not read. I never pressed Done.
- I did not run what printing an invoice for unpaid orders from Aronium's list Print does (print/page.tsx:60 issues invoices).
