"""The fixed 62-task scorecard. Steps are counted from the menu click to the
saved result. "X" = a dead end, refused, impossible or not built: scored as 15.
Each task: (area, task, could_be, {round: (legacy, aronium)})."""
X = "X"
TASKS = [
 # getting around
 ("Getting around", "Know what needs doing today", 0, {0: (0, 3)}),
 ("Getting around", "Find any page", 1, {0: (1, 3)}),
 ("Getting around", "See how many orders wait per job", 1, {0: (1, 2)}),
 ("Getting around", "Open orders on a phone", 2, {0: (2, 4)}),
 ("Getting around", "Find staff settings", 1, {0: (1, 3)}),
 ("Getting around", "Sign in and land in the admin", 2, {0: (X, X)}),
 # inventory
 ("Inventory", "Start a stock-in", 1, {0: (2, X)}),
 ("Inventory", "Add stock to a counted product", 3, {0: (6, 11.5)}),
 ("Inventory", "New product: add stock from its page", 3, {0: (3, X)}),
 ("Inventory", "New product: add stock from the menu", 3, {0: (8.5, 13.5)}),
 ("Inventory", "Add a box of stock", 4, {0: (11, 11.5)}),
 ("Inventory", "Enter a 3-line supplier bill", 11, {0: (12, 18)}),
 ("Inventory", "Start or stop counting", 1, {0: (1, 2)}),
 ("Inventory", "Low stock to the item", 1, {0: (1, 3)}),
 # catalogue
 ("Catalogue", "Simple product with a photo, live", 5, {0: (10, 9)}),
 ("Catalogue", "Product with 2 options", 8, {0: (13, 14)}),
 ("Catalogue", "Add a box/pack", 4, {0: (12, 12)}),
 ("Catalogue", "Set GST", 3, {0: (3, 7)}),
 ("Catalogue", "Publish a product", 2, {0: (3, 2)}),
 ("Catalogue", "Delete (or archive) an ordered product", 3, {0: (X, X)}),
 ("Catalogue", "Create a category", 3, {0: (3, 4)}),
 ("Catalogue", "Delete a category that has products", 3, {0: (X, X)}),
 ("Catalogue", "Import a sheet, live", 4, {0: (8, 7)}),
 ("Catalogue", "Collection of 3 products", 6, {0: (11, 7)}),
 ("Catalogue", "Approve 3 reviews", 2, {0: (3, 6)}),
 ("Catalogue", "Set a price", 3, {0: (3, 3)}),
 ("Catalogue", "Make 5 products live at once", 5, {0: (7, 8)}),
 # orders
 ("Orders", "Handle a customer request", 3, {0: (4, 5)}),
 ("Orders", "Phone order, existing customer", 4, {0: (6, 7)}),
 ("Orders", "Record a payment", 3, {0: (3, 4)}),
 ("Orders", "Ship an order", 3, {0: (5.5, 4)}),
 ("Orders", "Find an order older than the newest 1000", 1, {0: (X, X)}),
 ("Orders", "Cancel a paid order (refund)", 4, {0: (X, X)}),
 ("Orders", "Edit a paid order (or learn why not)", 2, {0: (X, X)}),
 ("Orders", "Fix tracking after shipping", 3, {0: (7, 7)}),
 ("Orders", "Print a packing slip", 2, {0: (X, X)}),
 ("Orders", "Till: sell an item with no price", 2, {0: (X, X)}),
 ("Orders", "Log a contact on a phone order", 3, {0: (X, X)}),
 ("Orders", "Pack 5 orders", 7, {0: (7, 7)}),
 # till
 ("Till", "Cash sale, exact money", 3, {0: (6, 6)}),
 ("Till", "Card sale", 2, {0: (X, X)}),
 ("Till", "Sale on credit", 4, {0: (8, 8)}),
 ("Till", "Exchange an item", 6, {0: (10, 10)}),
 # customers
 ("Customers", "Find a customer by phone", 2, {0: (2, 3)}),
 ("Customers", "Open a customer", 1, {0: (1, 3)}),
 ("Customers", "Add a business customer with GSTIN", 4, {0: (8, 9)}),
 ("Customers", "Add an address with city and pincode", 2, {0: (X, X)}),
 ("Customers", "Edit phone, email or address", 3, {0: (X, X)}),
 ("Customers", "Collect money owed", 3, {0: (8, 8)}),
 ("Customers", "Reply to a message", 2, {0: (4, 4)}),
 # finance
 ("Finance", "Set GST/HSN for a product, with feedback", 2, {0: (X, X)}),
 ("Finance", "Issue missing invoices", 1, {0: (X, X)}),
 ("Finance", "File last month's GST return", 2, {0: (4, 3)}),
 ("Finance", "20% off five products", 4, {0: (25, 12)}),
 ("Finance", "Open price lists / payment types", 2, {0: (X, 2)}),
 # storefront and settings
 ("Storefront", "Add a staff member", 4, {0: (4, 8)}),
 ("Storefront", "Edit an FAQ", 3, {0: (3.5, 5)}),
 ("Storefront", "Change shipping settings", 3, {0: (4, 5)}),
 ("Storefront", "Run a report", 3, {0: (4, 5)}),
 ("Storefront", "Add a banner, live", 5, {0: (8, 7)}),
 ("Storefront", "Add a menu link, live", 4, {0: (6, 7)}),
 ("Storefront", "Add an FAQ, live", 4, {0: (7, 6)}),
]
assert len(TASKS) == 62, len(TASKS)

# known safety problems (silent loss, delete without asking, lost typing,
# misleading defaults), per round and design
SAFETY = {
 0: {
  "legacy": ["address fields dropped without a street", "bad HSN silently not saved", "refund restock off by default",
             "message note overwritten by Mark replied", "FAQ deletes without asking", "menu link deletes without asking",
             "homepage section deletes without asking", "customer group deletes without asking", "staff role changes on one pick",
             "Storefront drops unsaved typing", "Settings drops unsaved typing", "Settings errors far from Save",
             "bulk move includes orders with open requests"],
  "aronium": ["address fields dropped without a street", "bad HSN silently not saved", "refund restock off by default",
              "message note overwritten by Mark replied", "customer group deletes without asking",
              "Name shows as an error before typing", "Stop counting sits among harmless toolbar buttons",
              "Storefront drops unsaved typing", "My company drops unsaved typing"],
 },
}
