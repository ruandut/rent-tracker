# 0016 — Monthly rent invoices, on their own or with the municipal charges, emailed to the tenant

- **Status:** Done (2026-12-05; past months added 2026-12-06)
- **Depends on:** 0003 (mail settings), 0013, 0014
- **Django apps:** `invoices`, `notifications`
- **Touches:** frontend / backend / jobs
- **Release:** minor (migration `invoices.0003`); no new Compose contents. Past months
  (2026-12-06): no migration, no new Compose contents.

## Why
Invoices exist only for municipal bills (0013). Rent is the bigger, steadier amount: Ruan wants
each tenant invoiced for their rent automatically every month (e.g. Unit 24, R8 000), on a day
Ruan chooses, and wants the app to email it to the tenant instead of downloading and sending
the PDF by hand. Asked for on 2026-12-05.

## Scope
- In: a rent schedule per unit (amount, day of the month, due date, start and optional end);
  a monthly invoice made from it by the worker; emailing an invoice, with its PDF attached, to
  the unit's tenant, by hand from any invoice or automatically when a rent invoice is made;
  rent invoices on `/invoices` alongside the bill ones, marked paid the same way; a per-unit
  choice to put the unit's municipal charges on its rent invoice instead of a separate one.
- Out (later specs): yearly escalation (Ruan edits the amount when it changes); pro-rating a
  part month; combining the owner's invoice with anything; reminders for overdue
  invoices; recording the payment in the ledger automatically; Telegram delivery of invoices.

## Design notes

### Model

`RentSchedule(TenantModel)`, one per rental unit (`realm_unique` on the unit):

| Field | Notes |
|---|---|
| `rental_unit` | FK, RESTRICT |
| `amount` | Rent per month, incl. anything else; no VAT (residential rent is exempt) |
| `description` | The invoice line, default "Rent" → printed as "Rent, December 2026" |
| `issue_day` | 1–28, or 0 = the last day of the month |
| `due_days` | Days after issue it's due; default 7 |
| `starts_on` | The first month invoiced is the one containing this date |
| `ends_on` | Optional; no invoices for months after it |
| `email_automatically` | Off by default: when on, each new invoice is emailed to the tenant |
| `combine_municipal` | Off by default (separate invoices). On: the unit's municipal share goes on its next rent invoice |
| `is_enabled` | Pausing keeps the schedule without making invoices |

`Invoice` changes (`invoices.0003`):
- `kind`: `bill` | `rent`, so lists can filter and the UI can label them.
- `bill` becomes nullable; a check constraint keeps it set on bill invoices and empty on rent
  ones. `rent_schedule` is a new FK, SET_NULL, so a rent invoice outlives its schedule.
- One rent invoice per (schedule, period), so the worker can't make a month twice.
- `emailed_at`, `emailed_to`, `email_error`: the last send.
- Numbers share the month's sequence with bill invoices (`2026-12-04`), so every invoice in a
  realm still has one unique number.

Editing a schedule changes future invoices only. An unpaid rent invoice can be edited (amount,
description, due date) or deleted from `/invoices`, unlike a bill's; a paid one can't.

### Rent and municipal charges on one invoice

Each unit's rent settings choose **Municipal charges: separate invoice** (the default, as
0013 works today) or **add to the rent invoice**. When adding:

- **Saving a bill doesn't invoice that unit separately.** Its share **waits** for the unit's
  next rent invoice. The bill page shows it as "Goes on Unit 24's rent invoice of 25 December"
  instead of a number. A `CombinedShare(bill, rental_unit, invoice)` row records this, with
  `invoice` empty while it waits; (bill, unit) stays unique across it and separate invoices.
- **On the rent day** the invoice takes the rent line, then every waiting share's lines under
  the bill's month ("Municipal charges, November 2026"), with their VAT. It has the rent's
  number and due date. A bill saved after the rent day waits for next month's rent invoice.
