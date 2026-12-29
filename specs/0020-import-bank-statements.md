# 0020 — Bank statements imported into the ledger

- **Status:** Done (2026-12-29)
- **Depends on:** 0001, 0005, 0006
- **Django apps:** `statements` (new), `ledger`
- **Touches:** frontend / backend
- **Release:** minor (a feature, with migrations); new Compose contents: no

## Why
Every ledger entry is typed in by hand from the bank's statement. The bank already gives the same
lines as a PDF, so Ruan wants to upload it, check what the ledger would look like, and accept it.
A new 3 month statement is uploaded every month, so about two thirds of each has been seen before.

## Scope
- In: reading a statement PDF; statement templates, one per bank layout, with Standard Bank's
  3 month statement built in; a review screen that shows the ledger as it would be, flags
  duplicates, suggests units, payees, tags and transfers, and lets lines be edited or removed;
  importing what's left in one go.
- Out (later specs): marking invoices paid, or linking municipal bills, from imported lines;
  CSV and OFX files; scanned or password-protected PDFs; statements that don't print a balance on
  every line; undoing a whole import; saving a half-finished review; statements arriving by email.

## Design notes

### Reading the PDF
`apps/statements/reader.py`: pure functions, no database, no model or OCR.

- Text comes from pypdf's `layout` mode. Standard Bank's file is marked encrypted but opens with
  an empty password, so try `decrypt("")` and refuse only when that fails. (`bills/pdf_reader.py`
  refuses every encrypted file; leave it alone.)
- An entry starts at a line beginning with a date in the template's format, and ends at the line
  ending in two amounts: the entry's amount, then the balance. The text between is the bank's
  text, on one line or several.
- **Direction comes from the balance**, not from columns: it's this balance less the one before,
  starting from the opening balance. That must equal the printed amount, ignoring its sign.
  So columns can move, and banks that print no minus sign still work.
- Amounts may use commas or spaces for thousands, a minus sign, brackets, `R`, or a `Cr`/`Dr`
  suffix.
- An entry whose balance doesn't follow from the one before refuses the whole file, because a line
  is missing or misread. Printed totals (payments, deposits) are checked too, but a mismatch there
  is only shown as a failed check. So is a total that isn't found.
- The last line has none after it to catch a misreading, so what follows it is checked: a dated line
  with an amount, or two amounts that carry the balance on, refuses the file.
- Text can start with a date too. One from before the last entry, or outside the statement's dates,
  stays text; one that could be either is read as the line's date, with a failed check saying so.

Refusals, as `UserFacingError` on `file`:

| When | Message |
|---|---|
| Not a PDF inside | This file couldn't be read as a PDF. |
| Needs a password | This PDF is password protected. Save an unprotected copy first. |
| No text | This PDF has no readable text, so it's probably a scan. |
| No template fits | No statement template fits this PDF. Add one for this bank first. |
| No entries | No transactions were found in this statement. |
| Doesn't add up | The balance doesn't add up at the line on 5 Oct 2026, so nothing was read. |

The upload is a `.pdf` of at most 10 MB, as for bills. It's read in memory and not kept, and its
contents are never logged.

### Models
`StatementTemplate(RealmTemplate)`: `name`, unique in the realm, and `definition` (JSON, checked by
a serializer):

