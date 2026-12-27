# 0017 — Invoices made by hand, with their own lines; paid invoices can be reopened

- **Status:** Done (2026-12-06)
- **Depends on:** 0013, 0014, 0016
- **Django apps:** `invoices`
- **Touches:** frontend / backend
- **Release:** minor (a feature, with a migration); new Compose contents: no

## Why
Every invoice today comes from a municipal bill or a unit's rent schedule. Ruan also needs to
invoice for anything else (a deposit, a repair, a late fee, a one-off charge) from the Invoices
page, choosing which invoice template it goes out on and writing its lines. And once an
invoice is marked paid, the Invoices page has no way back: **Mark unpaid** exists only on a
bill's page, and rent invoices can't be reopened at all, so a mistaken payment can't be
corrected. Asked for on 2026-12-06.

## Scope
- In: a **New invoice** flow on the Invoices page: who it's for, which invoice template it
  uses, its month, dates and free line items; editing and deleting it while unpaid; **Mark
  unpaid** and **Change payment** (paid date, ledger payment) on every paid invoice, wherever
  it's listed; editing a hand-made or rent invoice once it's unpaid again.
- Out (later specs): saved line-item presets ("Deposit", "Late fee"); recurring hand-made
  invoices (rent schedules cover monthly ones); credit notes; editing a bill's invoices other
  than through the bill.

## Design notes

### Model
`Invoice.Kind` gains `CUSTOM` ("Other" in the UI). A custom invoice has no bill and no rent
schedule. New fields, used by custom invoices only:

- `template`: FK to `InvoiceTemplate`, nullable, `SET_NULL`. The PDF uses it when set, else
  falls back to today's rule (the unit's template, else the default), so a deleted template
  doesn't break old invoices.
- `party_name`, `party_email`, `party_address`: who it's for when it isn't a unit
  (open question 2).

Lines keep the shape bill and rent lines use (`section`, `charge_type: "custom"`,
`description`, `amount_excl`, `vat`, `total`, …), with `quantity` and `unit_price` added.
Totals are summed on the server; amounts are never taken from the client's totals.

Numbering: the month's shared sequence (`2026-12-05`), like bill and rent invoices.

### Paid invoices
- **Mark unpaid** (the existing `POST /api/invoices/{id}/unpay/`) on every paid row of the
  Invoices page, and in the rent and custom invoice dialogs.
- **Change payment**: the Mark paid dialog opened on a paid invoice, to change the paid date or
  the ledger payment. Uses the existing `pay` action, which already overwrites both.
- A paid invoice's contents stay locked: to change lines or amounts, mark it unpaid first
  (open question 3). Bill invoices still change only through their bill.

### API
- `POST /api/invoices/` `{kind: "custom", rental_unit | party_*, template, period, issued_on,
  due_on, lines: [{description, quantity, unit_price, vat_rate}], notes}` makes one; it's
  refused today for every kind, and stays refused for `bill` and `rent`.
- `PATCH`/`DELETE /api/invoices/{id}/` for unpaid custom invoices, as for rent ones.
- `template`, `party_*` added to the invoice's fields.
- Realm isolation: another realm's template or unit can't be named; their custom invoices
  stay out of lists and 404.

### UI
- **Invoices page:** a **New invoice** button in the page header opens a dialog:
  - **For:** a unit (its tenant's name and email filled in), or someone else (name, email,
    optional address).
  - **Template:** the realm's invoice templates; defaults to the unit's template, else the
    default.
  - **Month**, **Invoice date** (today), **Due date** (7 days later).
  - **Lines:** description, quantity (1), unit price, VAT (none or 15%); add and remove rows; a
    running total.
  - **Notes**, then **Make invoice**. The new invoice opens with **PDF** and **Email**.
- Custom rows show an **Other** chip, and the Show filter gains **Other**. Clicking a custom
  row opens the same dialog to edit it (read-only when paid, with **Mark unpaid**).
- Paid rows get a **Paid ▾** menu: **Change payment** and **Mark unpaid**.
- Line rows stack on a phone; no sideways scrolling; colours for light and dark.

## Scenarios

The examples use Unit 24 (tenant `tenant@example.com`) and an invoice template "Oak Street"
with bank details.

### AT-0017-01 — Make an invoice by hand
- When I make an invoice for Unit 24 on the "Oak Street" template, for December 2026, with
  "Key replacement" 1 × R350 and "Call-out" 1 × R500
- Then invoice 2026-12-0N is listed as Other, unpaid, for R850, due 7 days after today

### AT-0017-02 — Its PDF uses the chosen template
- Given Unit 24's own template is "Default" and I chose "Oak Street"
- When I download the invoice's PDF
- Then it shows Oak Street's name and bank details and both lines

### AT-0017-03 — Quantities and VAT add up on the server
- When a line is 3 × R100 at 15% VAT
- Then it's R300 excluding VAT, R45 VAT, R345 in total, whatever totals the client sent

### AT-0017-04 — An invoice for someone who isn't a unit
- When I make one for "J Builder", `j@example.com`
- Then it's listed under J Builder, and Email sends it to `j@example.com`

### AT-0017-05 — Edit or delete it while unpaid
- Given the hand-made invoice is unpaid
- When I change a line, or delete it
- Then the total and PDF follow, or it's gone

