# 0011 — Reading bill PDFs, and meters linked to units

- **Status:** Done (2026-11-27; written up afterwards, 2026-12-03)
- **Depends on:** 0004
- **Django apps:** `bills`, `utilities`
- **Touches:** frontend / backend
- **Release:** minor, 0.2.0 (the meters table); no new Compose contents

## Why
George Municipality's bill arrives as a PDF with a text layer. Typing it in line by line (0004)
is slow and error-prone. Ruan asked to upload it and have it filled in, then to link the
property's meters (two water, two prepaid electricity at 20 A and 40 A) to units, so the bill
splits itself.

## Scope
- In: uploading a George statement PDF to fill the bill form as a draft, with a check for every
  sum the bill prints; meters (water, prepaid electricity with a connection size) linked to
  units, from a Meters screen or straight from the PDF panel; splitting the draft by meter.
- Out (later specs): the detailed statement, and charges to the owner (0012); other
  municipalities' PDFs; scans with no text layer; AI reading.

## Design notes
- `POST /api/bills/read-pdf/` (multipart) reads the text layer with pypdf
  (`apps/bills/pdf_reader.py`), deterministically, with no model or OCR. It returns a draft:
  period, header values, shares and lines, the meters it found, notes, checks, the raw text and
  any existing bill for that account and month. Nothing is saved until the form is.
- Checks: the services table's columns and totals, each closing balance, the amount due and the
  meter readings. Each one is shown in the panel, passed or failed.
- Each service lands in its template's section by destination; a service with no section is
  noted and fails the total.
- With one water meter its reading goes on the metered line; with two, each meter's readings go
  on a zero-amount "Meter X" line, because the bill charges the account, not each meter.
- `Meter` (`/api/meters/`): number (unique per realm), kind, prepaid, connection, unit.
- Once every meter on a bill is linked, the draft is split by unit: property charges (rates,
  refuse, sanitation, interest) evenly across the units on the bill; fixed water and electricity
  fees equally per meter; the metered water charge by kL. `allocate()` keeps shares adding up to
  the cent. Until every meter is linked, the draft stays one share.
- George's electricity basic is charged only for connections over 20 A, so it goes to the 40 A
  meter's unit.

## Scenarios

### AT-0011-01 — The header and totals are read
- When I upload October's statement
- Then the period, account number, invoice number, statement and due dates, opening balance,
  the month's total and the amount due are filled in, every check passes, and the text is kept

### AT-0011-02 — Each service lands in its section
- Then electricity, rates, interest and water lines are in their template's sections, with
  their amounts, VAT, and each meter's readings and dates

### AT-0011-03 — A single meter's reading goes on its line
- Given a bill with one water meter
- Then its number and usage go on the metered line, with no separate meter line

### AT-0011-04 — A misread number fails a check
- When one amount reads differently from what the totals say
- Then the column and service checks it breaks fail

### AT-0011-05 — A service with no section is flagged
- Given a template with no section for property rates
- Then rates are left off, a note says so, and the total check fails

### AT-0011-06 — An existing bill for the month is pointed out
- Given I've already logged October for this account
- When I upload October's statement
- Then the draft points to that bill

### AT-0011-07 — Other files are refused
- When I upload something that isn't a PDF, has the wrong extension, has no amounts (probably a
  scan), or has no services table
- Then I'm told why

### AT-0011-08 — A scan without text is refused
- When a PDF has no readable text layer
- Then it can't be read

### AT-0011-09 — A draft saves as is
- When I save the draft unchanged on one unit
- Then the bill's total matches the statement, and the unit's water reading has both meters'
  usage and every water charge

### AT-0011-10 — Every meter is listed with its unit
- Then the draft lists both water meters and both prepaid electricity meters with their
  connection sizes, and which unit each is linked to

### AT-0011-11 — Linked meters split the bill
- Given the house has one water meter and the 20 A meter, and the flat the other water meter
  and the 40 A meter
- Then electricity basic goes to the flat, property charges are split evenly, each unit gets
  its own meter's water basic, and the metered charge is split by kL, with every check passing

### AT-0011-12 — A split draft feeds each unit's readings
- When I save the split draft
- Then the total matches the statement, and each unit's water reading is its own meter's usage

### AT-0011-13 — Until every meter is linked, it stays one share
- Given one meter isn't linked
- Then the draft has one share to split by hand (plus the owner's, from 0012)

### AT-0011-14 — Two meters on a unit keep their own lines
- Given both water meters are on the house
- Then the house gets both basics, and the second meter keeps a line of its own with its usage

### AT-0011-15 — Shares add up to the cent
- When an amount is split evenly or by weight
- Then the shares add up exactly, the odd cent going to the first

## Decisions
- Deterministic parsing, not an LLM, whenever a bill has a text layer.
- Bill month = the statement date's month. Account number = "Account Number", not the old GRG
  code. Journals (balances moved in, such as a water deposit) were notes at first; 0012 made
  them lines.
- Ruan chose property charges evenly across the units on the bill. Ruan had no preference on
  fees, so Claude chose fixed water and electricity fees equally per meter and the metered water
  charge by kL (approximate under the sliding tariff; 0012 made it exact).

## Implementation notes
- **Backend:** `apps/bills/pdf_reader.py`, `allocate` and `lay_out` in the same file,
  `Meter` in `apps/bills/models.py`. **Frontend:** the PDF panel on the bill form,
  `src/routes/_app/meters/`.
- **Tests:** `apps/bills/test_pdf_reader.py`, on an anonymised fixture of October 2026's
  statement. Realm isolation (meters, reading a PDF, meter numbers per realm) in
  `apps/realms/test_isolation.py`.
- These scenarios describe the reader as it is now: 0012 changed how water and journals are
  placed, and the tests were updated with it.
- **Proven on:** October and November 2026's statements only.
