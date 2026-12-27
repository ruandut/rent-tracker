# 0013 — Invoices from bills, marked paid

- **Status:** Done (2026-12-03)
- **Depends on:** 0012
- **Django apps:** `invoices`, `bills`
- **Touches:** frontend / backend
- **Release:** minor, 0.3.0 with 0012 (`invoices.0001_initial`); no new Compose contents

Planned in 0012's draft spec on 2026-12-03 and built the same day, in two phases: invoices and
the bill page, then the `/invoices` page.

## Why
Once a bill knows who owes what (0012), Ruan needs each unit, and the owner, to get an invoice
for its share, and to know which have been paid. Ruan asked that saving a bill **creates
invoices**: one per unit and one for the owner, shown on the bill, each of which can be
**marked paid**.

## Scope
- In: invoices made when a bill is saved; marking them paid or unpaid, with an optional ledger
  transaction; the Invoices section on the bill page; the `/invoices` page; making invoices for
  bills logged before this.
- Out (later specs): invoice PDFs (0014); emailing or Telegramming invoices to tenants; partial
  payments; creating the income transaction when an invoice is paid.

## Design notes

### Model: new app `apps.invoices`

`Invoice(TenantModel)`:

| Field | Notes |
|---|---|
| `bill` | FK, PROTECT. A bill with a paid invoice can't be deleted. Deleting the bill deletes its unpaid invoices first |
| `rental_unit` | FK, null = the owner's invoice. RESTRICT |
| `number` | `realm_unique`, e.g. `2026-11-01`: the bill's period, then a sequence |
| `period` | The bill's period |
| `issued_on`, `due_on` | `due_on` defaults to the bill's due date (see Decisions) |
| `amount_excl`, `vat`, `total` | |
| `lines` | JSON snapshot: section label, date, description, meter, usage, excl, VAT, total. This is what the invoice said, even if the bill is edited later |
| `paid_on` | Date, null = unpaid |
| `transaction` | Optional FK to a ledger `Transaction`, SET_NULL, same realm |
| `notes` | |

Constraints: one invoice per (bill, unit), and one owner invoice per bill (conditional unique).

### Generation

- A `bill_saved` receiver in `apps.invoices` (same pattern as utilities) makes one invoice per
  share with lines, keyed on (bill, unit). A share with no lines gets no invoice.
- Re-saving updates **unpaid** invoices in place, keeping their numbers. Unpaid invoices for
  shares that are gone are deleted.
- If a save would change a **paid** invoice's lines or total, or remove it, the save fails with
  "Unit 2's invoice 2026-11-02 is marked paid, and this would change it. Mark it unpaid first."
  The receiver raises, so the whole save rolls back.
- Bills saved before this feature get no invoices automatically. Their page offers a
  **Create invoices** button (`POST /api/bills/{id}/invoices/`) that runs the same generation.

### API

- `GET /api/invoices/`: filtered through `apps/core/filters.py` (date range, rental unit), plus
  `status=paid|unpaid` and `owner=true`.
- `GET /api/invoices/{id}/`
- `POST /api/invoices/{id}/pay/` `{paid_on, transaction?}` and `POST /api/invoices/{id}/unpay/`
- `GET /api/bills/{id}/` gains `invoices`: id, number, unit (or null), total, paid_on.
- Invoices aren't edited directly. You edit the bill.
- Realm-isolation tests: lists, detail 404, and `transaction` can't point into another realm.

### UI

- **Template editor:** a "Goes to" select per section (Split between units / One unit… / Owner),
  with a unit picker for One unit. Each item has the same select plus "Same as section".
  Journals get their own row so they can be sent somewhere other than owner.
- **Bill editor:** the Owner share appears beside the units. Lines can still be moved by hand.
  The PDF draft places lines by allocation.
- **Bill page:** a new **Invoices** section with one row per unit and one for the owner: number,
  total and an Unpaid/Paid status chip (paid date shown), plus a **Mark paid** or **Mark unpaid**
  action. A row expands to show its lines. A footer row shows the invoices' sum next to the
  bill's amount due. Mark paid opens a small dialog with the date (default today) and an
  optional transaction to link. The transaction picker suggests income for that unit near the
  due date. Uses one-line rows with `flexCell`. On phones the rows become stacked cards.
  Colours work in light and dark mode.
- **Invoices page** (`/invoices`, in the nav): every invoice, with the shared date and unit
  filters, a status filter, and a stat card for the total still unpaid.

## Scenarios

The examples use a November bill shared by the house, the flat and the owner.

### AT-0013-01 — Saving a bill invoices each unit and the owner
- When I save a bill with lines for the house, the flat and the owner
- Then there are three invoices, numbered 2026-11-01 to -03, due on the bill's due date, unpaid,
  each with its share's lines in the bill's section order, journals with their own dates

### AT-0013-02 — Invoices add up to the amount due
- Then the invoices' totals add up to the month's levies plus the journals

### AT-0013-03 — A share with no lines gets no invoice
- When a unit's share has no lines
- Then it gets no invoice

### AT-0013-04 — Editing the bill updates unpaid invoices
- When I change the flat's lines
- Then its invoice keeps its id and number, with the new total

### AT-0013-05 — A share taken off loses its unpaid invoice
- When I take the flat off the bill
- Then its unpaid invoice goes, freeing its number
- And when I put the flat back, its new invoice takes the lowest free number, 2026-11-02

