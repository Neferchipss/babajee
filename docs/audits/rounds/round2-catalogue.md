# Round 2 fresh audit: Inventory and Catalogue

Method: I read the code in both designs and ran the demo in my own tab (since closed). Stock writes (lib/stock-in/db) go to the live database even with ?demo, so I opened the stock forms but did not post them. Paths marked (code) were traced in the code only.

## 1. Steps per task

Counting: one menu click is one step. The Legacy menu tree shows every page, so any page is one click away. Aronium needs the entry, then a tab.

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Start a stock-in | 2 | 2 | Stock › Stock in (stock/page.tsx:174, AroniumStock.tsx:312) |
| Add stock to a counted product | 4 | 4 | menu, Add or adjust, qty, Add (ProductStock.tsx:267,412) |
| New product: add stock from its page | 5 | 6 | Aronium: the stock button sits on the Stock control or Options tab only, not on Details (AroniumProductEditor.tsx ~786, ~920). The toast's "Add stock" link right after creation takes 3 in both |
| New product: add stock from the menu | 4 | 4 | the same as a counted product |
| Add a box of stock | 5 | 5 | pick "Boxes of N" first (ProductStock.tsx:245-262) |
| Enter a 3-line supplier bill | 14 | 14 | 3 steps a line (search, pick, price); 13 when the last supplier is remembered (purchases/page.tsx:218, AroniumPurchases.tsx:446) |
| Start or stop counting | 2 / 3 | 2 / 3 | stopping asks first (stock/page.tsx:332, AroniumStock.tsx:457) |
| Low stock to the item | 2 | 3 | Aronium: Stock, then the Low stock tab (aronium-menu.tsx:83) |
| Simple product with a photo, live | 7 | 8 | Aronium has no "Add a product" menu tab (aronium-menu.tsx:65-73); the OS file dialog counts as 1 |
| Product with 2 options | 8 | 10 | Legacy: add, then rename "Default" and "Size or colour 2" (ProductEditor.tsx:299-302). Aronium: a separate "name both" box, an OK button, then Add to shop (AroniumProductEditor.tsx:539-546) |
| Add a box/pack | 5 | 5 | open, + Sell in boxes, pieces, Add (Boxes.tsx:74-77) |
| Set GST | 3 | 4 | Aronium needs Save (draft model, AroniumProductEditor.tsx:582); Legacy saves on click (Pricing.tsx:109) |
| Publish a product | 3 | 3 | Legacy: Drafts, open, On the shop (ProductEditor.tsx:206). Aronium: Products, Drafts, the row switch (AroniumProducts.tsx:552) |
| Delete (or archive) an ordered product | 3 | 4 | Aronium: select the row, then Delete (AroniumProducts.tsx:396); the dialog offers Archive (CatalogueDialogs.tsx:123) |
| Create a category | 3 | 4 | Aronium: Products, New group, name, Add group (AroniumProducts.tsx:397,702) |
| Delete a category that has products | 4 | 5 | Aronium: Products, Product groups tab, pick, Delete group, confirm (AroniumProductGroups.tsx:111) |
| Import a sheet, live | 4 | 5 | Aronium: Import is a tab under Products (code) |
| Collection of 3 products | 9 | 11 | Aronium: Collections tab plus a "New collection" panel (AroniumCollections.tsx:210,282); 2 steps a product in both |
| Approve 3 reviews | 4 | 5 | one Publish per review; "Publish all" makes it 2/3 when exactly 3 are waiting |
| Set a price | 2 | 2 | inline price on the card or row (products/page.tsx:524, AroniumProducts.tsx:545) |
| Make 5 products live at once | 8 | 7 | Legacy: Drafts, Select, 5 ticks, Put on the shop (products/page.tsx:283,332). Aronium: Drafts tab plus 5 row switches |

No task is an X. Every one finishes in both designs.

## 2. Problems, worst first

