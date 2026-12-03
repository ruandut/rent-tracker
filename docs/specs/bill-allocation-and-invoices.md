# Bill allocation and invoices

Status: draft, 2026-12-03. Built from George's **detailed statement** for November 2026
(`GeorgeDetailStatement`, 3 pages). It's the same bill as the summary tax
invoice, but every charge is itemised and tied to its meter.

## What Ruan asked for

1. In a bill template, choose for every charge where it goes: **split** between the units,
   **one unit**, or the **owner**. Example: rates & taxes and electricity basic/amperage go to
   the owner, because the owner covers them, not the renters.
2. Use the detailed statement's per-meter figures, so water and electricity are charged to the
   meter that incurred them.
3. Saving a bill **creates invoices**: one per unit and one for the owner, shown on the bill,
   and each can be **marked paid**.

## What the detailed statement prints

Each line has a date, details, excl VAT, VAT and incl VAT. Sections end in a Sub Total.

### Month's levies (R5 514.49)

| Section | Line | Meter | Excl | VAT | Incl |
|---|---|---|---:|---:|---:|
| Property Rates | 2801 Residential | | 1 638.50 | 0.00 | 1 638.50 |
| | Rebate: Valuation | | (121.48) | 0.00 | (121.48) |
| | Rebate: Residential Legislative | | (8.48) | 0.00 | (8.48) |
| Waste Disposal | 2714 Refuse Second Dwelling | | 680.02 | 102.00 | 782.02 |
| Sanitation | U2608 Second Dwelling | | 687.38 | 103.11 | 790.49 |
| Electricity | BPDOM Prepaid Domestic >20 Amps, 40 A | 22222222222 | 394.78 | 59.22 | 454.00 |
| Water | Basic, B1401 Residential | WM2002 | 162.09 | 24.31 | 186.40 |
| | Free water, 9.07 kL | WM2002 | (207.47) | (31.12) | (238.59) |
| | Metered, 51 kL (estimate, 46 days) | WM2002 | 1 529.43 | 229.41 | 1 758.84 |
| | Basic | WM1001 | 162.09 | 24.31 | 186.40 |
| | Free water, 5.72 kL | WM1001 | (130.80) | (19.62) | (150.42) |
| | Metered, 9 kL (actual, 29 days) | WM1001 | 205.92 | 30.89 | 236.81 |
| **Total Levies for the Month** | | | **4 991.98** | **522.51** | **5 514.49** |

Per meter, water comes to **WM2002 R1 706.65** and **WM1001 R272.79** including the basic
charge.

Each metered line also prints its band workings, e.g. `13.601643 x 22.880000 = 311.21`. They add
up to the line, and the reader checks that.

**Electricity is charged per meter by amperage.** Only the 40 A meter (22222222222) has a charge:
"Prepaid Domestic >20 Amps". The 20 A meter (11111111111) has none and isn't on this statement.
So when electricity is split, it goes to the 40 A meter's unit, not half to each.

### Journals (R8 942.20)

Balances moved onto this account on transfer of ownership, plus a deposit:

| Date | Journal | Excl | VAT | Incl |
|---|---|---:|---:|---:|
| 2026-11-04 | Property Rates, transfer of ownership | 1 459.88 | 0.00 | 1 459.88 |
| 2026-11-04 | Waste Disposal, transfer of ownership | 658.08 | 98.71 | 756.79 |
| 2026-11-04 | Sanitation Basic, transfer of ownership | 665.21 | 99.78 | 764.99 |
| 2026-11-11 | Water Metered deposit | 4 892.00 | 0.00 | 4 892.00 |
| 2026-11-20 | Electricity Basic for October, change of ownership | 929.17 | 139.37 | 1 068.54 |

Amount due: R5 514.49 levies + R8 942.20 journals = **R14 456.69**. Due 2026-12-20.

### The normal (summary) bill gives the same per-meter figures

