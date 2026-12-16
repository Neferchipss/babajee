# Round 3 fresh audit: Inventory and Catalogue

Read-only. Nothing was saved and no stock was posted. Each count was traced in the code; the items marked (B) were also checked in the browser (demo, both designs).

## 1. Tasks

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Start a stock-in | 2 | 2 | Stock in button: stock/page.tsx:186, AroniumStock.tsx:344 |
| Add stock to a counted product | 5 | 5 | Search the row, then Add or adjust, then type the qty, then Add (ProductStock.tsx:480) |
| New product: add stock from its page | 5 | 5 | Find the product, then + Add or adjust stock (ProductEditor.tsx:308, AroniumProductEditor.tsx:716), then type the qty, then Add |
| New product: add stock from the menu | 5 | 5 | Stock, then search, then Add or adjust, then type the qty, then Add. The toast's "Add stock" link (ProductBasics.tsx:108) saves 2 when it is used straight away |
| Add a box of stock | 5 | 5 | Add boxes on the row (stock/page.tsx:305, AroniumStock.tsx:226) |
| Enter a 3-line supplier bill | 17 | 17 | Each line takes a search, Enter, the qty and the price (LineEditor.tsx:117, AroniumPurchases.tsx:505). The supplier is pre-filled from the last bill (purchases/page.tsx:220) |
| Start or stop counting | 3 | 3 | One-click switch with Undo (stock/page.tsx:297, AroniumStock.tsx:237) |
| Low stock to the item | 3 | 3 | Low stock menu entry, then Add or adjust |
| Simple product with a photo, live | 8 | 8 | Name, category, price, Add photos and the file picker, Add to shop (new/page.tsx:263, AroniumProductEditor.tsx:590) |
| Product with 2 options | 9 | 9 | + Sizes or colours, then both names (new/page.tsx:220, AroniumProductEditor.tsx:722) |
| Add a box/pack | 5 | 5 | + Sell in boxes, then the pieces, then Add (Boxes.tsx:74-77) |
| Set GST | 3 | 3 | Legacy: slab buttons in the panel (Pricing.tsx:113). Aronium: the select on the row (AroniumProducts.tsx:573) |
| Publish a product | 3 | 3 | Drafts, then Put on the shop (products/page.tsx:542) or the row switch (AroniumProducts.tsx:587) |
| Delete (or archive) an ordered product | 3 | 4 | Aronium needs the row picked first, then Delete in the toolbar (AroniumProducts.tsx:420). The dialog then offers Archive (CatalogueDialogs.tsx:123) |
| Create a category | 4 | 4 | categories/page.tsx:135; New group dialog, AroniumProducts.tsx:711 |
| Delete a category that has products | 5 | 5 (4 by right-click) | Legacy: the Delete button sits at the bottom of the category page (categories/page.tsx:224) |
| Import a sheet, live | 5 | 5 | "Live" is ticked by default (import/page.tsx:36, AroniumImport.tsx:43) |
| Collection of 3 products | 10 | 11 | Aronium opens a separate New collection dialog (AroniumCollections.tsx:215). Each product is a type plus a click |
| Approve 3 reviews | 5 | 5 | One Publish per review ("Publish all" if only 3 are waiting: 3) |
| Set a price | 4 | 4 | Inline price editing on the card or row |
| Make 5 products live at once | 9 | 8 | Legacy needs Select first (products/page.tsx:283) |

## 2. Problems, worst first

