# Round 2 fresh audit: shell, storefront, settings, team, reports

Method: read the code and ran it at http://localhost:3000 with `?demo=1` in my own tab. I checked phone layout in 390px iframes. I saved nothing to the live database. Team, settings and reports read the live database in demo, so for those I traced the save path in code only. Banners, menus and FAQs use the in-memory demo, so I ran them for real.

## 1. Tasks

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Know what needs doing today | 1 | 1 | Both: the "needs you" line mixes in hundreds of unpriced options ("530 things need you … 523 with no price"), which buries the 1 to pack and 2 to ship. home-tasks.ts:19,28 |
| Find any page | 1 (tree) / 3 (search) | 2 (entry + tab) / 3 (search) | Search finds no page for 16 of the menu's own labels, e.g. "Tax returns", "New sale", "Web analytics", "To pack", "Payment pending", "Drafts", "Product taxes (HSN)", "Colours and homepage", "Customers & suppliers" (confirmed live). AdminSearch.tsx:20-67, 112 |
| See how many orders wait per job | 1 (counts in the tree on every page) | 1 (dashboard list, or Orders tabs) | Aronium's Orders tabs leave out Delivered and Cancelled, which are in a dropdown instead. aronium-menu.tsx:45-58 vs nav-data.tsx:32-46 |
| Open orders on a phone | 1 | 2 (burger, Orders) | Aronium phone: a toolbar, a run-on reasons sentence and a 6-field filter panel all come before the first order. aronium-kit.tsx:65,89 |
| Find staff settings | 1 | 1 | none |
| Sign in and land in the admin | 4 (Sign in, email, Continue, 6-digit code) | 4 | Same flow in both designs. A staff account with no name, phone or date of birth gets a "Your details … Start shopping" step (+3). Onboard.tsx:64-71,342-377. Not run live: no test login. |
| Add a staff member | 3 (Team, email, Add) | 4 (menu, Add user, email, Add user) | +1 in both if the role isn't the default "Storefront manager". The person must have signed up first. Not saved: demo writes to the live database. team/page.tsx:207-226; AroniumUsers.tsx:126,214 |
| Edit an FAQ | 3 (FAQs, edit field, Save) | **X** | Aronium: clicking a question crashes the page ("This page couldn't load"). AroniumPages.tsx:420 |
| Change shipping settings | 3 (Shipping, field, Save) | 4 (My company, Shipping tab, field, Save) | Aronium shows two rows of tabs with different names: "Shipping and couriers" on top, "Delivery and couriers" in the topic chips. aronium-menu.tsx:129; settings/page.tsx:27,321 |
| Run a report | 2 (Reports, pick) | 2 (Reporting, pick) | Aronium: to change the dates you go back to "Select report", change them, then reopen, which adds a second tab with the same name. AroniumReports.tsx:91-96,182-209 |
| Add a banner, live | 4 (Banners, Add, heading, tick On the homepage) | 5 (Storefront, Banners tab, New banner, heading, Save and show) | The designs work differently: Legacy starts a new banner hidden and titled "New banner", Aronium starts it shown and empty. banners/page.tsx:33; AroniumBanners.tsx:55 |
| Add a menu link, live | 4 (Menus, Add a link, pick page, Save and show) | 5 (Storefront, Menus tab, New link, pick page, Save and show) | Aronium needs the extra tab click. |
| Add an FAQ, live | 5 (FAQs, Add, question, answer, Save and show) | **X** | Aronium: typing the first letter of a new question crashes the page. AroniumPages.tsx:420 |

## 2. Problems, worst first