1. **Escape saves instead of cancelling (seen in the app).** In the inline price and name fields, Escape puts the old value back and then blurs. The blur handler still holds the typed value from that render, so the typed value is saved. In the demo: typed 999 in the Aronium row price, pressed Escape, got "B.E Hemp Regular: price ₹999". It affects both designs (Legacy cards, Legacy panel title, Aronium rows). On the Legacy card the toast says "Saved", with no Undo. Code: ProductEditor.tsx:42-50 (name), 75-80 (price). Fix: blur on the next frame, as Cell already does (ProductTable.tsx:367-369), or skip the save when the blur follows Escape.
2. **The Add/adjust stock form loses what you typed without warning (seen in the app).** Typed 5 in "How many" and pressed Escape: the dialog closed and the 5 was gone. Done and a backdrop click do the same. No `dirty` is passed to these stock dialogs, in both designs: stock/page.tsx:307, AroniumStock.tsx:432, ProductEditor.tsx:332, AroniumProductEditor.tsx:1063. The Quick inventory dialog (AroniumStock.tsx:466) is unguarded too. Fix: ProductStock reports dirty (qty, price, supplier or bill no. typed), and each Dialog gets `dirty`.
3. **Closing the stock dialog drops ?look (seen in the app).** The design switched from Legacy to Aronium in the middle of the task. manage() and closeManage rebuild the address with only demo: stock/page.tsx:140, 209; AroniumStock.tsx:173, 372, 426. This only affects a design preview. Fix: build the address with adminHref/keepQuery.
4. **The two designs edit a product differently.** Legacy saves each field as you leave it (ProductEditor.tsx:89). Aronium keeps a draft that only Save stores (AroniumProductEditor.tsx:9-12, 582). Inside the Aronium editor, photos, boxes and bundles still act at once, so Cancel does not undo them. Fix: pick one model; at least say on Cancel that photos and boxes are already saved.
5. **Adding options works differently in the two designs.** Legacy adds "Size or colour 2" and leaves the first option called "Default". If it is not renamed, the shop shows "Default" (ProductEditor.tsx:301). Aronium asks for both names first (AroniumProductEditor.tsx:539). Fix: use Aronium's "name both" in Legacy too.
6. **The bill's "typed work" check ignores the supplier, a new supplier's name, notes, date and "Paid".** Cancel throws these away without asking: purchases/page.tsx:224, AroniumPurchases.tsx:451. Fix: include them in dirty.
7. **Purchases sit in different places.** In Aronium they are under "Orders (Documents)", not Stock (aronium-menu.tsx:54,59). Stock › Stock in therefore lights up the Orders entry. Legacy keeps them under Inventory (nav-data.tsx:72). Fix: add a Purchases tab to Aronium's Stock entry.
8. **Aronium's "New product" does nothing when there are no groups** (`adding && cats.length > 0`, AroniumProducts.tsx:616). The Legacy add page lets you choose nothing and then says "Choose its category first" (new/page.tsx:56), with no way to make one there. This only bites a brand-new shop. Fix: offer "New group" in that case.
9. **A failed import gets stuck at "Saving x of y".** runImport's listCategories (product-import-run.ts:55) is outside any try, and apply() does not catch errors (import/page.tsx:53, AroniumImport.tsx:72). Fix: wrap apply in try/finally.
10. **Deleting a category moves the products, then deletes, in two separate calls** (CatalogueDialogs.tsx:164-165). If the delete fails, the products have already moved and nothing says so. Fix: one database call, or report the partial move.
11. **Aronium's disabled toolbar buttons are named after their reason** ("Pick a product in the list first."), not their label, so a screen reader loses "Edit product" and the others (seen in the accessibility tree). Fix: keep the label and put the reason in aria-description or a title.
12. **Adding stock gives no undo and no link to the receipt it posted** (ProductStock.tsx:217). Voiding is possible, but only by finding it under Purchases. Fix: add "Undo" (void) or "Open" to the toast.

## 3. Safety list

**Legacy**
- Escape in a card's price or name, or the panel title, saves the typed value; the toast says "Saved", with no Undo (ProductEditor.tsx:42-50, 75-80).
- Add/adjust stock: typed quantity, price and bill are lost on Escape, Done or a backdrop click (stock/page.tsx:307; panel ProductEditor.tsx:332).
- New bill: supplier, new supplier name and notes are lost on Cancel without asking (purchases/page.tsx:224).
- A new option is left as "Default" plus "Size or colour 2", a misleading name on the shop (ProductEditor.tsx:301).
- Stock adjustment and the sheet import overwrite counts with no undo; only the history keeps them (ProductStock.tsx:442, product-import-run.ts:29).
- Deleting a category cannot be undone and is not atomic (CatalogueDialogs.tsx:164).

**Aronium**
- Escape in a row's price saves the typed value; Undo is offered (AroniumProducts.tsx:545).
- Add/adjust stock and Quick inventory: typed input is lost on Escape, Done or Cancel (AroniumStock.tsx:432, 466; editor AroniumProductEditor.tsx:1063).
- Quick inventory's Note comes pre-filled "Counted on the shelf" and overwrites the count with no undo (AroniumStock.tsx:485, 496).
- New bill: the same supplier and notes loss on Cancel (AroniumPurchases.tsx:451).
- Editor Cancel does not undo photos, boxes or bundles already added (AroniumProductEditor.tsx:9-12).
- Deleting a group: the same non-atomic move-then-delete (CatalogueDialogs.tsx:164).

**Not verified in the app (stock writes hit the live database even in demo):** posting a bill, posting Add stock, Quick inventory, posting an import, the category delete, collections and reviews saves. These were traced in the code only. The Aronium stock dialog's typed-input loss uses the same Dialog code as Legacy and was not run separately.
