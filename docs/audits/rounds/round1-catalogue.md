# Round 1 audit: inventory + catalogue (fresh)

Counts L/A: start stock-in 2/2; add stock counted 5/5; new product from page 4/5; from menu 5/5; box of stock 6/6; 3-line bill 17/17; counting 3/4; low stock 2/3; simple product photo live 6/7; 2 options 7/9; box/pack 6/7; set GST 4/6; publish 3/4; delete/archive ordered 4/5; create category 3/4; delete category w products 4/5; import live 4/5; collection 3 products 9/11; approve 3 reviews 4/5; set price 4/5; make 5 live 8/8.

Problems worst first:
1. Aronium product editor & New product lose typed work on Esc/close/Cancel/Open full page/stock links; no useLeaveGuard; onClose = setOpenId(null)/setAdding(false) (AroniumProducts.tsx:528,563; AroniumProductEditor.tsx:914,937,957; Cancel :510,519). Fix: useLeaveGuard(dirty) + discard confirm.
2. Aronium New product "Open full page" link has empty id → "No product chosen", loses draft (AroniumProductEditor.tsx:937); Options tab stock link same (:489,769). Hide when create.
3. Aronium purchase picker double-click adds 3 (aronium-docs.tsx:275) — drop onDoubleClick (same bug in Aronium New sale).
4. New product goes on the shop counted at 0 → shows sold out (admin-data.ts:263, catalog-db.ts:80); messages don't say (products/new/page.tsx:73; AroniumProductEditor.tsx:475); imports too. Fix: say so with an Add stock link / let the add form take an opening stock quantity.
5. Supplier bill drafts lost on Cancel/×/View documents/menu (purchases/page.tsx:426; AroniumPurchases.tsx:201,779). useLeaveGuard(lines.length>0) + confirm Cancel.
6. Different edit process: Legacy panel saves per field (ProductEditor.tsx:76) vs Aronium holds draft until Save (AroniumProductEditor.tsx:313). Show "Unsaved changes" in Aronium header (and guard).
7. Aronium stock toolbar "Stop counting" with no row: reason only tooltip (AroniumStock.tsx:330); no counting switch on the row.
8. "Learn more" link actually opens Stock (AroniumProductEditor.tsx:633) → rename "Add or adjust stock"; Legacy Purchases "← Products" back link (purchases/page.tsx:103) → Stock.
9. Delete only category: disabled reason only tooltip (CatalogueDialogs.tsx:203).
10. Legacy new product defaults to first category (products/new/page.tsx:39) — no default, required.
11. Publish all reviews / bulk archive / put on shop: no undo (reviews/page.tsx:58; AroniumReviews.tsx:142; ProductBasics.tsx:55) — undo toast.
12. Links drop ?demo=1 (ProductPage.tsx:423,696; AroniumPurchases.tsx:278).
Other lengtheners: Legacy Stock has no "Stock in" button (stock/page.tsx:182); product page has no add-stock form, only a link (ProductEditor.tsx:243; AroniumProductEditor.tsx:769,875 — Stock control tab lacks it); Aronium bill picker tree has 466 folders, must search (aronium-docs.tsx:252); Aronium no Low stock menu tab (aronium-menu.tsx:77); Aronium collection has no "Add and show" and created off by default (AroniumCollections.tsx:50,274); Aronium no row price edit; Aronium GST needs tab+select+Save; Aronium product with options 9.
Safety Legacy: bill draft lost; new product live at 0 silently; first-category default; bill line/collection product removal without question (LineEditor.tsx:166; collections/page.tsx:358).
Safety Aronium: product editor loses typed work; picker double-click x3; bill draft lost; new product at 0 silently; collection off by default; bulk archive/publish all no undo.
