# Round 2 fresh audit: Orders and the till

Method: I read the code from the menu click to the save, in both designs. In the browser (demo, my own tab, now closed) I checked the Legacy order list, an order page and the Till screen. Nothing was saved. I did not complete any sale, so no print window opened. The Till is the same component in both designs (`src/components/admin/counter/Till.tsx`). Only the way into it differs: Aronium has a top-level "Till" entry (1 click); Legacy has Orders › Ring up a sale (2 clicks).

## 1. Steps per task

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Handle a customer request | 5 | 5 | Orders, Customer requests, Review, Accept, Refund (Request.tsx:148-162, OrderForms.tsx:228). Declining needs a reply: same count |
| Phone order, existing customer | 7 | 7 | Orders, New order/New sale, find customer, pick, find product, pick, Create/Save. +2 if paid (tick plus method chip). +5 required fields if the customer has no saved address, +1 if no phone (new/page.tsx:135-145; AroniumNewSale.tsx:160-172) |
| Record a payment | 4 | 4 | Orders, Payment pending, Mark paid, confirm. The method is pre-selected (see problem 2) (PaymentForms.tsx:14) |
| Ship an order | 5 (6 the first time on a device) | 5 (6) | Orders, Ready to dispatch, Ship…, tracking, Mark as shipped. The courier is remembered per device only (Steps.tsx:218) |
| Find an order older than the newest 1000 | 3 | 3 | Orders, type, open. The server search only covers number, name, email, invoice and phone (needs 4+ digits), not city (orders/admin.ts:20-21) |
| Cancel a paid order (refund) | 5 | 5 | Orders, To pack, open, Cancel and refund, Refund ₹ (view/page.tsx:369; AroniumOrderDoc.tsx:376) |
| Edit a paid order (or learn why not) | 3 (the reason shows; editing is X by design) | 3 (the reason shows in the header) | Invoice issued on payment blocks edits (order-status.ts:90; view/page.tsx:376; AroniumOrderDoc.tsx:510) |
| Fix tracking after shipping | 6 | 6 | Orders, On the way, open, Edit tracking, edit, Save (Ship.tsx:265). Whether the database function (0089) is applied: NOT VERIFIED |
| Print a packing slip | 4 | 4 | Orders, open/select, Packing slip, print window (view/page.tsx:327; AroniumOrders.tsx:265) |
| Till: sell an item with no price | 7 | 6 | Till, group, tile (the price panel opens itself), type the price, OK, F12. +1 for the print window if auto-print is on (Till.tsx:246, 439) |
| Log a contact on a phone order | 5 | 5 | Orders, Payment pending, Log, outcome chip, Log it (PaymentForms.tsx:99). For a paid order: open it first, +1 |
| Pack 5 orders | 7 (4 with Tick all) | 7 (4 with Tick all) | Orders, To pack, then Packed five times on the rows. Tick all + "Mark 5 packed" only works if exactly those 5 are in the tab (orders/page.tsx:389; AroniumOrders.tsx:414) |
| Cash sale, exact money | 5 | 4 | Till, group, tile, F12. +1 for the print window with auto-print (Till.tsx:535, 602) |
| Card sale | 5 | 4 | Till, group, tile, Card key. No card reference is taken unless you use F10 (Till.tsx:602-606) |
| Sale on credit | X as configured (8 once on) | X as configured (7 once on) | "Sales on account" is off in Settings › Counter (the browser showed no On account key). Once on: Till, group, tile, On account, find customer, pick, Done (Till.tsx:459-469, 608, 1115) |
| Exchange an item | 10 | 9 | Till, Refund, type receipt number, Find, All, Refund ₹, then group, tile, F12. The refund is paid out first and the new item is charged in full: two money moves, not one net amount (Till.tsx:886-893, 656-659) |

## 2. Problems, worst first

1. **Typed work lost without warning in the Till.** Escape closes any open panel (Till.tsx:536). So do the → and ✕ Cancel buttons. Panels affected:
   - Payment, with split payments or a card reference (Till.tsx:1099, 1193)
   - Customer, with a name, phone, GSTIN or note (1232)
   - Refund, with picked items, amount and reason (TillMore.tsx:93, 101)
   - Price and Quantity (1362)

   Fix: when a panel has anything typed, ask before closing it.
2. **Misleading default when recording a payment.** "Mark paid" starts on the first method, UPI (PaymentForms.tsx:14). A cash payment is saved as UPI with one click. Fix: no method chosen until one is picked (or default to Cash), and disable the button until then.
3. **Courier can be left blank silently.** Shipping warns about a blank tracking number but not a blank courier (Ship.tsx:225-228; Steps.tsx:120). Fix: warn about a blank courier the same way.
4. **Order dialogs without the "dirty" guard: Escape drops what was typed.** Affected:
   - ShipForm: orders/page.tsx:230, AroniumOrders.tsx:504
   - StepForm, Confirm and TrackingForm: view/page.tsx:705, 740, 921; AroniumOrderDoc.tsx:1062, 1097, 1114
   - Legacy "Delivery failed" and "Send again": view/page.tsx:794, 830

   For the last two the designs differ: Aronium uses a Band that asks first (AroniumOrderDoc.tsx:1189, 1204). Fix: pass `dirty` to all of them.
