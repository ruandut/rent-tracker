# 0012 — Bill allocation, and George's two PDF formats

- **Status:** Done (2026-12-03)
- **Depends on:** 0004, 0011
- **Django apps:** `bills`, `utilities`
- **Touches:** frontend / backend
- **Release:** minor, 0.3.0 with 0013 (migrations); no new Compose contents

Written as a draft spec on 2026-12-03 from George's **detailed statement** for November 2026
(`GeorgeDetailStatement`, 3 pages), and built the same day. It's the same bill as the summary tax
invoice, but every charge is itemised and tied to its meter. Invoices, first planned in this
spec, are now 0013 and 0014.

## Why
Ruan's units don't pay for everything on the bill: the owner covers rates and electricity. Ruan
asked to:

1. In a bill template, choose for every charge where it goes: **split** between the units,
   **one unit**, or the **owner**. Example: rates & taxes and electricity basic/amperage go to
   the owner, because the owner covers them, not the renters.
2. Use the detailed statement's per-meter figures, so water and electricity are charged to the
   meter that incurred them.

George sends two PDFs: the usual tax invoice and a detailed statement Ruan has to request. Ruan
also asked whether the usual one is enough.

## Scope
- In: allocation per template section and item; an owner's share on bills; journals as lines;
  reading both George formats, picked automatically; per-meter water from the tax invoice.
- Out (later specs): invoices (0013); paying the municipality from here (still a ledger
  transaction).

## Design notes

### What the detailed statement prints

Each line has a date, details, excl VAT, VAT and incl VAT. Sections end in a Sub Total.

#### Month's levies (R5 514.49)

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

#### Journals (R8 942.20)

Balances moved onto this account on transfer of ownership, plus a deposit:

| Date | Journal | Excl | VAT | Incl |
|---|---|---:|---:|---:|
| 2026-11-04 | Property Rates, transfer of ownership | 1 459.88 | 0.00 | 1 459.88 |
| 2026-11-04 | Waste Disposal, transfer of ownership | 658.08 | 98.71 | 756.79 |
| 2026-11-04 | Sanitation Basic, transfer of ownership | 665.21 | 99.78 | 764.99 |
| 2026-11-11 | Water Metered deposit | 4 892.00 | 0.00 | 4 892.00 |
| 2026-11-20 | Electricity Basic for October, change of ownership | 929.17 | 139.37 | 1 068.54 |

Amount due: R5 514.49 levies + R8 942.20 journals = **R14 456.69**. Due 2026-12-20.

#### The normal (summary) bill gives the same per-meter figures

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

### Where each charge goes

#### Template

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

#### Journals become lines

- New `BillLine.ChargeType.JOURNAL` ("Journal / balance moved in"). The reader turns each journal
  into a line in its service's section, keeping its own date and details.
- Journal lines default to **owner** whatever their section says. A template can still override
  this with an item of type `journal`.
- Journals aren't the month's usage or levies, so `utilities.services.sync_bill` skips them
  (no readings or `MunicipalCharge` rows). They appear on invoices only.
- The checks compare non-journal lines with Total Levies for the Month, and all lines with the
  amount due.

#### Bill model

- `BillUnit.rental_unit` becomes nullable. A share with no unit is the **owner's share**. At
  most one per bill (conditional unique constraint). The editor labels it "Owner".
- Existing bills don't change: all their shares have a unit.
- `lay_out()` takes the allocations as well as the meter owners. Until every meter is linked,
  it keeps today's single draft share for **split** lines only. Owner and fixed-unit lines
  still go where they're told.
- Lines carry a date (`charged_on`), because a journal's date differs from the statement's.

#### Utilities records

- Usage (kL) stays with the meter's unit whoever pays, so consumption history stays true.
- A reading's `cost` is what that unit was charged for the utility, which can be nothing.
- Owner lines make `MunicipalCharge` rows with no unit (`rental_unit` nullable), listed as
  "Owner" under Charges. Electricity paid entirely by the owner makes no unit reading, since a
  prepaid meter has no usage to record.

#### Reader: both George formats, picked automatically

`read_bill()` looks at the text and picks the reader, so you upload whichever PDF you have:

- "Computer Generated Tax Invoice For" and "Total Levies for the Month" → the detailed statement,
  read by a new `read_detail_statement()` (below).
- The services table ("Services … Closing Balance") → the summary invoice, read as today plus
  the per-meter water rebuild above.
- Neither → today's "Only George Municipality statements can be read" error.

The draft panel says which format it read ("Read as George detailed statement").

##### Summary invoice: journals

The summary invoice's journals column is read into one journal line per service, incl VAT
(e.g. "Journal: Property Rates", R1 459.88). Each is split into excl and VAT at 15% for services
that carry VAT. The check is that the journal lines' VAT plus the month's VAT equals the printed
VAT due (R337.86 + R522.51 = R860.37). The deposit is VAT-free.

##### Detailed statement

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

#### Worked example (November, Ruan's setup)

The unit names depend on which meters are linked to which unit under Meters.