### AT-0013-06 — Numbers run per month
- When I save December's bill
- Then its invoices are 2026-12-01 to -03

### AT-0013-07 — Marking paid and unpaid
- When I mark the flat's invoice paid on 1 December, linked to its income transaction
- Then it shows as paid on that date, with the transaction described, and is listed as paid
- When I mark it unpaid
- Then the date and link are cleared

### AT-0013-08 — Paid today by default
- When I mark an invoice paid without a date
- Then it's paid today

### AT-0013-09 — A paid invoice can't change
- Given the flat's invoice is paid
- When I save the bill with the flat's lines changed, or with the flat taken off
- Then I'm told "Flat's invoice 2026-11-02 is marked paid", and nothing is saved

### AT-0013-10 — The rest of the bill can still change
- Given the flat's invoice is paid
- When I change the house's lines
- Then the bill saves and the house's invoice updates

### AT-0013-11 — A bill with a paid invoice stays
- Given the owner's invoice is paid
- When I delete the bill
- Then I'm told it's marked paid; once it's unpaid, deleting removes the bill and its invoices

### AT-0013-12 — Older bills can have invoices made
- Given a bill saved before invoices existed
- When I press Create invoices
- Then it gets its invoices, and pressing it again changes nothing

### AT-0013-13 — Invoices change only through their bill
- When I try to create, edit or delete an invoice directly
- Then it's refused, and the invoice is unchanged

### AT-0013-14 — The list filters by bill, unit, status and owner
- Then I can list a bill's invoices, one unit's, the owner's, the unpaid or paid ones, or a date
  range, and a bill that isn't a number is refused

## Decisions
Ruan accepted the recommended answers:
- Journals go on the owner's invoice, so invoices add up to the amount due.
- Saving a bill that would change a paid invoice is refused.
- Marking paid takes a date plus an optional existing transaction; it doesn't create one,
  because that would mean choosing an account every time.
- A tenant's due date is the bill's due date.
- One owner per realm.

## Implementation notes

### Phase 2: invoices and the bill page

Built as above, in `apps/invoices`, except:

- **A bill's invoices come from `GET /api/invoices/?bill=<id>`, not from the bill itself.** That
  keeps imports one way (invoices → bills), as utilities already does.
- **Deleting a bill:** `Invoice.bill` is CASCADE. `delete_bill` (`apps/bills/services.py`), which
  the app and the Django admin both use, first sends `bill_deleting`; invoices then takes its
  unpaid ones back, or refuses over a paid one, which undoes the whole deletion.
- **What counts as changing a paid invoice:** any change to its copied lines (including a
  description) or its total. Changes to the other shares still save.
- **Numbers aren't reused:** a removed unpaid invoice's number stays free, and new ones take the
  lowest free number for the month.
- **Invoice endpoints:** only GET and the `pay` / `unpay` actions. POST, PATCH, PUT and DELETE
  return 405.
- **The payment picker** offers the unit's income within 60 days either side of the due date;
  for the owner, every transaction in that window.

Tested: 303 backend tests pass, including realm isolation for invoices and for paying with
another realm's transaction. In the browser, against the dev database:

- Making invoices for a bill logged before this change.
- Marking one paid with a linked payment. The dialog doesn't submit the bill form.
- Editing that invoice's share: the save is refused, with the message.
- Marking it unpaid, then saving: the invoice updates in place.

Not tested: overdue colouring (no overdue invoice in the dev data).

### Phase 3: the Invoices page

`/invoices`, in the sidebar under Municipal bills, lists every invoice in the shared date range
and unit filter. It has stat cards for what's still unpaid, overdue and paid, a Show filter
(all, unpaid, paid, the owner's), and Mark paid on each unpaid row. A row opens its bill. The
stat cards always cover the whole date range; the Show filter only narrows the table.

Checked in the browser, against the dev database: the list, Mark paid from a row (without
also opening the bill), the Paid filter, and no sideways scrolling at 587 px wide. Not
checked: overdue rows (no overdue invoice in the dev data).

### Tests and code
- **Tests:** `apps/invoices/test_invoices.py`; realm isolation (other realms' invoices hidden and
  not found, paying with another realm's transaction) in `apps/realms/test_isolation.py`.
- **Code:** `apps/invoices` (`models/`, `querysets.py`, `services.py`, `views.py`),
  `src/routes/_app/invoices/`, the Invoices section of `src/routes/_app/bills/$billId.tsx`.

### Rules in their own layers (2026-12-27)
The invoice rules of 0013, 0014, 0016 and 0017 moved to where CLAUDE.md now says rules go ("Where
a rule goes"). Each is written once, and the app works as before, except:

- **One refusal for every change to a paid invoice:** "Unit 2's invoice 2026-11-02 is marked paid,
  and this would change it. Mark it unpaid first." (or "remove it"), whichever way it's changed.
- **The Django admin** shows invoices but no longer adds or edits them, since an edit there could
  leave the total and lines disagreeing. Deleting an invoice, a bill or a default template there
  follows the app's rules, and a refusal is a message instead of a server error.
- **The invoices and rent lists** take as many queries for one unit as for many.

Tests: `apps/invoices/test_admin.py`, and the ones above.