5. **Till line delete: no question, no undo.** "✕ Delete" and the Delete key remove a line straight away (Till.tsx:669, 538, 261). Bringing the quantity down to 0 does ask (255). Fix: ask, or offer an Undo toast.
6. **Sale on credit: dead end with only a tooltip.** With the setting off, the On account key is hidden (Till.tsx:608). In the Payment panel the On account button is disabled and the reason is only in a tooltip (1115). Fix: an inline line "Sales on account are off: Settings › Counter", with a link.
7. **Surprise redirect after a credit payment.** With auto-print off, taking a credit payment leaves the till for the receipt page (Till.tsx:909). A sale stays on the till (439). Fix: stay, and show a Receipt button on the band.
8. **Unpriced item: unclear message.** If the price panel is cancelled, paying says "Type a price above zero." without naming the item (Till.tsx:411-412; counter-math.ts:26). The price box also starts at "0" (Till.tsx:1356). Fix: name the line, select it, reopen Price, and start the box empty.
9. **Exchange is not netted.** It runs as a refund paid out, then a full new sale (Till.tsx:886-893). Fix: let the next payment use the refund amount as tender ("pay the difference").
10. **Aronium order toolbar: disabled buttons with no reason.** "Return items", "Refund" and "Returned (RTO)" are greyed with no reason (AroniumOrderDoc.tsx:371, 374, 375). Cancel and Credit notes do give one (383, 398). Fix: add `reason` to these three.
11. **The two designs follow different processes or labels.**
    - Aronium's Orders tabs have no Delivered or Cancelled & refunded tab; you have to use the Order type dropdown (aronium-menu.tsx:45-58).
    - The menu calls it "New sale" in Aronium and "New order" in Legacy, while the Till's own "New sale" button parks the ticket (Till.tsx:584).
    - With an invalid GSTIN, Legacy's Create does nothing (the button stays on) (new/page.tsx:148, 201). Aronium disables Save and lists the reason (AroniumNewSale.tsx:168).
12. **Two different searches give different results.** The list searches city with 3+ phone digits; the server needs 4+ digits and skips city (list.tsx:41-44 vs orders/admin.ts:20-21). Aronium searches the server by Order number OR Customer, not both (AroniumOrders.tsx:100). The Product filter never finds older orders. Fix: one shared search.
13. **Preview-only: Legacy order links drop ?look and ?demo.** Seen in the browser: opening BJ-1800 from the Legacy preview showed the Aronium document under the Legacy frame, with no demo flag. Code: orders/page.tsx:114, 316, 321; new/page.tsx:167, 177; AroniumOrders.tsx:147, 209, 260, 376. Fix: wrap them in `adminHref`.
14. **Developer-ish fallback when tracking edits fail.** "Editing tracking isn't switched on for this shop yet… move the order back to Packed" (Ship.tsx:281). Moving back to Packed also deletes the courier details (Steps.tsx:104). Whether 0089 is applied: NOT VERIFIED.
15. **New order stock cap.** Legacy and Aronium New order add +1 past stock on a repeat pick (cap 99): new/page.tsx:123; AroniumNewSale.tsx:146. The stepper max is the stock. Fix: cap at stock.

## 3. Safety list

**Legacy**
- Mark paid defaults to UPI (PaymentForms.tsx:14): a misleading default.
- Escape loses typed text in ShipForm, StepForm, Confirm (cancel reason), TrackingForm, Delivery failed note and Send again tracking (view/page.tsx:705, 740, 794, 830, 921; orders/page.tsx:230).
- Ship with a blank courier is saved silently (Ship.tsx:228).
- GSTIN invalid: Create does nothing, without a message by the button (new/page.tsx:148).

**Aronium**
- Mark paid defaults to UPI (same form).
- Escape loses typed text in ShipForm, StepForm, Confirm and TrackingForm (AroniumOrders.tsx:504; AroniumOrderDoc.tsx:1062, 1097, 1114).
- Ship with a blank courier is saved silently.
- New sale "Delete" removes a line without asking (a draft, so low risk) (AroniumNewSale.tsx:152, 304).

**Till (both designs)**
- Escape, → or Cancel drops Payment, Customer, Refund, Price and Quantity panels with typed data, without asking (Till.tsx:536, 1099, 1193, 1232; TillMore.tsx:93).
- A line is deleted with no question and no undo (Till.tsx:538, 669).
- "New sale" parks the ticket rather than clearing it; a toast says so (Till.tsx:584) — not data loss, but confusing.
- With auto-print on, finishing a sale, refund or credit payment opens the print window by itself (Till.tsx:439, 888, 907). In the demo this freezes the tab. NOT exercised.

Not verified: any save path (no live writes made), whether 0089/admin_set_tracking is applied, the print output, the auto-print setting's current value.
