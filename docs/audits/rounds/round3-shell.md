# Round 3 audit: shell, storefront, settings, team, reports

Method: code traced file:line; running app checked in my own tab (demo, both designs). Live-DB saves avoided. The banner re-show bug was reproduced in demo (in-memory data). The phone layout was checked in code only: the window resize and iframes did not work in this browser. "Live" means visible to a shopper.

## 1. Tasks

| Task | Legacy | Aronium | What still makes it long (file:line) |
|---|---|---|---|
| Know what needs doing today | 1 | 1 | Home/Dashboard. Fine. home-tasks.ts:11 shared |
| Find any page | 2 | 2 | Type + pick result (AdminSearch.tsx:283). Fine |
| See how many orders wait per job | 1 | 1 | Legacy: tree counts on every page (AdminNav.tsx:65-74). Aronium: counts only on Orders tabs (AroniumShell.tsx:169-181). "Delivery problems" has no count in either menu (nav-data.tsx:42, aronium-menu.tsx:240) |
| Open orders on a phone | 1 | 1 | Section strip: AdminNav.tsx:52 / AroniumShell.tsx:157. Not verified live |
| Find staff settings | 1 | 1 | Settings > Team and roles / Users & security |
| Sign in and land in the admin | 4 | 4 | Sign in, email, Continue, 6-digit code (auto-checks) (RequireAdmin.tsx:106, Onboard.tsx:276). Signing in from the shop (no ?next) lands on /account, not the admin (Onboard.tsx:388) |
| Add a staff member | 3 | 3 | Menu, email, Add (+1 to pick a role other than Storefront). Person must already have a shop account (team/page.tsx:211, AroniumUsers.tsx:163) |
| Edit an FAQ | 3 | 4 | Aronium must open a panel first (AroniumPages.tsx:398-406); Legacy edits in place (storefront/pages/page.tsx:417-440) |
| Change shipping settings | 3 | 3 | Menu, field, Save. Same page in both (settings/page.tsx:724) |
| Run a report | 2 | 2 | Menu, pick report (reports/page.tsx:116 / AroniumReports.tsx:79) |
| Add a banner, live | 4 | 4 | Menu, Add/New banner, heading, Save and show |
| Add a menu link, live | 4 | 4 (+1 for Footer tab) | Menu, Add, pick page (fills words), Save and show. Saved, but the owner's own shop tab won't show it (problem 2) |
| Add an FAQ, live | 5 | 5 | Menu, Add, question, answer, Save and show |

## 2. Problems, worst first