| Share | Lines (incl VAT) | Total |
|---|---|---:|
| Owner | Rates 1 508.54 (after rebates), Electricity 40 A 454.00, journals 8 942.20 | **10 904.74** |
| Unit with WM1001 | Waste 391.01, Sanitation 395.25, Water basic 186.40, free water −150.42, metered 236.81 | **1 059.05** |
| Unit with WM2002 | Waste 391.01, Sanitation 395.24, Water basic 186.40, free water −238.59, metered 1 758.84 | **2 492.90** |
| | | **14 456.69** = amount due ✓ |

When journals are invoiced, the invoices add up to exactly what's owed to the municipality.
That makes a useful check on the bill page.

## Scenarios

The examples use the November 2026 pair: the house has water meter WM1001, the flat WM2002 and
the 40 A electricity meter.

### AT-0012-01 — The owner has a share of its own
- When I log a bill with an owner's share holding the rates
- Then the share is labelled Owner, and its rates become a charge with no unit, listed as Owner

### AT-0012-02 — Owner shares are checked
- When a bill has two owner's shares, an owner's share that's also a unit's, or a share with
  neither
- Then it's refused, saying why

### AT-0012-03 — Templates say where charges go
- When I set a section to one unit, an item in it to the owner, and leave another section split
- Then the template keeps each of those

### AT-0012-04 — Broken allocations are refused
- When an allocation is "one unit" with no unit or a unit not in my realm, or goes somewhere
  unknown
- Then the template is refused

### AT-0012-05 — The format is told from the text
- When I upload either November PDF
- Then the draft says which format it read, and every check passes

### AT-0012-06 — Both formats read the same header
- Then both give the same account number, dates and amounts

### AT-0012-07 — Water is charged to each meter
- When I upload either format
- Then each meter has its own basic, free water and metered lines, to the cent, with its usage
  (9 kL and 51 kL)

### AT-0012-08 — Electricity is the 40 A meter's
- Then the electricity charge is on the 40 A meter, and the 20 A meter has none

### AT-0012-09 — Both formats split the same way
- Given rates and electricity go to the owner and the rest is split
- Then the house owes R1 059.05, the flat R2 492.90 and the owner R10 904.74, with R8 942.20 of
  journals, from either format

### AT-0012-10 — The detailed statement itemises rebates and journals
- When I upload the detailed statement
- Then the rates rebates are their own lines, and each journal keeps its date and details

### AT-0012-11 — The tax invoice's journals split out VAT
- When I upload the tax invoice
- Then each journal is split into excl and VAT, matching the detailed statement

### AT-0012-12 — Untraceable water is split by kL
- When the tax invoice's water rows can't be traced to meters
- Then a check fails asking for the detailed statement, and water is shared by kL as before

### AT-0012-13 — A statement that doesn't add up fails
- When a detailed statement's line or section doesn't add up
- Then the matching check fails

### AT-0012-14 — A detailed statement saves with the owner's share
- When I save the detailed statement's draft
- Then the month's total and journals are kept apart, the owner's rates are a charge with no
  unit, journals make no charges, and each unit's water reading has its own usage and cost

### AT-0012-15 — Journals go to the owner
- When I upload the tax invoice
- Then its journals are lines on the owner's share, and with them the lines come to the amount
  due

### AT-0012-16 — Journals are counted apart from the month
- When a bill has a journal on the owner's share
- Then the bill's total is the month's levies, its journals are counted separately with their
  own date, and they make no charge or reading

### AT-0012-17 — One unit gets what its allocation names
- Given refuse goes to the flat
- Then the flat gets all of it

### AT-0012-18 — A gone unit splits instead
- Given refuse goes to a unit that no longer exists
- Then it's split, with a note saying so

### AT-0012-19 — An item overrides its section
- Given water is split but its free-water item goes to the owner
- Then both meters' free water is on the owner's share

### AT-0012-20 — Journals can go elsewhere
- Given an item sends rates journals to be split
- Then they're split between the units instead of going to the owner

### AT-0012-21 — Usage stays with the unit when the owner pays
- Given the owner pays for water
- Then each meter's usage still lands on its own unit, with no cost to it

## Decisions
- Ruan's setup: property rates → owner; electricity → owner; water, waste disposal and
  sanitation → split; journals → owner.
- Journals on invoices go on the **owner's** invoice, so all invoices add up to the amount due
  (Ruan accepted the recommended answer). They're the previous owner's balances moved over at
  transfer, plus the water deposit, not anything the tenants used.
- One owner per realm, for now; owners as beneficiaries could come later.
- **The usual tax invoice is enough each month.** Its water bands trace to each meter to the
  cent, so Ruan doesn't need to request the detailed statement unless the water check fails.
  Proven on one month's pair.

## Implementation notes
Built as designed, with these decisions made along the way:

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

- **Tests:** `apps/bills/test_george_formats.py`, plus the owner's-share and allocation tests in
  `apps/bills/test_bills.py` and the journal test in `apps/bills/test_pdf_reader.py`. Realm
  isolation (templates can't send charges to another realm's units) in
  `apps/realms/test_isolation.py`.
- **Code:** `apps/bills/allocation.py` (`allocation_for`), `apps/bills/pdf_reader.py`
  (`read_bill`, the detailed-statement reader, `lay_out`), `apps/utilities/services.py`.