The summary tax invoice (`20261126_…PDF`, what the reader handles today) lists the water charges
by tariff band, without naming meters. The rows can still be traced to meters, and doing that
reproduces every water line of the detailed statement **to the cent** (checked with a script on
the November pair):

| Meter | Line | From summary (excl / VAT / incl) | Detailed statement |
|---|---|---|---|
| WM1001 | Basic | 162.09 / 24.31 / 186.40 | same |
| | Free water | (130.80) / (19.62) / (150.42) | same |
| | Metered | 205.92 / 30.89 / 236.81 | same |
| WM2002 | Basic | 162.09 / 24.31 / 186.40 | same |
| | Free water | (207.47) / (31.12) / (238.59) | same |
| | Metered | 1 529.43 / 229.41 / 1 758.84 | same |

How George bills water (from the detailed statement's workings):

- **Each meter is billed on its own.** Its tariff bands (0–6, 6–15, 15–20, 20–30 kL, …) are
  pro-rated by its reading days: days ÷ 30.4375 (365.25 ÷ 12). That's 0.952772 for WM1001
  (29 days) and 1.511294 for WM2002 (46 days).
- **Free water is each meter's pro-rated 6 kL**, at the first band's rate: 5.716632 and
  9.067762 kL.
- **The summary prints the band rows meter by meter, in the same order as the readings table.**
  Its Quantity and Interval cells are merged across rows (e.g. "12.35, 6–15" covers WM1001's
  last row and WM2002's first), so they're ignored.

How the reader rebuilds it:

1. Basic Fixed has one row per meter (quantity 2.00 = 2 rows), in meter order.
2. Credit rows are free water, one per meter, in meter order.
3. Each other row's kL is amount ÷ rate. Rows go to the first meter until they add up to its
   consumption, then to the next.
4. **VAT is 15% of each meter's metered total, rounded once.** It is *not* the sum of the
   rows' printed VAT, which comes to R229.42 for WM2002, a cent over the statement's R229.41.

Each step is checked, and if any check fails the bill is split by kL as today, with a note to
ask for the detailed statement:

- Each meter's rows add up to its consumption (within 0.01 kL; amount ÷ rate loses a little
  precision).
- Each free-water quantity matches 6 × days ÷ 30.4375 (within 0.01 kL).
- No rows are left over, and the per-meter totals add up to the services table's Water Basic
  and Water Metered figures.

**What the detailed statement still adds:**

- **Electricity per meter.** The summary prints one Electricity Basic figure (R394.78) and lists
  both meters' sizes. Only the detailed statement shows that it's the 40 A meter's ">20 Amps"
  charge, and that the 20 A meter has none. From the summary, the reader puts a single
  electricity charge on the only meter over 20 A, and if that's ambiguous it shares it equally
  per meter with a note. With electricity going to the owner, it makes no difference.
- **Rates rebates itemised.** The summary only has the net R1 508.54.
- **Journal details.** The summary has each service's journal amount (incl VAT, the same
  figures) but not their dates, descriptions or VAT split.

None of these change who pays what under Ruan's setup, so **the normal bill is enough each
month**. This is proven on one month's pair. The checks above are what catch a month that
doesn't follow the pattern.

## 1. Where each charge goes

### Template

Every section gets a default `allocation`, and every item can override it. Both live in the
template's `definition` JSON. Bills copy it into `layout`, so changing a template never changes
bills already saved.

```jsonc
// section
"allocation": {"to": "split"}                       // default
"allocation": {"to": "unit", "rental_unit": 3}
"allocation": {"to": "owner"}
// item: same shape, or null to use the section's
"items": [{"label": "Basic", "charge_type": "basic", "allocation": {"to": "owner"}}]
```

A bill line finds its item by section and `charge_type` (the first item with that type). If
there isn't one, the section's allocation applies.