1. **Typed stock lost silently (B, both designs).** On the full product page, the stock dialog's Done button just closes it (ProductPage.tsx:557). The dialog has no `dirty` setting (:552). Checked in the browser: I typed 7, pressed Done, and it closed with no question. This page is /admin/products/edit, which both designs use. Fix: pass `onDirty` and `dirty` as the panel does (ProductEditor.tsx:135-138,359,368), and make Done call `askDiscard`.
2. **Typed category edits lost silently (B, Legacy).** In Categories, clicking another category in the left list is a button that calls `router.replace` (categories/page.tsx:68,115). The leave guard only catches `<a>` links (kit.tsx:84), so unsaved Name or tagline edits disappear. Checked: I typed a tagline, clicked Accessories, and nothing asked. Fix: lift TypeEditor's dirty state and call `askDiscard` in `pick`.
3. **Router calls drop ?look and ?demo (B).** Affected places: categories/page.tsx:68,151; AroniumProductGroups.tsx:73,214; AroniumProducts.tsx:374,389 (and the toolbar Import href at :423); stock/page.tsx:277 (keeps demo, drops look); purchases/page.tsx:166. In the browser, a Legacy preview jumped to the saved Aronium design. Because the demo data was dropped too, it showed live groups next to the message "No product groups yet". Fix: wrap each call in `adminHref()`.
4. **Bulk change with no question or undo (both designs).** "Use on all {category}" adds box sizes to every product in the category in one click (Boxes.tsx:97). "Delete preset" deletes at once (Boxes.tsx:100). Fix: an inline "Sure?" (as Boxes.tsx:133 does) or an Undo toast.
5. **Typed opening stock dropped (both designs).** If an opening stock is typed and then + Sizes or colours is used, the number is ignored on save. Legacy hides the field and sets qty to 0 (new/page.tsx:102,224). Aronium keeps the field visible until Save, then skips it (AroniumProductEditor.tsx:527). The toast only says "sold out until you add stock". Fix: say "Opening stock not added: add each option's stock on its page", or clear the field visibly.
6. **The two designs count stock differently.** Aronium's Quick inventory saves a count with an optional note (AroniumStock.tsx:527,553). Legacy's Stock adjustment requires a reason (ProductStock.tsx:502). Fix: make both require the reason, or neither.
7. **Price edits: Undo in one design only.** A Legacy card price saves on blur with no Undo (products/page.tsx:528). An Aronium row price has Undo (AroniumProducts.tsx:297). Fix: add the same Undo to the Legacy card.
8. **Silent default when deleting a category.** "Move them to" is preset to the first other category (CatalogueDialogs.tsx:156), so one click moves the products somewhere nobody chose. Fix: start empty ("Choose…") and say why the button is disabled.
9. **Aronium pre-fills a product code.** New product fills Code with the next number, for example "1" (AroniumProducts.tsx:365, AroniumProductEditor.tsx:189). It is easy to save a meaningless SKU without noticing. Fix: show it as a placeholder, not a value.
10. **Aronium: deleting an ordered product takes one more step.** The row must be picked first (AroniumProducts.tsx:420). Legacy has a bin on each card. Fix: add Delete to the row's right-click menu with the row pre-selected (already there) and point to it in the toolbar's reason text.

## 3. Safety list

**Legacy**
- Done on the full-page stock dialog drops the typed quantity, price and bill (ProductPage.tsx:557). (B)
- Switching category drops unsaved category edits (categories/page.tsx:115). (B)
- Opening stock typed before + Sizes or colours is silently ignored (new/page.tsx:102).
- "Use on all {category}" and "Delete preset": no confirm, no Undo (Boxes.tsx:97,100).
- A card price saves on blur with no Undo (products/page.tsx:528).
- Delete category: the move-to category is preset (CatalogueDialogs.tsx:156).

**Aronium**
- The same full-page stock dialog (ProductPage.tsx:557) can be reached from Aronium. (B)
- Opening stock typed, then sizes named: dropped at save (AroniumProductEditor.tsx:527).
- "Use on all" and "Delete preset" in the Boxes tab: no confirm, no Undo (Boxes.tsx:97,100).
- Quick inventory sets a count with no reason needed (AroniumStock.tsx:527). It does have Undo.
- New product's Code is pre-filled with a number (AroniumProducts.tsx:365).
- Delete group: the move-to group is preset (CatalogueDialogs.tsx:156).

Checked and fine: the stock dialogs on the Stock pages and in the panel/slide-in ask before closing with typing. Purchase bills ask on Cancel and when leaving the page. Removing a bill line gives Undo. Product delete checks orders and offers Archive. Review delete asks first. Counting switches have Undo.

**Not verified in the browser:** posting stock or bills, import Apply, photo upload, and the saves (all of these would write to the live database). The step counts for those come from the code.
