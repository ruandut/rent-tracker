# 0001 — The rental ledger: money, usage and charges

- **Status:** Done (2026-11-03; written up afterwards, 2026-12-03)
- **Depends on:** none
- **Django apps:** `ledger`, `utilities`, `core`
- **Touches:** frontend / backend
- **Release:** before releases were versioned

## Why
Ruan rents out units and runs them from one bank account. Ruan needs to see every rand going in
and out of it, per unit, plus each unit's water and electricity use and the municipal charges
(rates and taxes, refuse, levies…) it carries.

## Scope
- In: rental units, payment methods (accounts and cards with an opening balance), beneficiaries,
  tags, income and expense transactions, a dashboard, water and electricity readings, municipal
  charges, shared date-range and unit filters, light and dark mode, phone layout.
- Out (later specs): savings and transfers (0005), logging whole municipal bills (0004),
  realms (0006), importing transactions from email (planned: `Transaction.source="email"` is
  reserved for it).

## Design notes
- Routers under `/api/`: `units`, `payment-methods`, `beneficiaries`, `tags`, `transactions`,
  `readings`, `charges`, and `GET /api/dashboard/`. All need sign-in.
- Lists filter through `apps/core/filters.py`: `date_from`, `date_to` and `unit`. A bad date is
  a 400. Monthly records (readings, charges) count a month as in range if any day of it is.
- A payment method's `balance` is all-time (opening balance plus everything since) and ignores
  the filters; its `income` and `expense` follow them.
- The dashboard gives the all-time balance, the range's income, expense and net, a month-by-month
  series and spending by tag.
- The `maintenance` tag is a system tag: always present, can be recoloured, never deleted.
- Readings are per unit, kind (water, electricity) and month; the period is stored as the
  month's first day.
- Charges have a category: rates & taxes, refuse, sewerage, levy, insurance or other.
- Phone width: the menu is a drawer that closes after navigating, filters sit behind one
  compact button in a modal, and table text is ellipsised so rows keep one height.

## Scenarios

### AT-0001-01 — Signed-out people see nothing
- When someone who isn't signed in asks for transactions
- Then they are refused

### AT-0001-02 — An expense records who it went to and its tags
- When I record an expense with a beneficiary and the maintenance tag
- Then it shows the beneficiary's name and the tag
- And a negative amount is refused

### AT-0001-03 — A description is optional
- When I record a transaction with no description, or an empty one
- Then it's saved with an empty description

### AT-0001-04 — Lists follow the date range and unit
- Given transactions in January and February, for two units
- When I filter from 1 February, or to one unit
- Then I see only those transactions
- And a date that isn't a date is refused

### AT-0001-05 — An account keeps its all-time balance
- Given a bank account with an opening balance and transactions
- When I look at it filtered to one unit
- Then its balance is still all-time, while its income and expense follow the filter
- And it can't be deleted while transactions use it

### AT-0001-06 — The dashboard totals the range, by month and by tag
- When I open the dashboard for a year
- Then I see the balance, the year's income, expense and net, each month with activity, and
  spending by tag

### AT-0001-07 — The maintenance tag is always there
- Then the maintenance tag exists in every realm
- And I can change its colour but not delete it

### AT-0001-08 — Lists stay in name order
- When I list tags (or any list with totals beside it)
- Then they are in name order

### AT-0001-09 — One reading per unit, kind and month
- When I record a unit's water usage for 17 March
- Then it's stored for March
- And a second water reading for that unit in March is refused

### AT-0001-10 — Charges follow the unit and whole months
- Given rates for unit A in January and May, and for unit B in May
- When I filter to unit A from 15 May
- Then I see unit A's May charge

## Decisions
- Ruan's original spec ended mid-sentence ("a section to log the rates and taxes and…"). It was
  read as municipal charges, at `/charges`. If the missing part turns up, check it against this.
- Descriptions became optional on 2026-11-06, at Ruan's request.

## Implementation notes
- **Backend:** `apps/ledger` (models, viewsets, `dashboard` view), `apps/utilities`,
  `apps/core/filters.py`. Annotated querysets call `order_by` explicitly, because Django drops
  `Meta.ordering` from aggregates (AT-0001-08).
- **Frontend:** one route folder per screen under `src/routes/_app/` (`transactions`, `units`,
  `payment-methods`, `beneficiaries`, `tags`, `utilities`, `charges`, and the dashboard at
  `index.tsx`); the shared filters live in Zustand.
- **Tests:** `apps/ledger/test_ledger.py` and `apps/utilities/test_utilities.py`. Realm
  isolation for these endpoints is in `apps/realms/test_isolation.py` (added with 0006).
- **Checked by hand only:** the phone layout (257de32), light and dark mode. No frontend tests.