- **Invoice separately now:** a waiting share can be sent out on its own from the bill page,
  as a normal bill invoice, when it shouldn't wait a month.
- **Editing the bill later** follows 0013's rule: the combined invoice's municipal lines update
  while it's unpaid; if it's paid, the save is refused with "Unit 24's invoice 2026-12-04 is
  marked paid". Deleting the bill takes its lines off an unpaid combined invoice and is refused
  when it's paid.
- **Changing the setting** only affects bills saved afterwards. Turning it off sends any
  waiting shares out as separate invoices straight away; invoices already made stay as they are.
- The owner's invoice is always separate.
- An unpaid combined invoice's rent line can be edited; its municipal lines change only through
  their bill.

### Jobs

`make-due-rent-invoices`, a Hatchet task in `apps/invoices/tasks.py`, runs hourly across every
realm. For each enabled schedule whose issue date for the current month (Africa/Johannesburg)
has arrived and that has no invoice for this month, it makes one, and if
`email_automatically` is on, emails it. It only makes the **current** month: if the worker was
down on the day, it catches up later that month, but never back-fills earlier months. The
unique (schedule, period) constraint is what stops a double invoice; it uses
`select_for_update(skip_locked=True)` as summaries do.

Saving a schedule runs the same step for it straight away, so one set up after this month's day
has passed makes this month's invoice at once (see Decisions). A schedule remembers the last
month it invoiced, so deleting an unpaid rent invoice doesn't make the worker issue it again.

### Email

- Sent through the realm's mail settings (Summaries → Delivery, 0003), from its from address,
  to the unit's `tenant_email`. Reply-To is the invoice template's email when it has one.
- Subject "Invoice 2026-12-04 from <template's From name>"; a short plain-text body with the
  amount, due date and the payment reference; the PDF (0014) attached.
- `POST /api/invoices/{id}/email/` `{to?}` sends it now; `to` defaults to the tenant's email.
  It works for bill and rent invoices; the owner's invoice needs a `to`.
- A failure (no mail settings, no tenant email, SMTP refused) is shown on the invoice and, for
  the button, returned as the error. The invoice is still made.

### API
- `GET/POST/PATCH/DELETE /api/rent-schedules/`, realm-scoped. Deleting a schedule keeps its
  invoices.
- `GET /api/invoices/` gains `kind=bill|rent`. A combined invoice is `rent`, with
  `bills`: the bills whose charges are on it.
- `GET /api/invoices/?bill=<id>` also returns the combined invoices holding that bill's lines,
  and the bill page gets its waiting shares from `GET /api/bills/{id}/waiting-shares/`.
- `POST /api/bills/{id}/waiting-shares/{unit}/invoice-now/` sends a waiting share out alone.
- `POST /api/rent-schedules/{id}/invoice-month/` `{period}` makes the rent invoice for an
  earlier month by hand; each schedule lists the months that can still be invoiced in
  `past_months` (before this month, covered by the rent, no rent invoice yet; newest first).
- `PATCH`/`DELETE /api/invoices/{id}/` allowed for unpaid rent invoices only; still 405 for bill
  invoices.
- `POST /api/invoices/{id}/email/`.
- Realm-isolation tests: schedules hidden and 404 across realms; a schedule can't name another
  realm's unit; another realm's invoice can't be emailed.

### UI
- **Units page:** each unit gets a **Rent** section: amount, "Invoice on the [25th ▾] of each
  month", due after N days, start/end, "Municipal charges: separate invoice / add to the rent
  invoice", "Email it to the tenant automatically" (disabled with a
  hint when the unit has no tenant email or the realm has no mail settings), and the next
  invoice's date, e.g. "Next invoice: 25 December 2026". Once saved, the dialog has **Invoice a
  past month**: a month picker and **Make invoice**, for months the worker never invoiced.