1. **Aronium: Save switches a banner back on, or off, without asking (VERIFIED in demo).** Open a shown banner, switch it off (saves at once), edit the heading, Save. The banner is back on the homepage and the toast only says "Banner saved". Cause: `save()` defaults to `base.is_visible`, which never takes in the switch (AroniumBanners.tsx:170, 239-245). The reverse also happens: a hidden banner switched on, then edited and saved, is hidden again. Fix: update `base.is_visible` in the switch handler, or save `d.is_visible`.
2. **Aronium menus have the same fault (code).** For an existing link, Save writes `is_visible: m.is_visible`, the value when the panel opened (AroniumMenus.tsx:167, 193-196). A link hidden in the panel comes back on Save. Fix: keep the switch's value as saved state.
3. **New or changed menu links don't show in the owner's own shop tab.** The shop keeps menus in sessionStorage and a module promise, and nothing refreshes or clears them (SiteExtras.tsx:31-40). After "added to the header", View shop still shows the old menu until a new tab. Reloading doesn't help. Fix: fetch fresh in the background like the look does (SiteExtras.tsx:54-62), or clear `bj-menus` on save.
4. **Demo mode writes the team to the live database.** The team list is sample data in demo, but Add, Remove, Change role and Keep out of analytics call the live RPCs (team/page.tsx:62-66, 85-88; AroniumUsers.tsx:70-72, 114-116; staff.ts:119-123). Fix: guard with `isAdminDemo()` as content.ts:91,113 does.
5. **"On the homepage" can be wrong.** Banners only show if the homepage's Banners section is on (ShopHome.tsx:71). Neither banners page checks this, but both say "Banner added and on the homepage" (banners/page.tsx:158, AroniumBanners.tsx:186). Not verified whether the section is off now. Fix: check home_sections and warn.
6. **Aronium Dashboard shows false zeros while it loads.** Monthly sales 0, Total 0 and "No data to display" show until the data arrives (seen: about 1-2 seconds of zeros, then ₹671K). A failed `homeCounts()` is swallowed, so the to-do line says "Loading." for ever with no error (AroniumDashboard.tsx:50, 99). Fix: show a loading state, and the error when counts fail.
7. **The designs differ on the home page.** Legacy shows Follow-ups and Latest orders (admin/page.tsx:122-170). Aronium's Dashboard shows neither. Fix: add Follow-ups to the Aronium to-do card.
8. **Edit an FAQ takes different steps in each design.** Legacy edits in place; Aronium needs a click to open a panel (one more step). Acceptable, but different.
9. **Specific team refusals turn into a generic message.** plain-error.ts:9 maps any 42501 to "Your account isn't allowed to do that". That hides the database's own clear sentences, such as "Only an owner can add, change or remove owners and admins" and "You can't change your own role" (0072_staff_roles.sql). orders/core.ts `errText` keeps them, so the two error translators disagree. Fix: keep sentences our own functions raise, as errText does.
10. **Aronium Users right-click Delete is greyed out with no reason** (AroniumUsers.tsx:109). The toolbar gives one (line 135).
11. **Some Legacy links drop ?demo / ?look** (they don't use adminHref): team/page.tsx:107,113; settings/page.tsx:331,334,557; reports/page.tsx:144,188,218; SiteHeader.tsx:57,65 (the help link also drops the page's query). In demo this goes to sign-in, and a design preview flips back. Fix: wrap them in adminHref.
12. **Some sign-in errors show raw text.** Onboard.tsx:118,129,147 pass `error.message` straight through. Fix: plainError.
13. **Remove picture works differently from upload.** Upload saves at once; Remove picture waits for Save (banners/page.tsx:255-258, AroniumBanners.tsx:272-275), with no hint. Uploads on a cancelled new banner stay in storage.
14. **Aronium's signed-out and not-on-the-team screens have no frame.** The shop header is hidden by `html[data-adm-shell="aronium"] header.lb` (shells.css:8), so these screens are bare text. Not verified live.

## 3. Safety list

**Legacy**
- Banners, menu links and FAQs delete at once, with Undo in the toast (no question). OK. Undo is lost if the toast is missed.
- Typed work is guarded: leave guard, askDiscard and the tab-switch confirm (kit.tsx:63-95). No loss found.
- Settings: a failed delivery-part save names the part. The dirty dot keeps unsaved topics visible. No loss found.
- Demo Team actions write to the live database (problem 4).
- Misleading default: a new staff member gets "Storefront" unless changed (team/page.tsx:23). The default is stated in a code comment only, not on screen.

**Aronium**
- Silent re-show or re-hide of a banner on Save (problem 1, verified).
- Silent re-show or re-hide of a menu link on Save (problem 2, code).
- The Delete key and toolbar Delete remove banners, links and FAQs at once with Undo, no question (AroniumBanners.tsx:94,131; AroniumMenus.tsx:87,120; AroniumPages.tsx:347).
- Staff Delete asks first (AroniumUsers.tsx:185-206). Panels ask before closing with typing (ArPanel `dirty`). The FAQ row switch asks (AroniumPages.tsx:402).
- Demo Team actions write to the live database (problem 4).
- Misleading zeros on the Dashboard while it loads (problem 6).

**Both**
- Menu links look unsaved in the owner's shop tab (problem 3).
- "On the homepage" can be false (problem 5, unverified).

Not verified: phone layout live, sign-out and sign-in flow live (would sign the user out), live saves on Team, Settings and Storefront.