1. **Aronium FAQs crash the page. This is new in round 2 (e371e3c).** `useEffect(() => onDirty(dirty), …)` returns the boolean from `onDirty={(v) => (editDirty.current = v)}`. React then calls `false()` / `true()` as cleanup and the page fails with "This page couldn't load". Confirmed live both on clicking a question and on typing in New question. AroniumPages.tsx:420 (and :411). Fix: `useEffect(() => { onDirty(dirty); }, …)`.
2. **Typed FAQ and page edits are lost on a tab switch, with no question (Legacy, confirmed live; Aronium, same code).** The Pages, Blog, FAQs and Search listings chips are buttons, and the menu's "Pages and blog" / "FAQs" links go to the same address. `useLeaveGuard` skips same-address links (kit.tsx:54) and buttons are never checked. I edited an FAQ answer, clicked Pages then FAQs: the edit was gone and nothing asked. storefront/pages/page.tsx:30-41,58; AroniumPages.tsx:35-46. Fix: `askDiscard(anyDirty)` in setTab and in the adm-nav handler, or keep the tabs mounted.
3. **An FAQ can be saved and shown with no answer** (confirmed live in Legacy; Aronium only checks the question). pages/page.tsx:331; AroniumPages.tsx:443. Fix: require an answer before "Save and show".
4. **Search finds no page for 16 menu labels** (list in the table). AdminSearch.tsx:20-67. Fix: add every menu and tab label from both designs to the matching `names`.
5. **The home "needs you" count is swamped by unpriced options** (523 or 529 of 530–538). It also counts "orders waiting for payment", which wait on the customer, not the shop. home-tasks.ts:14,19. Fix: list unpriced options as a separate catalogue note, not a job for today.
6. **The Aronium toolbar's "reasons" line reads as a run-on sentence.** Button titles are used as reasons and joined with a space, without saying which button they belong to: "Print the GST invoice of the ticked orders, or the selected one Items, quantities and the ship-to address…". It shows on the phone above the orders. aronium-kit.tsx:65,89. Fix: prefix each reason with its button label, and use only `reason`, not `title`.
7. **Cancelling a new FAQ or menu link throws away the typing without asking**, while a new banner and every Aronium panel ask first. pages/page.tsx:342; menus/page.tsx:109. Fix: `askDiscard(...)` as banners/page.tsx:257 does.
8. **The two designs follow different steps:**
   - New banner: hidden in Legacy, shown in Aronium (banners/page.tsx:33 vs AroniumBanners.tsx:55).
   - The Shown switch saves at once in Aronium's banner and menu panels but waits for Save in Aronium's FAQ panel (AroniumPages.tsx:464).
   - Report groups differ: Discounts sit under Till in Legacy and under Sales in Aronium; Places sits under Sales in Legacy and under Delivery in Aronium (report-groups.ts:5-12 vs AroniumReports.tsx:29-39).
   - The Orders tabs differ (see the table).
9. **The Aronium "Add user" panel shows an "Active" switch that does nothing:** a new user is added active even with it off. AroniumUsers.tsx:203,214,244. Fix: hide the switch for a new user.
10. **Buttons that can never be used:** "Reset password" (Users) and "Save" (Security) are always disabled and their notes always show. AroniumUsers.tsx:129,323. Fix: drop them and keep the notes.
11. **Disabled Aronium toolbar buttons lose their name for screen readers.** The title replaces it ("Pick a row in the list first" instead of "Edit"). aronium-kit.tsx:84. Fix: use `aria-label={label}` and put the reason in `aria-description`.
12. **Home task links drop `?demo` / `?look`.** They are raw hrefs, so a design preview or the demo falls back to the saved design or to the sign-in screen. AroniumDashboard.tsx:104; admin/page.tsx:260,272,290,297. Fix: wrap them in `adminHref()`.
13. **Aronium phone bar:** the search box shrinks to "Sear" and the page title is hidden. AroniumShell.tsx:86-93. Not measured precisely.
14. **The Aronium dashboard contradicts itself:** "Total Sales 0" for 2026, with every monthly bar 0, while today's "Total Sales (Amount)" shows 50. AroniumDashboard.tsx:69-70 vs :218. Not verified: it may come from the live analytics function, not the page.
15. **A staff account's first sign-in can land on a customer screen:** "So we know who to deliver to … Start shopping", which also asks for a date of birth. Onboard.tsx:342-377. Fix: when `next` starts with /admin, use staff wording or skip the step. Not run live.

## 3. Safety list

**Legacy**
- Typed FAQ, page or post edits are lost on a tab chip or same-page menu link, with no question (confirmed).
- Cancel on a new FAQ or new menu link discards the typing without asking.
- An FAQ with an empty answer can go live.
- A new banner is prefilled "New banner", so ticking On the homepage publishes a banner with that placeholder heading (misleading default).
- The default role for a new staff member is "Storefront manager", which is safe.
- Deletes of banners, menu links and FAQs happen at once, with Undo; pages ask "Delete for good". Acceptable.

**Aronium**
- The FAQ panel crashes the whole page on open or typing, and any typed question is lost (confirmed).
- Pages, Blog, FAQs and Search listings sub-tabs and the menu's same-address links unmount open work without asking (same code as Legacy).
- An FAQ with an empty answer can go live.
- The "Active" switch on Add user is ignored (misleading control).
- Deletes of banners, menu links and FAQs happen at once, with Undo. Delete user asks first. Acceptable.

**Not verified live:** sign-in (no test login), adding a staff member and saving settings (demo writes to the live database), production behaviour of the FAQ crash (only the dev server was run), and the cause of the dashboard total mismatch.