- **Invoices page:** a Rent / Municipal chip on each row and a kind filter. Rent rows open an
  edit dialog instead of a bill. Every row gets **Email** beside **PDF**, with a confirm
  ("Send invoice 2026-12-04 to tenant@example.com?"), and shows "Emailed 25 Dec" or the error.
- The bill page's invoice rows get the same Email action; a waiting share shows which rent
  invoice it goes on, with **Invoice separately now**.
- One-line rows with `flexCell`, stacked cards on phones, colours for light and dark.

## Scenarios

The examples use Unit 24, R8 000 a month, invoiced on the 25th, due 7 days later, tenant
`tenant@example.com`.

### AT-0016-01 — The invoice is made on the chosen day
- Given Unit 24's rent schedule starts in December
- When the worker runs on 24 December
- Then there's no rent invoice
- When it runs on 25 December
- Then there's one unpaid invoice for Unit 24: "Rent, December 2026", R8 000.00, issued 25
  December, due 1 January, numbered in December's sequence

### AT-0016-02 — Only once a month
- When the worker runs again on 25 and 28 December
- Then Unit 24 still has one December rent invoice

### AT-0016-03 — "Last day" follows the month
- Given a schedule on the last day of the month
- Then February's invoice is made on 28 February and March's on 31 March

### AT-0016-04 — A missed day catches up, but not earlier months
- Given the worker was down from 20 November to 3 December
- When it runs on 3 December
- Then November gets no invoice, and December's is made on the 25th as usual

### AT-0016-05 — Paused and ended schedules make nothing
- Given a paused schedule, or one that ended in November
- Then no December invoice is made

### AT-0016-06 — Changing the rent affects later months
- Given December's invoice is made
- When I change the rent to R8 400
- Then December's stays R8 000 and January's is R8 400

### AT-0016-07 — Emailed automatically
- Given "Email it to the tenant automatically" is on and mail is set up
- When December's invoice is made
- Then tenant@example.com gets "Invoice 2026-12-04 from …" with the PDF attached, and the
  invoice shows when and to whom it was emailed

### AT-0016-08 — Not emailed unless asked
- Given automatic email is off
- When December's invoice is made
- Then nothing is sent

### AT-0016-09 — Email any invoice by hand
- When I press Email on a municipal or rent invoice
- Then the tenant gets it with its PDF, and it shows as emailed

### AT-0016-10 — A failed email is shown, the invoice stays
- Given the unit has no tenant email, or mail isn't set up
- When the invoice is made or I press Email
- Then the invoice exists, and I'm told why it wasn't sent

### AT-0016-11 — Unpaid rent invoices can be edited; paid ones can't
- When I change an unpaid rent invoice's amount or delete it
- Then it changes
- When it's paid
- Then editing or deleting it is refused, and bill invoices still can't be edited directly

### AT-0016-12 — Rent invoices are listed with the others
- Then `/invoices` lists rent and bill invoices, filterable by kind, and rent invoices are
  marked paid the same way

### AT-0016-13 — Another realm can't see or use it
- Given a schedule and invoice in another realm
- Then I can't list, open, change or email them, and my schedule can't name their unit

### AT-0016-14 — Separate invoices by default
- Given Unit 24 keeps municipal charges separate
- When I save November's bill and December's rent invoice is made
- Then Unit 24 has a municipal invoice and a rent invoice, each with its own number

### AT-0016-15 — Combined: the share waits for the rent invoice
- Given Unit 24 adds municipal charges to its rent invoice
- When I save November's bill on 10 December
- Then Unit 24 gets no separate invoice, and the bill shows its share going on the rent invoice
  of 25 December; the other units and the owner are invoiced as usual

### AT-0016-16 — Combined: one invoice with rent and charges
- When December's rent invoice is made
- Then it has "Rent, December 2026" and the November municipal lines with their VAT, one
  number, the rent's due date, and a total of the two

