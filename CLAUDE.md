# APSthai CRM v2

Internal web app for APSthai: students, cases (lead to enrolment), receivables, invoices, payments and staff commission.
The database design is the "APSthai CRM Database Spec" doc. This repo replaces `apsthai/apsthai-crm` (v1, not used).

## Status
The app was cleared on 28 Oct 2026 and is being rebuilt from an empty Next.js project, one screen at a time,
designed by the owner (ครูปอง). The first build is in git history (commit `bcaea13`); do not copy from it unless asked.
The database in Supabase was kept and is the source of truth.

## How we work
- Build only the screen the owner has designed and approved. Do not add screens or features he has not asked for.
- Test every screen yourself end to end (with obviously fake TEST data, deleted afterwards) before showing it.
- Ask before adding any library.
- Anything that can be added can also be deleted while nothing else uses it yet (owner's rule, 17 Nov 2026). Show Delete only then, with a second click to confirm; once used, offer hide / switch off / cancel instead. The database foreign keys are the backstop.

## Stack
- Next.js (App Router), TypeScript, Tailwind CSS v4.
- Supabase project `apsthai-crm-sg` (`qnfenbetcdqwcrlvwffr`, Singapore). Schema in `public`; the v1 tables sit in `legacy` and are not used.
- Hosting: Vercel, region `sin1` (next to the database).

## Test copy (28 Dec 2026)
- Supabase branch "test" (`jriptmdzjtynfqfrsokm`): sample data only, never real students. Every Vercel preview and local run
  uses it; only the production build (`VERCEL_ENV=production`) uses the live database. See `src/lib/supabase/config.ts`.
- New work goes to the test copy first. The owner tries it there and says yes before the migration runs on the live
  database and the pull request is merged. Run the migration first, then merge.
- Migrations from 28 Dec 2026 on are kept in `supabase/migrations`; the earlier ones are only in the live database.

## Auth (owner's decision)
- Staff sign in with a username, no email. Supabase Auth gets `<username>@crm.apsthai.local`; no email is ever sent.
- Logins are created and reset by an admin through the `admin-users` Edge Function. The service role key lives only there.
- Never add Google or any other OAuth provider. Never put the service role key in this repo or in Vercel.

## Database rules
- All data access goes through the user's session, so RLS decides. Do not bypass it.
- Business logic lives in the database (triggers and RPCs): receivables from income terms, success approval, points,
  payouts, merge, anonymize, education roll on 1 July.
- Change the schema only with a new Supabase migration. Every table has a ChangeLog trigger; keep it.
- "Today" is Asia/Bangkok: `today_bangkok()` in SQL.
- Students are often under 18 (PDPA). Never commit real data or exports, never log personal data.

## Types, Work log and leaving (Dec 2026)
- Activity types and piece types (rates, usual people) are lists the owner edits in Admin, Types. Never hard code them.
- The date decides the rate of a Work log item; nobody types it there, not even admin (owner, 28 Dec 2026). New price = new rate in Types.
- Staff see a type only when they are in it (usual person, on an item, or added one); with no type there is no Work log in their menu.
  The database decides (`my_piece_types`). On an item the team picks only from the usual people; admin can add anybody.
- Work log items are written only through `save_work_item` / `delete_work_item`. They keep their own rate and people, go
  straight into a payout round, and lock once that round is checked. A rate used by an item is locked: add a new one.
- `staff.leaving_date` is the first day a person no longer works. Everything follows from it: no access, no new work, and
  a round whose pay day is on or after it is shown but never paid. Use `notLeft(today)` in every list of people to pick.

## Money in (Dec 2026)
- Every receipt / tax invoice is recorded in Financial, Money in, through `save_receipt` / `delete_receipt` only. One receipt has one
  part or several; each part is a row in `payments` (`receipt_id`, `kind`), so pages that add up `payments` keep working.
- The number is `T1` + year + month + 3 digits, in the same month as the date, and is used once. Missing numbers are only a warning.
- Visa needs no invoice: the receipt makes the amount to collect on the case (`receivables.from_receipt`). With no case yet the
  money counts as income and pays no commission until it is linked.
- A visa case is `charged` or `free` (`cases.visa_fee`), chosen only through `set_visa_fee`, before it can be approved. Free needs a
  Study or Summer case of the same student, or admin. A free case has nothing to collect and pays nobody.
- Once the round is checked, only the number and the payer can change. Money that comes in late goes into the next open round.
- Payments from before this page have no receipt.

## Activities and supplier bills (Dec 2026)
- "Activity" is the word, never "Project". Profit = money in without VAT minus costs. The team shares `team_pct` of it; a supervisor
  (off unless ticked) gets `supervisor_pct` of what is left. A loss pays nothing. All the sums are in the view `activity_figures`;
  `activity-form.tsx` repeats them only to show the shares while typing. Change both together.
- Written only through `save_activity`, `close_activity`, `reopen_activity`, `delete_activity`, `save_supplier_bill`, `delete_supplier_bill`.
- Money in comes only from receipts (`payments.activity_id`). A receipt for an activity can also pay an invoice (US Application): the invoice
  closes, and `generate_payouts` gives the case's staff no commission on it. Costs are typed as paid; with the VAT tick they count without VAT.
  Supplier bills are in any foreign currency (`supplier_bills.currency`, never THB). Their lines count in full, tax included, and are never copied into `activity_costs`.
- Closing puts the shares into the payout rounds of that month (team) and quarter (supervisor). A closed activity, its receipts and its
  bills are locked. It can be reopened until a round it is in is checked.
- Staff outside an activity see its name, dates and people, never its money (`sees_activity`, `activity_list`).
- A view does not lend its rights to run functions: never call a `public` function in an `analytics` view, `advisor_ro` cannot run it.

## Pay dates (Dec 2026)
- The rounds are rows in `payout_schedules`, edited in Admin, Pay dates, only through `save_pay_dates`, `add_pay_months` and
  `delete_last_pay_month`. Payouts find their round by `pay_date`, so no two months share one. A 3-month round (`quarterly`: Nov-Jan,
  Feb-Apr, May-Jul, Aug-Oct) always has the team pay date of its last month.

## Corrections (Dec 2026)
- A checked or paid round is never edited. The difference goes into the next open round as an `adjustment` line with a reason
  (`payout_lines.corrects_id` is the line it corrects; empty for somebody who was left out). Written only through `save_correction` /
  `delete_correction`; the database works out the difference and the round.
- A round whose total is below 0 cannot be checked: the rest is taken off in a later round.

## Today and Send work (Dec 2026)
- `/dashboard` is "Today": it takes the place of the staff dashboard, Reminders and Approvals in the menu. Flight Deck is `/flight-deck`.
  `/reminders` and `/approvals` still exist as the lists behind it. "Needs you" and the number on the menu both come from `lib/needs.ts`;
  late, no next step and quiet come from `lib/workload.ts`. Do not count them anywhere else.
- Work about a case is sent in the CRM (`sent_work`), to one person. Written only through `save_sent_work`, `sent_work_step`,
  `delete_sent_work`, `save_work_reply`, `delete_work_reply`. People change and delete only their own replies. Once somebody answered, it is
  cancelled, not deleted.
- It can hold contact details, so the viewer never sees it (like Notes), not in the change log either. `anonymize_student` deletes it.
- `sent_work_seen` is only "when did I last open this", so it has no ChangeLog trigger.

## Case page and phone (Dec 2026)
- On a phone the case page shows one part at a time: every card sits in a `data-part` (work, schools, notes, details) and `case-parts.tsx`
  switches them. A new card needs a `data-part`, or it shows in every part.
- "New" (`new-menu.tsx`) is a menu, not a link. `/cases/add` puts a task or note on a case with the same actions as the case page.

## Team usage and notices (Dec 2026)
- `/team` is for admin only. `staff_days` keeps the days somebody opened the CRM and the last time that day, for 60 days. Never record
  pages, clicks or hours. `staff_days` and `notice_reads` have no ChangeLog trigger on purpose.
- A notice stays on the team's Today until each person presses "I have read this".

## Looks and words (Dec 2026)
- Buttons take their look from `src/components/buttons.ts` (`btn` 40px, `btnSmall` 32px in table rows and headers) or `Submit`. Never write button classes by hand.
  One navy button for the main job of a form or page, white for the rest, red words for delete. Cancel then Save, on the right.
- Anything that deletes, removes or cancels goes through `DeleteButton`: it asks on the spot, "Yes, delete / No" or "Yes, <action> / No".
- "Save changes" when editing; the action's name when adding ("Add note"). "+ New" is only for a case or an activity, "+ Add" for a row in a page.
- After an action, redirect with a word `Flash` knows (`ok=deleted`, `ok=sent`...). Words: "Next step", "No update for 14 days", "Every 3 months", "Without VAT", "Locked: reason".
- One edit form opens under the row that was pressed. Only Money in and Supplier bills open in the form at the top, whose heading names the item.
- Filters use `AutoSubmit`: they apply at once, no Show button. A select inside it needs its value as `key`.
- Marking a task as done always asks for the next step (`Ask` in `todo-list.tsx`). When something is due: `WhenPick`. A student or a case: `FindPick`. People: `PeoplePick`.
- A field that may stay empty says "(optional)" in its label; no `*`.
- Statuses use `Pill`: red past due, yellow waiting, blue being done, green done or paid, grey closed. Errors: `ErrorBox`, above the save button. Empty lists: `Empty`.
- Pages that collect or pay money show 2 decimals (`baht`, `money`); Flight Deck and Targets whole baht. Numbers in summary tiles are 28px (`Tile`).
- On a phone, a table people open often becomes cards (`md:hidden` beside `hidden md:block`). Admin tables may scroll sideways, with the name and Edit kept in sight (`components/table.ts`).
- A wide table sits in `relative overflow-x-auto` (both), or the whole page scrolls sideways on a phone.

## Roles
- `staff`: own cases. `admin`: everything. `viewer` (owner-approved 18 Nov 2026, for the advisor): sees every page admin sees,
  changes nothing, never sees contact details. In the database a restrictive policy on every table refuses any insert,
  update or delete by a viewer, and contacts are closed to viewers. In the app, `seesAll(me)` opens a page to admin and
  viewer, actions stay admin-only, and `ReadOnlyGuard` disables every saving form for a viewer; mark buttons that only
  start an edit with `data-edit` so they are hidden. A new table gets the viewer policies by repeating the loop in
  migration crm_v2_viewer_role.

## Advisor connector (owner-approved 17 Nov 2026)
- `/api/mcp/[token]` is a read-only MCP connector for the organisation's advisor (Bee7). It checks `ADVISOR_MCP_TOKEN`
  and connects to Postgres as `advisor_ro` via `ADVISOR_DATABASE_URL` (the `pg` library), never with Supabase keys.
- `advisor_ro` can only SELECT the views in schema `analytics` (default privileges grant new views automatically).
  The grant is the real guard; never grant it anything in `public`. Each query also runs alone in a READ ONLY transaction.
- The views run as their owner, so the advisor sees what the owner sees, EXCEPT contact details: never put phone, email,
  LINE, date of birth, parents / guardians, family payer names, referrer names or usernames in `analytics`.
  Change the views only with a migration.
- Never log query text, parameters or rows from the connector. Tool errors go back to the caller, not to logs.

## Before a PR
`npm run lint` and `npm run build`.
