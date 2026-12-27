# 0004 — Municipal bills and their templates

- **Status:** Done (2026-11-06; written up afterwards, 2026-12-03)
- **Depends on:** 0001
- **Django apps:** `bills`, `utilities`
- **Touches:** frontend / backend
- **Release:** before releases were versioned

## Why
The municipality sends one printed bill a month for the whole property, which Ruan has to turn
into each unit's water, electricity and charges by hand. Ruan chose to log the bill line by line
rather than have AI read it (postponed on 2026-11-06), and asked that it stay dynamic but true to
the real bill: any number of units, and other municipalities' bills too.

## Scope
- In: logging a bill line by line, split between any number of units; keeping the original
  file and its text; the bill feeding Water & electricity and Rates & taxes; the Municipal
  template builder, with George Municipality as the default template.
- Out (later specs): reading a bill's PDF (0011); sending charges to the owner, and invoices
  (0012, 0013).

## Design notes
- A `Bill` is one printed bill: account number, period (month), statement and due dates, stated
  total, notes, its template's `layout` and `extra` values, raw text and an optional attachment.
  It has a `BillUnit` share per rental unit, each with `BillLine`s (section, charge type,
  description, meter, usage, excl, VAT, total).
- One bill per account and month (per realm).
- Saving a bill writes its readings (water, electricity) and charges (rates, refuse…) into
  `apps/utilities` through `bill_saved`. Those rows then change only through the bill. Editing
  updates them in place and drops stale ones; deleting the bill removes only its own rows. A
  reading typed in by hand for the same unit, kind and month blocks the save, which rolls back
  whole.
- Two meters of one kind on one unit add their usage into one reading, with no single meter
  reading.
- `BillTemplate.definition` lists the bill's fields (built-in ones keep model columns because
  other code relies on them; custom ones live in `extra`) and its sections, each with a
  destination (water, electricity, a charge category) and items. A bill copies its template into
  `layout` when logged, so later template edits leave it alone, and a bill keeps its template.
- One default template per realm; it can't be deleted. Deleting another keeps its bills.
- The attachment is a PDF or image only, stored in Postgres (no media volume, reachable only
  through the signed-in API), served as a download.
- With the unit filter on, a bill shows only that unit's share of the money, but still lists
  every unit on it.

## Scenarios

### AT-0004-01 — A bill splits between units and fills both tables
- When I log one bill with a share for the main house and the flat
- Then each unit gets its readings in Water & electricity and its charges in Rates & taxes

### AT-0004-02 — Any number of units share a bill
- When I log a bill split between three units
- Then it's saved with three shares

### AT-0004-03 — A bill needs a unit
- When a bill has no shares
- Then it's refused

### AT-0004-04 — A unit appears once on a bill
- When the same unit has two shares on one bill
- Then I'm told a unit can only appear once

### AT-0004-05 — A bill needs an account number
- When a bill has no account number
- Then it's refused

### AT-0004-06 — One bill per account and month
- When I log a second bill for the same account and month
- Then I'm told there's already a bill

### AT-0004-07 — Usage only on metered services
- When I put usage on a rates line
- Then it's refused

### AT-0004-08 — Two meters on a unit add up
- When a unit's share has two water meters, 14 kL and 13 kL
- Then the unit's water reading is 27 kL, with no single meter reading

### AT-0004-09 — Editing a bill updates its rows
- When I edit a bill and take the flat off it
- Then the main house's charge is updated in place, and the flat's reading is gone

### AT-0004-10 — A header-only edit keeps the units
- When I change only a bill's notes
- Then its shares and readings stay

### AT-0004-11 — Deleting a bill removes only its rows
- Given a reading I typed in myself
- When I delete a bill
- Then its own readings and charges go, and mine stays

### AT-0004-12 — A reading typed by hand is never overwritten
- Given I typed in a unit's water for October
- When I log October's bill with water for that unit
- Then I'm told the unit already has water logged, nothing is saved, and my reading is unchanged

### AT-0004-13 — A bill's rows change only on the bill
- When I try to edit or delete a reading or charge that came from a bill
- Then it's refused

### AT-0004-14 — A unit on a bill can't be deleted
- When I delete a unit that's on a bill
- Then I'm told it's on municipal bills

### AT-0004-15 — The unit filter shows that unit's share
- When I filter bills to the flat
- Then I see only bills it's on, with only its share of the money, and every unit still listed

### AT-0004-16 — The original file is kept
- When I attach the bill's PDF
- Then I can download it again as it was, and remove it

### AT-0004-17 — Only PDFs and images are kept
- When I attach a program
- Then it's refused

### AT-0004-18 — George is the default template
- Then every realm has George Municipality's template, as the default, with its sections and
  items

### AT-0004-19 — A custom template keeps its values and routes lines
- Given a template for another city with a ward field and a stormwater section
- When I log a bill on it
- Then its custom values are kept and its levy reaches Rates & taxes

### AT-0004-20 — Required fields are required
- When I leave out a required field
- Then the bill is refused

### AT-0004-21 — Values must match their type
- When a number field gets words
- Then the bill is refused, naming the field

### AT-0004-22 — Unknown values are dropped
- When a bill carries a value its template doesn't have
- Then it isn't saved

### AT-0004-23 — A line uses a section of its template
- When a line names a section the template doesn't have
- Then it's refused

### AT-0004-24 — Editing a template leaves logged bills alone
- When I change a template after logging a bill on it
- Then the bill keeps the layout it was logged with

### AT-0004-25 — A bill keeps its template
- When I try to move a logged bill to another template
- Then it keeps the one it was logged with

### AT-0004-26 — Deleting a template keeps its bills
- When I delete a template
- Then its bills keep their name, layout and values

### AT-0004-27 — The default template can't be deleted
- When I delete the default template
- Then it's refused

### AT-0004-28 — One default template at a time
- When I make another template the default
- Then the old one stops being the default

### AT-0004-29 — Broken templates are refused
- When a template's definition is broken (a built-in field missing, duplicate fields or sections, no sections, a
  reserved key, an unknown destination)
- Then it's refused

### AT-0004-30 — There is always a default template
- When I switch the default template off
- Then it's refused, and it stays the default

## Decisions
- Manual logging over AI for now (2026-11-06); AI or PDF reading can fill this same model later.
- George's electricity is prepaid: the bill shows fees but no kWh.
- One printed bill, any number of unit shares, each with its own lines.

## Implementation notes
- **Backend:** `apps/bills` (`models.py`, `serializers.py`, `views.py`, `defaults.py` for
  George's template, `signals.py`),
  `apps/utilities/services.py` (`sync_bill`). **Frontend:** `src/routes/_app/bills/`,
  `src/routes/_app/templates/`.
- **One default:** `RealmTemplate` (`apps/realms/models.py`) keeps it, for bill and invoice
  templates alike. Only the API could lose it before; a realm that did gets one back the next time
  one of its templates is saved.
- **In the Django admin** bills are to look at and delete: an edit there would leave their
  invoices, readings and charges behind.
- **Tests:** `apps/bills/test_bills.py`; realm isolation (templates, units, attachments,
  account months per realm) in `apps/realms/test_isolation.py`.
- Same change: each screen's name in the header, and filters moved into the screens that use
  them. Checked by hand only.