### AT-0016-17 — Combined: a late bill goes on next month's
- Given November's bill is saved on 27 December, after the rent invoice
- Then its share waits for January's rent invoice

### AT-0016-18 — Combined: invoice a waiting share now
- When I press Invoice separately now on Unit 24's waiting share
- Then it gets a normal municipal invoice, and the next rent invoice doesn't include it

### AT-0016-19 — Combined: editing the bill updates or is refused
- Given December's combined invoice holds November's lines
- When I change Unit 24's share while the invoice is unpaid
- Then the invoice's municipal lines and total update, keeping its number
- When it's paid and I change the share or delete the bill
- Then I'm told "Unit 24's invoice 2026-12-04 is marked paid", and nothing is saved

### AT-0016-20 — Switching back to separate sends out what's waiting
- Given Unit 24's share of November's bill is waiting
- When I switch Unit 24 to separate invoices
- Then that share gets its own municipal invoice straight away

### AT-0016-21 — A deleted rent invoice isn't made again
- Given December's rent invoice is made
- When I delete it and the worker runs again in December
- Then there's still no December rent invoice

### AT-0016-22 — Set up after the day, this month's is made at once
- When I set Unit 24's rent on 27 December, invoiced on the 25th
- Then December's invoice is made straight away, issued 27 December and due 3 January, and the
  next one is shown as 25 January

### AT-0016-23 — Deleting a bill takes its charges off an unpaid rent invoice
- Given December's combined invoice holds November's lines and is unpaid
- When I delete November's bill
- Then the invoice is back to the rent alone

### AT-0016-24 — Invoice a past month and mark it paid
- Given Unit 24's rent from 1 September, set up on 6 December
- When I invoice September from the rent dialog
- Then September's invoice is made: number 2026-09-01, issued 25 September, due 2 October,
  R8 000 of rent
- And I can mark it paid on 28 September, and only October and November are still offered

### AT-0016-25 — Only earlier months the rent covers, once each
- Given Unit 24's rent from 15 September until 31 October, and September invoiced
- When I try to invoice September again, December, January, August or November
- Then each is refused with the reason, and September's is still the only rent invoice

### AT-0016-26 — A past month has the rent alone and isn't emailed
- Given Unit 24 combines municipal charges, emails automatically, and has a share waiting
- When I invoice October by hand
- Then October's invoice has only the rent and isn't emailed, and the share still waits for
  December's invoice, which the worker makes and emails on the 25th as usual

### AT-0016-27 — One broken rent doesn't stop the others
- Given a rent whose invoice can't be made, in any realm
- When the worker makes the invoices that are due
- Then every other due invoice is made; the broken one is logged and tried again next hour

## Decisions
Ruan answered on 2026-12-05:
- Automatic email is a per-unit switch, off by default, so the first invoice can be checked.
- The due date is a number of days after the invoice, 7 by default.
- Rent invoices share the month's number sequence with bill invoices. Ruan also asked to choose
  per unit whether rent and municipal charges are one invoice or separate; see "Rent and
  municipal charges on one invoice".
- A schedule set up after this month's day has passed makes this month's invoice straight away.
- Every invoice email is BCC'd to the realm's from address, as a record.
- Deleting a schedule keeps its invoices.

On 2026-12-06 Ruan needed the last three months invoiced and marked paid, which the worker
never back-fills. Agreed: earlier months can be invoiced by hand from the rent dialog, one at a
time, dated on that month's invoice day, with the rent alone and without emailing; marking them
paid is the usual Mark paid.

## Implementation notes

Built as designed, with the three scenarios 21–23 added while building: they pin down the
approved answers (straight away after the day; deleting keeps things as they are) that the
first draft described but had no scenario for.