Ruan's setup: Property rates → owner; Electricity → owner; Water, Waste disposal and
Sanitation → split; journals → owner (see below).

**Split** means:

- A line with a meter number goes to that meter's unit. With the detailed statement, that's
  every water and electricity line.
- A line tied to meters but printed for the whole account (summary invoice only) is shared
  between the meters' units: fees equally per meter, usage by kL, as today.
- Everything else is split evenly between the units on the bill, as today.
- `allocate()` keeps shares adding up to the cent.

**One unit** puts the whole line on that unit. The serializer checks that the unit is in the
realm (the realm-isolation test covers it). If the unit is deleted or deactivated, the template
shows it as invalid until a new one is picked.

**Owner** puts the line on the bill's owner share.

### Journals become lines

- New `BillLine.ChargeType.JOURNAL` ("Journal / balance moved in"). The reader turns each journal
  into a line in its service's section, keeping its own date and details.
- Journal lines default to **owner** whatever their section says. A template can still override
  this with an item of type `journal`.
- Journals aren't the month's usage or levies, so `utilities.services.sync_bill` skips them
  (no readings or `MunicipalCharge` rows). They appear on invoices only.
- The checks compare non-journal lines with Total Levies for the Month, and all lines with the
  amount due.

### Bill model

- `BillUnit.rental_unit` becomes nullable. A share with no unit is the **owner's share**. At
  most one per bill (conditional unique constraint). The editor labels it "Owner".
- Existing bills don't change: all their shares have a unit.
- `lay_out()` takes the allocations as well as the meter owners. Until every meter is linked,
  it keeps today's single draft share for **split** lines only. Owner and fixed-unit lines
  still go where they're told.
- Lines carry a date (`charged_on`), because a journal's date differs from the statement's.

### Utilities records

- Usage (kL) stays with the meter's unit whoever pays, so consumption history stays true.
- A reading's `cost` is what that unit was charged for the utility, which can be nothing.
- Owner lines make `MunicipalCharge` rows with no unit (`rental_unit` nullable), listed as
  "Owner" under Charges. Electricity paid entirely by the owner makes no unit reading, since a
  prepaid meter has no usage to record.

### Reader: both George formats, picked automatically

`read_bill()` looks at the text and picks the reader, so you upload whichever PDF you have:

- "Computer Generated Tax Invoice For" and "Total Levies for the Month" → the detailed statement,
  read by a new `read_detail_statement()` (below).
- The services table ("Services … Closing Balance") → the summary invoice, read as today plus
  the per-meter water rebuild above.
- Neither → today's "Only George Municipality statements can be read" error.

The draft panel says which format it read ("Read as George detailed statement").

#### Summary invoice: journals

The summary invoice's journals column is read into one journal line per service, incl VAT
(e.g. "Journal: Property Rates", R1 459.88). Each is split into excl and VAT at 15% for services
that carry VAT. The check is that the journal lines' VAT plus the month's VAT equals the printed
VAT due (R337.86 + R522.51 = R860.37). The deposit is VAT-free.

#### Detailed statement

What it parses:

- **Header:** account number, invoice number, statement date, due date, amount due.
- **Journal block:** one line per journal, up to its Sub Total.
- **Sections** (Property Rates, Waste Disposal, Sanitation, Electricity, Water): every dated line
  until the section's Sub Total. Section names map to template sections by destination, as
  today.
- **Meters:** `Physical Meter Nr:` or `Meter X` ties a line to its meter. Water readings come
  from `Reading dates: Cur … Prev … (n days)`, `Cur … Prev … Cons … KL` and `(Estimate)`. Each
  meter's readings go on its metered line, so there are no zero-amount "Meter X" lines any more.
- **Charge types:** "Free Water" and "Rebate:" are rebate; metered lines are usage; Basic,
  tariff and amperage lines are basic; journals are journal.