### AT-0017-06 — Mark unpaid from the Invoices page
- Given a bill invoice, a rent invoice and a hand-made invoice are marked paid
- When I choose **Mark unpaid** on each from the Invoices page
- Then each is unpaid again, with its paid date and ledger payment cleared

### AT-0017-07 — Change a payment
- Given an invoice marked paid on 3 December
- When I change its payment to 5 December
- Then it shows "Paid 05 Dec 2026"

### AT-0017-08 — A paid invoice's contents stay locked
- Given a hand-made or rent invoice is marked paid
- When I try to change its lines or delete it
- Then it's refused with "Mark it unpaid first", and once it's unpaid I can

### AT-0017-09 — Bills and rent can't be made by hand
- When the API is asked to make a `bill` or `rent` invoice directly
- Then it's refused, as today

### AT-0017-10 — Another realm can't see or use it
- Given another realm has a template, a unit and a hand-made invoice
- When I make an invoice naming their template or unit, or list, open, edit, unpay or email
  theirs
- Then it's refused or 404, and nothing of theirs changes

### AT-0017-11 — The dialog works on a phone (checked by hand)
- At 375 px wide, the New invoice dialog's lines stack, nothing scrolls sideways, and it reads
  in light and dark mode

## Open questions (answered; see Decisions)
1. **"Custom template":** I've read this as choosing one of your **invoice templates** (who
   it's from, bank details) and then writing the lines freely. Or did you mean **saved
   line-item presets**, e.g. a "Deposit" template that fills in its lines? Recommended: the
   invoice template now, presets as a later spec.
2. **Who it's for:** a unit, or anyone (name, email, address) too? Recommended: both.
3. **Editing a paid invoice:** recommended: **Mark unpaid** and **Change payment** everywhere,
   but lines and amounts change only after marking it unpaid, so a paid invoice can't quietly
   change under its payment. Or should paid invoices be editable directly?
4. **VAT:** per line, none or 15%? Recommended: yes, defaulting to none, as rent has none.
5. **Quantity × unit price** per line, or just a description and amount? Recommended: quantity
   × price, defaulting to 1.

## Decisions
On 2026-12-06 Ruan accepted every recommendation:
1. "Custom template" means choosing one of the realm's invoice templates; the lines are written
   freely. Saved line-item presets are a later spec.
2. An invoice can be for a unit or for anyone (name, email, optional address).
3. Paid invoices get Mark unpaid and Change payment everywhere; their lines and amounts change
   only once they're unpaid.
4. VAT is chosen per line, none or 15%, defaulting to none.
5. Each line is quantity × unit price, the quantity defaulting to 1.

## Implementation notes
Built as designed. One change from the draft: AT-0017-05 no longer says a deleted invoice's
number isn't reused. Numbers are the month's lowest free one, as for bill and rent invoices
since 0013, so a deleted number can be taken again; keeping gaps would need a counter per
month for every kind, which is a change of its own.

- **Code:** `apps/invoices/models/` (`Invoice.Kind.CUSTOM`, `template`, `party_*`, the
  `custom_invoice_has_party` check, `party`/`recipient_email`/`is_owners`, `subject` for
  hand-made invoices, `edit_custom`), migration `invoices.0004_custom_invoices`, `querysets.py`
  (`issue_custom`, and `for_invoice` preferring the chosen template), `lines.py` (`custom_line`:
  amounts always worked out on the server), `serializers.py` (`CustomInvoiceSerializer`),
  `views.py` (`POST /api/invoices/` for `kind: "custom"` only; PATCH/DELETE for unpaid hand-made
  invoices; the owner filter leaves them out), `pdf.py` (bill-to for someone who isn't a unit;
  quantity × price and VAT rate under a line), `emailing.py` (their email and greeting).
  Frontend: `src/components/custom-invoice-dialog.tsx` (New invoice, and opening one),
  `src/components/bill-invoices.tsx` (`PaidMenu` with Change payment and Mark unpaid, used on
  the Invoices page and a bill's page; `useUnpay`; `PayDialog` changes an existing payment;
  the Other chip), `src/routes/_app/invoices/index.tsx` (New invoice, the Other filter, Mark
  unpaid in the rent invoice dialog).
- **Templates:** when the dialog's template isn't picked by hand, it follows the chosen unit's
  template, else the default, and is saved on the invoice, so the PDF keeps it.
- **Tests:** `apps/invoices/test_custom_invoices.py` (`test_at_0017_01` to `_09`);
  `test_at_0017_10_…` in `apps/realms/test_isolation.py`, with a hand-made invoice added to
  the other realm. 365 backend tests pass; `make check` and `vp build` pass.
- **Checked by hand (AT-0017-11 and the flows),** in the browser against the branch's copy of
  the dev database: made an invoice for the Studio with "Key replacement" 1 × R350 and "Paint"
  3 × R100 at 15% VAT (R695, as the server worked it out), which stayed open with PDF and Email;
  marked it paid, then Mark unpaid from the row's Paid menu without opening the row; changed a
  paid rent invoice's payment from 4 to 5 November; the dialog with "Someone else" and two
  lines at 375 px wide (lines stack, no sideways scroll); the table in light and dark mode.
- **Not tested:** emailing a hand-made invoice through a real mail server (the tests use
  Django's in-memory backend, as in 0016).