- **Code:** `apps/invoices/models/` (`RentSchedule`; `CombinedShare`; the invoice's `kind`,
  `rent_schedule` and email fields; `Invoice.update_charges` keeps a rent invoice's municipal
  lines in step and refuses over a paid one), `services.py` (making rent invoices, sending a
  waiting share out, switching combining off; bills route a unit's share to a waiting
  `CombinedShare` when its rent combines charges), `emailing.py`, `tasks.py`
  (`make-due-rent-invoices`, hourly), migration `invoices.0003_rent_invoices`.
  `apps/notifications/delivery.send_email` gained attachments, BCC and Reply-To.
  Frontend: `src/components/rent-dialog.tsx` (opened from a Rent column on the Units page),
  `src/components/bill-invoices.tsx` (Email, the kind label, waiting shares on the bill page),
  `src/routes/_app/invoices/index.tsx` (Rent and Municipal filters, the rent invoice dialog).
- **Combined invoices on the bill page** show only that bill's part of the invoice
  (`bill_share_total`), so the "Invoices come to" check against the amount due still holds;
  waiting shares count towards it too.
- **The rent invoice's number** comes from the month it's for (`2026-12-…`), and a bill's
  invoices from the bill's month, in the one shared sequence.
- **Deleting an unpaid combined invoice** puts its municipal shares back to waiting for the
  next rent invoice.
- **Amounts** in the new API fields are numbers, like the rest of the API.
- **Tests:** `apps/invoices/test_rent_invoices.py` (`test_at_0016_01` to `_23`, plus one rent
  schedule per unit); realm isolation in `apps/realms/test_isolation.py`
  (`test_at_0016_13_…`, and rent schedules in the shared list, detail and FK tests).
  345 backend tests pass; `make check` and `vp build` pass.
- **Checked by hand,** in the browser against a copy of the dev database with made-up data:
  the Rent column and dialog on the Units page; the Invoices page with Rent, Rent + municipal
  and Municipal rows, at desktop and 375 px wide (no sideways scrolling; on a phone the label
  is hidden so the unit's name shows); a combined invoice on the bill page; a waiting share with
  Invoice separately now; the Email dialog showing "Email isn't set up yet" without submitting
  the bill form.
- **Run against a real local Hatchet worker:** it registered `make-due-rent-invoices`, and
  running the task made one due invoice.
- **Not tested:** an email actually reaching a mail server. Tests use Django's in-memory mail
  backend with the SMTP connection mocked, and the dev setup has no mail server. The hourly cron
  firing on its own (the task was run on demand), and the `web` and `worker` containers, which
  only run for real after a publish.
- **Walkthrough:** the Invoices slide (0015) now shows rent invoices, with new screenshots and
  caption.

### Past months (2026-12-06)
- **Code:** `RentSchedule.past_months` and `check_past_month`, `invoice_past_month` in
  `apps/invoices/services.py` (it and the worker share `InvoiceQuerySet.issue_rent`), the
  `invoice-month` action on `RentScheduleViewSet`, and `past_months` on `RentScheduleSerializer`.
  Frontend: `PastMonth` in `src/components/rent-dialog.tsx`.
- **Why rent alone:** waiting municipal shares belong on the next scheduled invoice, so an old
  month's invoice doesn't pull in bills from later months.
- **Tests:** `test_at_0016_24` to `_26`; `test_at_0016_13_…` also checks another realm's rent
  can't be invoiced for a past month.
- **Checked by hand** in the browser, against the branch's copy of the dev database: the
  Studio's rent from September offered Sep–Nov; Make invoice made 2026-09-01 and the picker
  then offered Nov and Oct; it was marked paid on the Invoices page; the dialog fits a 375 px
  wide screen with no sideways scrolling.
- **Not tested:** nothing new beyond the above; there's no worker or email change.

### One broken rent (2026-12-24)
- **Code:** `make_due_rent_invoices` in `apps/invoices/services.py` catches and logs each rent's
  failure, and reports `failed` beside `made`.
- **Tests:** `test_at_0016_27`, with a total too big to store in another realm. **Not tested:**
  a real worker.