- **Text-layer quirks seen here:** words broken by spaces ("Dw elling", "Ow nership"), details
  wrapped over two or three lines, and the date and amounts sometimes printed on the band
  workings' line instead of the details line. Parse by amount columns and the date, not by line
  order.

Checks, each shown in the draft panel:

- Each line's excl + VAT equals its incl.
- Each section's lines add up to its Sub Total.
- The section Sub Totals add up to Total Levies for the Month.
- Journals + levies equal the amount due.
- Each metered line's band workings add up to its amount.
- Each meter's current minus previous reading equals its consumption.

Tests: a fixture of each November PDF. The two must produce the same lines, owner share and
invoices; only the rates rebates and journal descriptions may differ. For the fixtures, use the
statements' text with the name, postal and street address, SG
number and account and invoice numbers replaced (CLAUDE.md: real addresses don't go in the repo).

### Worked example (November, Ruan's setup)

The unit names depend on which meters are linked to which unit under Meters.

| Share | Lines (incl VAT) | Total |
|---|---|---:|
| Owner | Rates 1 508.54 (after rebates), Electricity 40 A 454.00, journals 8 942.20 | **10 904.74** |
| Unit with WM1001 | Waste 391.01, Sanitation 395.25, Water basic 186.40, free water −150.42, metered 236.81 | **1 059.05** |
| Unit with WM2002 | Waste 391.01, Sanitation 395.24, Water basic 186.40, free water −238.59, metered 1 758.84 | **2 492.90** |
| | | **14 456.69** = amount due ✓ |

When journals are invoiced, the invoices add up to exactly what's owed to the municipality.
That makes a useful check on the bill page.

## 2. Invoices

### Model: new app `apps.invoices`

`Invoice(TenantModel)`:

| Field | Notes |
|---|---|
| `bill` | FK, PROTECT. A bill with a paid invoice can't be deleted. Deleting the bill deletes its unpaid invoices first |
| `rental_unit` | FK, null = the owner's invoice. PROTECT |
| `number` | `realm_unique`, e.g. `2026-11-01`: the bill's period, then a sequence |
| `period` | The bill's period |
| `issued_on`, `due_on` | `due_on` defaults to the bill's due date (open question 3) |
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
  "Unit 2's invoice 2026-11-02 is marked paid. Mark it unpaid first." The receiver raises, so the
  whole save rolls back.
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

## Phase 1 as built (2026-12-03)

Built as above, with these decisions made along the way:

- **Which unit gets a split's odd cent:** the unit with the lowest id. Units are ordered by id,
  not by meter, because the two formats print different meters in different orders (the 20 A
  meter isn't on the detailed statement). That way both formats give identical shares.
- **Where readings go when the owner or one unit pays:** the meter's readings go on a
  zero-amount "Meter X" line in the meter's own unit's share, so usage still lands on that unit.
- **Bill totals:** a bill's `total`, `total_excl`, `total_vat` and `services` are the month's
  levies, comparable with `stated_total`. Journals are counted separately in `journals`. A
  share's own `total` in the bill detail includes its journals. The editor's footer shows both
  comparisons: the month against the bill, and the month plus journals against the amount due.
- **Next month's form** (carry forward) leaves journal lines out.
- **The API shape of the owner's share:** `{"owner": true, "rental_unit": null}`. A share with
  neither is refused ("Pick a unit for each share").
- **Charges entered by hand** can also be the owner's (Charged to → Owner).

Tested: 284 backend tests pass, including both November formats from anonymised fixtures
(`apps/bills/fixtures/`). In the browser, against the dev database, the template's Charged to
setting, reading the detailed statement into three tabs with all checks green, and saving it
were all checked. Not tested: the tax invoice uploaded through the browser (only through the
tests), and any month other than November 2026.

## Phase 2 as built (2026-12-03)

Built as above, in `apps/invoices`, except:

- **A bill's invoices come from `GET /api/invoices/?bill=<id>`, not from the bill itself.** That
  keeps imports one way (invoices → bills), as utilities already does.
- **Deleting a bill:** `Invoice.bill` is CASCADE, guarded by a `pre_delete` receiver that refuses
  while any invoice is paid. Bill deletion runs in a savepoint, so the refusal rolls back cleanly.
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

## Phase 3 as built (2026-12-03)

`/invoices`, in the sidebar under Municipal bills, lists every invoice in the shared date range
and unit filter. It has stat cards for what's still unpaid, overdue and paid, a Show filter
(all, unpaid, paid, the owner's), and Mark paid on each unpaid row. A row opens its bill. The
stat cards always cover the whole date range; the Show filter only narrows the table.

Checked in the browser, against the dev database: the list, Mark paid from a row (without
also opening the bill), the Paid filter, and no sideways scrolling at 587 px wide. Not
checked: overdue rows (no overdue invoice in the dev data).

## Invoice PDFs and templates (2026-12-03, after 0.3.0)

Ruan needed each invoice as a PDF, with payment details, to send to the tenant.

- **Invoice templates** (`/invoice-templates`, in the sidebar next to Municipal templates) hold
  who invoices come from (name, address, email, phone), where to pay (bank, holder, account
  number, branch code, account type) and a note at the bottom. A template is for chosen units.
  A unit is on at most one template. Each realm has one **default**, which every other unit
  and the owner's invoice use; it can be swapped for another but never deleted. Existing realms
  get an empty default from the migration, new ones when they're created.
- **Fill from payment method:** bank accounts under Payment methods can now hold an account
  holder, full account number and branch code. Picking one in a template copies those, the
  bank and the account type into the template. It's a copy, not a link.
- **Tenants:** rental units have an optional tenant name and email. The PDF is made out to the
  tenant (with the unit and its address), or to the unit's name when there's no tenant.
- **The PDF** (`GET /api/invoices/<id>/pdf/`, built with ReportLab, no system libraries) has
  the sender, the invoice number, issue and due dates, Bill to, each line (with meter, usage
  and journal date), totals, and How to pay with the invoice number as the reference. A paid
  invoice is headed PAID, and shows when it was paid instead of how to pay. Without bank
  details it says to ask for them.
- **The screens:** a PDF button on every invoice on the bill page and `/invoices`. A notice
  names any template the shown invoices use that has no bank details.

Migrations: `ledger.0008` (tenant on units, bank details on payment methods) and
`invoices.0002` (invoice templates, plus a default for each realm). Minor release.

## Phases

1. Format detection, the detailed-statement reader, per-meter water from the summary invoice,
   journals as lines, allocation in templates, the owner share,
   and nullable units on `MunicipalCharge`, with migrations. Existing templates get
   `{"to": "split"}` (journals: owner), so nothing changes for the month's levies until Ruan
   sets it. Minor release (it has migrations).
2. Invoices: model, generation, bill-page section, mark paid/unpaid, Create invoices for old
   bills.
3. The `/invoices` list page.

Out of scope: invoice PDFs, emailing or Telegramming invoices to tenants, partial payments,
paying the municipality from here (that's still a ledger transaction).

## Open questions (recommended answer first)

1. **Journals on invoices:** put them on the **owner's invoice**, so all invoices add up to the
   amount due? Or leave them off invoices, as notes like today? Recommended: the owner's
   invoice. They're the previous owner's balances moved over at transfer plus the water deposit,
   not anything the tenants used.
2. **Mark paid:** **date plus an optional link to an existing transaction**, or also create the
   income transaction? Recommended: link only for now, because creating one means choosing an
   account every time.
3. **Tenant due date:** the **bill's due date**, or a fixed day each month (e.g. the 1st)?
   Recommended: the bill's due date.
4. **One owner per realm**, or owners as beneficiaries (e.g. a partner who covers half)?
   Recommended: one owner now. Beneficiaries could be added later without changing invoices.
