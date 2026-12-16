# Round 1 audit: orders and till (fresh)

Counts L/A: request 5/5; phone order 7/7; record payment 4/5; ship 6/7; old order 3/3; cancel paid (refund) 5/5; edit paid: X/X (learn why 3); fix tracking 6/7; packing slip 6/5; till no-price 7/6; log contact phone order 5/6; pack 5 orders 7/8; cash sale 6/5; card sale 5/4; credit 11/10; exchange 11/10.

Problems, worst first:
1. Till ticket lost silently when leaving the till (Till.tsx:93,687,742) — auto-park as open sale or ask.
2. Failed save closes edit/refund/step/cancel-refund forms and loses input; `answering`/`comingBack` stay set, next Refund prefilled from request and closes it (view/page.tsx:144-151, AroniumOrderDoc.tsx:180-187).
3. Till Customer panel "Walk-in" wipes typed details without asking (Till.tsx:1130).
4. Delete saved open sale: no question/undo, not in Voided report (TillPanels.tsx:472).
5. Aronium New sale: double-click adds item 3x (aronium-docs.tsx:275).
6. New order lost without warning in both (new/page.tsx:172, AroniumNewSale.tsx:215); "Clear the lines" no question (AroniumNewSale.tsx:562).
7. Order notes lost on leave (AroniumOrderDoc.tsx:306,337; view/page.tsx:554).
8. Aronium bands close on stray click (aronium-docs.tsx:357); Dialog closes on Escape losing Edit order (ui.tsx:384).
9. Call back / Will pay later on guest orders create no reminder silently (PaymentForms.tsx:116,159,173).
10. Aronium phone search filters raw text after server digit match (AroniumOrders.tsx:106).
11. Search inside a tab says "No orders match" when the order is in another tab (page.tsx:90,276; AroniumOrders.tsx:102) — search all orders.
12. Aronium disabled without reason: next step w/ open request (AroniumOrderDoc:340), Cancel on shipped (:349), Credit notes (:352), list Delete always grey (AroniumOrders:237), item "Delete" opens Edit (AroniumOrderDoc:495).
13. Developer messages: "database update 0089" (Ship.tsx:106), "0085" (Till.tsx:456), NEEDS_0086 (Till.tsx:485,704), raw errors via errText (core.ts:12).
14. Designs differ: packing slip new tab (Legacy) vs print (Aronium); Log contact row (Legacy) vs right-click (Aronium); Aronium menu lacks On the way, Delivery problems, Counter sales; Mark paid row button (Legacy) vs select+toolbar (Aronium); Aronium Edit tracking hidden under Delivery tab (AroniumOrderDoc:722).
15. "Cancelled" toast after Cancel and refund, but status is Refunded (view:931, AroniumOrderDoc:1093).
16. Repeat round adds last sale with no stock check (Till.tsx:602); qty 0 removes silently (Till.tsx:209).
Others: courier/tracking retyped each time (Ship.tsx:64-70) — remember last courier; request handling needs opening the order; phone order address 5 fields if none saved; Cash quick key missing when Cash not among first 3 methods (Till.tsx:462), F12 hidden; credit sale 10-11; no exchange flow (TillMore.tsx:22).
Safety shared: till ticket lost; walk-in wipe; open sale delete; forms lose input on error; Escape closes Edit; guest Call back no follow-up; blank courier ship; refund amount/restock defaults. Legacy: new order lost; order note lost. Aronium: new sale lost; clear lines; double-click x3; notes lost; bands close on stray click.