| Key | Standard Bank |
|---|---|
| `recognise` | Texts that must all be in the PDF: `standardbank.co.za`, `STATEMENT OPENING BALANCE` |
| `date_format` | One of a fixed list: `DD MMM YY` |
| `opening_label` | `STATEMENT OPENING BALANCE` |
| `account_label` | `Account number:` |
| `from_label`, `to_label` | `From:`, `To:` (optional; else the first and last entries' dates) |
| `payments_label`, `deposits_label` | `Payments`, `Deposits` (optional) |
| `transfer_words` | `IB TRANSFER TO`, `IB TRANSFER FROM` |

- Labels are matched as plain text, ignoring case and never as patterns, so a template can't hold
  a slow or broken regular expression.
- When several templates fit, the default wins, then the first by name.
- Every new realm starts with **Standard Bank** as its default (`realm_created` receiver); a
  migration gives it to existing realms.

`StatementLine(TenantModel)`: a bank line that has been through an import, kept or removed.

| Field | Notes |
|---|---|
| `transaction` | The ledger entry it became, or the one it duplicated. Empty for a line that was removed; SET_NULL when the entry is deleted |
| `payment_method` | The statement's account, CASCADE |
| `key` | `date\|signed amount\|balance\|n`, where `n` counts identical ones. Unique per account |
| `text` | The bank's text, tidied for matching: lower case, single spaces, times (`09H15`) dropped |
| `is_deposit` | Which way the money went |

The key comes from the bank's line, not the ledger entry, so an entry that was edited is still
recognised when the next statement overlaps. Removed lines are stored too, or they'd come back every
month until they dropped off the statement.

`Transaction.Source` gains `statement`. No existing row changes.

### The account
- The statement's account number is compared, digits only, with each payment method's
  `account_number`, then its last four digits with `last4`. Exactly one match is chosen.
- With none, the user picks the account and the file is read again.
- If the chosen account has a different number, the review warns "This statement is for the account
  ending 4321, but Rental account has a different number."

### Overlapping statements
**What's there already wins.** A line whose key is stored for the account is ignored: it's never
imported again, and never changes the ledger entry it became, whatever was edited since. That also
goes for lines that were removed, and those whose entry was deleted from the ledger.

- The review leaves ignored lines out and only counts them: "14 lines from earlier statements
  ignored". The Show filter can list them.
- One with no ledger entry can be put back, in case it was removed or deleted by mistake. One that
  has an entry can't, nor can one whose entry has been typed in by hand since.
- When the bank dates a line back, every balance after it changes, and so do the keys. Stored lines
  in the statement's dates whose keys aren't on it are matched by date, amount and text instead,
  one for one, so they're still ignored.
- When every line is ignored, the review says "Nothing new in this statement".
- Accepting an import is what stores its lines. Cancelling a review stores nothing.

### Flags
Compared with ledger entries on the same account, on either side of a transfer, moving the same
amount the same way:

| Flag | When | Starts |
|---|---|---|
| **Seen before** | Its key is stored for this account | Ignored, as above |
| **Duplicate** | An entry on the same date | Removed |
| **Possible duplicate** | An entry within 3 days either side | Removed |
| **Transfer?** | Transfer words, but no account of yours matches | Kept |

- Each ledger entry accounts for one line at most, exact dates first, then the nearest. Two equal
  bank fees on one day with one in the ledger leave one duplicate and one new line.
- An entry that a stored line of this account already accounts for is never matched again. So a new
  payment isn't taken for a duplicate of last month's equal one a day or two earlier.
- Because both sides of a transfer are compared, a transfer imported from the bank account's
  statement is a duplicate on the savings account's.
- One deposit logged by hand as two entries isn't recognised. The balance comparison shows it.

### Suggestions
Everything suggested can be changed. The first rule that applies wins:

1. **As last time:** the latest `StatementLine` (by the bank's date) in the realm with the same text
   and direction that has a ledger entry. That entry, as it is now, gives the kind, unit,
   beneficiary, tags and other account. So correcting an entry in the ledger teaches the next
   import too, and so does one typed in by hand that a line duplicated. The description isn't
   copied.
2. **Transfer:** the text has the template's transfer words, and a number in it (`*****1234567`)
   ends the way one of the realm's other accounts does. At least four digits must match, and the
   statement's own account is ignored. Money in is a transfer from that account, money out a
   transfer to it. The words are needed because interest lines name an account too.
3. **By name:** exactly one active unit's tenant name or name is in the text as whole words, for
   the unit; exactly one beneficiary's name, for the beneficiary.
4. Otherwise it's plain income or expense, "General / not unit-specific".

Inactive units and accounts are never suggested. The description is the bank's first line of text
and the reference its second. They swap when the first holds only numbers, and the reference is
left blank when they're the same.

### API
All inside the realm; any member may use them, as for bills and their templates.

- `/api/statement-templates/`: list, create, read, update, delete, as `/api/bill-templates/`.
- `POST /api/statements/read/`, multipart `file`, `payment_method?`, `template?`. Saves nothing.
  Answers `template`, `account_ending`, `payment_method` (null when it has to be picked, and then
  `lines` and `entries` are empty), `warning`, `date_from`, `date_to`, `opening_balance`,
  `closing_balance`, `ledger_opening`, `ledger_closing` (the ledger's balance for the account
  before the first day and at the end of the last), `checks`, `entries` (what the ledger already
  has for the account in those dates) and `lines`. Each line has `key`, `bank_text`, `date`,
  `amount` (signed), `flag`, `match` (the ledger entry it duplicates) and `draft`, the fields of a
  transaction.
- `POST /api/statements/import/` `{payment_method, lines: [{key, bank_text, …transaction}],
  removed: [{key, bank_text, match?}]}`. Each line is checked by
  `TransactionSerializer`, and all are saved or none. `removed` holds the new lines that were
  removed, with the entry each duplicates, if any. Answers `{created: 12}`.
  - Every entry must move money on the statement's account, on the side its line did, else
    "This line has to stay on the statement's account."
  - A key in `lines` that has a ledger entry already: "The line on 5 Oct 2026 was already
    imported. Read the statement again."
  - A key in `removed` that's already stored is skipped. One put back has its stored line updated.
  - A `match` has to move the line's amount the same way within 3 days of it, and be used once, else
    "A removed line doesn't match its ledger entry. Read the statement again."
  - Nothing in either: "There's nothing to import." At most 1,000 lines.

### Where the rules go
- `services.py`: `review_statement(...)`, and `import_lines(realm, account, lines, removed)`, which
  runs in one transaction and locks the account, so two people can't import the same statement twice.
- `querysets.py`: `StatementLineQuerySet.latest_like(...)`. `TransactionQuerySet` gains what's
  needed to find entries near a date on an account; `PaymentMethodQuerySet`, the balance on a date.
- `matching.py`: flags and suggestions, pure functions over rows already loaded.
- `apps.statements` imports `apps.ledger`, never the other way.
- Both models get strict querysets, `TenantAdmin` classes (`StatementLine` view-only), rows in the
  `theirs` fixture, and isolation tests.

### UI
**Expense tracking** gains **Import statement**, which opens `/transactions/import`.

1. **Choose the file:** a PDF picker. It's read straight away. If the account isn't recognised, a
   picker asks "Which account is this statement for?", with the hint "Add the account number to
   the payment method and it's chosen for you next time."
2. **Review.**
   - At the top: the account, dates and template, the checks, and three figures: **Statement
     balance**, **Ledger after import**, and the **Difference**. It says "Matches the statement"
     at zero. Otherwise it's amber, and says how much of it was there before the statement starts.
     It follows as lines are edited, removed or put back, and never blocks importing.
   - Below: one table in date order, laid out like the ledger. New lines are normal; entries
     already in the ledger are muted and marked **In ledger**; removed lines are struck through.
     A flagged line shows its flag, and for a duplicate the entry it matches.
   - A **Show** filter: everything, new, flagged, removed, seen before. Everything leaves out the
     seen before.
   - Each new line has a unit picker in its row, **Remove**, and **Put back** once removed.
     Clicking a line opens the transaction dialog's fields to edit it. The statement's account
     and the direction are fixed there, but it can be made a transfer. **Done** saves to the
     review only.
   - Ticking several lines gives **Set unit** and **Remove** for all of them.
   - **Import 12 transactions** at the bottom (**Finish** when every new line was removed), and
     **Cancel**. Leaving with a review open asks first, because it isn't saved.
3. **Afterwards:** the toast "12 transactions imported", then Expense tracking, with the date range
   set to the statement's.

At phone width the unit picker moves into the dialog, and each line keeps its date, description,
flag and amount.

**Setup** gains **Statement templates** (`/statement-templates`): a list, and a form with the
fields above, each with a hint giving Standard Bank's value. To test a template, upload a statement:
nothing is saved until it's imported.

The frontend code is `src/features/statements/` and `src/features/statement-templates/`.
`features/transactions` shares its form's fields through `index.ts`, rather than having a copy.
Figures are added up in cents with `lib/money.ts`.

### Ordinary tests
- Amounts: `1,234.50`, `1 234.50`, `-7.50`, `(7.50)`, `R1,234.50`, `7.50 Cr`.
- One and several lines of text per entry; an entry straight after a page break; a negative
  balance; an account that goes to zero and back twice in one day; text ending in a number.
- An owner-encrypted file opens; one that needs a password is refused.
- Fixtures are PDFs or text made up for the tests. A real statement is never committed: it holds a
  name, address and account number.

## Scenarios

The examples use a made-up statement for "Rental account", number 1000004321, from 1 October to
31 December 2026. It opens at R100.00 and closes at R3,592.50:

| Date | Bank's text | Amount |
|---|---|---|
| 5 Oct | J SMITH - RENT / CREDIT TRANSFER | 8,000.00 |
| 31 Oct | MONTHLY MANAGEMENT FEE | -7.50 |
| 3 Nov | THANDI / IB PAYMENT TO | -4,000.00 |
| 7 Nov | \*\*\*\*\*0009876 09H15 / IB TRANSFER TO | -500.00 |

### AT-0020-01 — Reading a statement
- When I upload the statement
- Then I see its four lines with their dates, text, and money in or out, and "Rental account" is
  chosen from the account number
- And nothing is in the ledger yet

### AT-0020-02 — The statement's own sums are checked
- Given a statement with a line missing, so its balances don't follow
- When I upload it
- Then I'm told the date where it stops adding up, and nothing is read

### AT-0020-03 — A file that can't be read
- When I upload a scan, a password-protected PDF, or a bank's statement that no template fits
- Then I'm told which it is and what to do instead

### AT-0020-04 — An account that isn't recognised
- Given no payment method has the statement's account number
- When I upload it, then I'm asked which account it's for
- When I pick one, then I see the lines

### AT-0020-05 — Importing what's left
- Given I removed the management fee and put the rent on "Flat A"
- When I import
- Then the ledger has the other three entries, the rent is Flat A's, and the account's balance has
  moved by exactly those three

### AT-0020-06 — Editing a line before importing
- When I change the 3 November line's description, beneficiary and tags, and import
- Then the ledger entry has my changes, not the bank's text

### AT-0020-07 — Something already typed in is flagged
- Given I logged the 5 October rent by hand on the same day, and R7.50 of fees on 1 November
- When I upload the statement
- Then the rent is a duplicate and the fee a possible duplicate, each showing the entry it matches,
  and both start removed
- When I put the fee back and import, then it's added

### AT-0020-08 — One entry only accounts for one line
- Given a statement with two R2.00 fees on one day, and one of them in the ledger
- When I upload it
- Then one is a duplicate and the other is new
- Given an imported payment of R500 on 30 December, when the next statement also has one of R500 on
  1 January, then the January one is new, not a possible duplicate

### AT-0020-09 — Next month's statement overlaps
- Given I imported the statement, then changed the rent's date, description and unit in the ledger
- When I upload next month's 3 month statement, which repeats some of the same lines
- Then the repeated lines are ignored, I'm told how many, and only the later lines are new
- When I import, then the rent still has my changes, and nothing is in the ledger twice

### AT-0020-10 — A deleted entry stays deleted
- Given I imported the statement and deleted the management fee from the ledger
- When I upload a statement that includes it again
- Then it's ignored, and I can put it back if I want it after all

### AT-0020-11 — Moves between my own accounts are transfers
- Given a savings account whose number ends in 0009876
- When I import the statement
- Then the 7 November line is a transfer to savings, and counts as neither income nor expense
- When I then upload the savings account's statement, its side of the transfer is a duplicate

### AT-0020-12 — A transfer to an account I haven't added
- Given no payment method matches 0009876
- When I upload the statement
- Then the line is an expense marked "Transfer?", and I can make it a transfer or leave it

### AT-0020-13 — Units and payees are suggested by name
- Given Flat A's tenant is "J Smith", and there's a beneficiary called "Thandi"
- When I upload the statement
- Then the rent is on Flat A, the 3 November payment is to Thandi, and the fee is on no unit

### AT-0020-14 — It remembers what I chose last time
- Given I imported a management fee with the tag "bank fees" on the unit "Main house"
- When I upload a statement with a later management fee
- Then it has the same tag and unit

### AT-0020-15 — All or nothing
- When one of the lines I import has no amount, or was imported by someone else meanwhile
- Then I'm told which, and none of them are in the ledger

### AT-0020-16 — A line stays on its own account
- When I try to import a line onto a different account, or as money in when it went out
- Then it's refused, and nothing is imported

### AT-0020-17 — How the ledger compares with the bank
- Given the ledger's balance for the account was R100.00 before the statement
- When I upload it, then the ledger after import is R3,592.50 and matches the statement
- When I remove the fee, then the difference is R7.50

### AT-0020-18 — A template for another bank
- Given a statement from a bank with other labels, another date format and no minus signs
- When I add a template for it and upload the statement
- Then its lines are read, with money in and out the right way round

### AT-0020-19 — Every realm has Standard Bank's template
- When I create a realm, then it has a Standard Bank template, as its default
- And the default can't be deleted until another one takes over

### AT-0020-20 — Another realm can't see or use it
- Given a template, an account, a unit and imported lines in another realm
- When I read or import with their template, account, unit or tags
- Then it's a 404 or refused, and nothing changes
- And their entries never show as duplicates or suggestions in mine

### AT-0020-21 — The screens (checked by hand)
- With a real Standard Bank statement I can upload, edit, remove, put back, set units on several
  lines and import, and the difference follows along
- Leaving an open review asks first
- At 375 px wide nothing scrolls sideways, rows are one height, and it reads in light and dark mode

### AT-0020-22 — A removed line doesn't come back next month
- Given I removed the 3 November line when I imported the statement
- When I upload next month's statement, which includes it again
- Then it's ignored, and I can put it back if I want it after all

### AT-0020-23 — Uploading the same statement twice
- Given I imported the statement
- When I upload it again
- Then I'm told "Nothing new in this statement", and the ledger stays as it is

## Open questions (answered; see Decisions)
1. **Do possible duplicates start removed?** An entry you typed in may be dated a day or two off
   the bank's. Recommended: yes, within 3 days. They stay on screen with their flag, and a wrong
   guess shows in the balance difference.
2. **Transfers to accounts you haven't added?** Recommended: import them as income or expense,
   marked "Transfer?" for you to check. Adding your other accounts as payment methods first makes
   them real transfers.
3. **Should the PDF be kept, as bills' files are?** Recommended: no. It holds your address and full
   account number, and the bank can always give it again.
4. **Which other banks do you need?** Only Standard Bank's 3 month layout has been tried.
   Recommended: build the templates as above, and check them against a real statement from your
   next bank before relying on them.

## Decisions
- 2026-12-29: upload a PDF statement; templates per bank; review it as the ledger would look, with
  duplicates flagged, and lines that can be edited, removed and put on a unit; nothing is written
  until it's accepted (Ruan's request).
- 2026-12-29: a 3 month statement is uploaded every month, so lines always overlap. Overlapping
  lines are ignored, and what's there already takes preference (Ruan).
- 2026-12-29: Ruan approved the spec with every recommendation: possible duplicates within 3 days
  start removed; transfers to accounts not added come in as income or expense, marked
  "Transfer?"; the PDF isn't kept; only Standard Bank is built in, and other banks get templates.

## Implementation notes
Built on 2026-12-29, then reviewed; the design notes above include what the review changed.

### What was built
- `backend/apps/statements/`: `reader.py` (PDF to lines), `matching.py` (duplicates and
  suggestions), `services.py` (`review_statement`, `import_lines`), models, strict querysets,
  serializers, views, admin, the Standard Bank template (`defaults.py`, and migration `0002` for
  existing realms).
- `ledger`: `Transaction.Source.statement` (migration `0010`), `TransactionQuerySet.near`, and
  `PaymentMethodQuerySet.with_balance(within)` for the balance on a date.
- Frontend: `features/statements/` (`/transactions/import`), `features/statement-templates/`
  (`/statement-templates`), and `TransactionFields`, taken out of the transaction dialog and shared
  through `features/transactions/index.ts`.
- Tests: `apps/statements/test_statements.py` (scenarios), `test_reader.py` (reader, endpoints,
  migration), AT-0020-20 and signed-out access in `apps/realms/test_isolation.py`,
  `review.test.ts` and `definition.test.ts`.

### Deviations
- One refusal the table doesn't list: a statement whose opening balance line isn't found says
  "No opening balance was found, so nothing was read. Check the template's opening balance label."
  Without it the balances can't be checked.
- A line that moves R0.00 is left out: a transaction has to be more than zero.
- A dated line that doesn't reach two amounts within 8 lines is not an entry (a stamp, say).
- A last line that can't be read says "There's a line after the last one that couldn't be read, so
  nothing was read", and quotes it.
- `apps.statements` uses the ledger's `TransactionSerializer`, as the design asks, although other
  apps' serializers are normally off limits. An import loads the realm's accounts, units, payees and
  tags once, so it takes the same number of queries for any number of lines.
- Leaving only asks first when there's something to lose, so not on "Nothing new in this statement".
  Switching realm asks too (`stores/unsaved.ts`), as it replaces the screen without leaving the page.
- The page's route is `routes/_app/transactions/import/index.tsx`: as `import.tsx` its path
  literal reads as an import statement to `architecture.test.ts`.

### Checked by hand (AT-0020-21)
In the browser, with a real Standard Bank statement of 20 lines, on a copy of the dev database:
- Reading it: the totals agreed with the bank's, and the ledger after import matched its balance.
  A rent typed in a day earlier was a possible duplicate, and moves to savings were transfers.
- Removing, putting back, setting the unit on several lines and editing one, with the difference
  following; importing; and uploading it again, which found nothing new.
- Leaving and switching realm with a review open both ask first.
- At 375 px wide nothing scrolls sideways and rows are one height; light and dark mode at desktop
  width, and light mode on the phone.
- The migrations ran on that copy, which had two realms: both got the template.

### Not tested
- A real statement from any other bank, and templates made for one in the browser (the form was
  only opened).
- Dark mode at phone width.
- Django writes an upload over 2.5 MB to a temporary file, which it deletes after the request.
- Two people importing the same statement at the same moment (the account lock and the unique key
  are there for it).
- The migrations on the NAS's data.
