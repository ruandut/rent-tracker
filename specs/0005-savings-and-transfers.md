# 0005 — Savings accounts and transfers between accounts

- **Status:** Done (2026-11-07; written up afterwards, 2026-12-03)
- **Depends on:** 0001
- **Django apps:** `ledger`
- **Touches:** frontend / backend
- **Release:** before releases were versioned

## Why
Ruan moves rent into savings. Recorded as an expense it looks like spending, and as income it
looks like money earned. It's neither: it only moves money between Ruan's own accounts.

## Scope
- In: a savings account kind of payment method; a transfer kind of transaction; balances that
  include transfers; a dashboard that splits available money from savings.
- Out (later specs): interest calculation; transfers between realms.

## Design notes
- `PaymentMethod.kind` gains `savings_account`. `Transaction.kind` gains `transfer`, with a
  `transfer_to` account. A transfer needs two different accounts; it has no unit, beneficiary
  or tags (any sent are dropped). A database constraint holds this too: a transfer has a
  `transfer_to` that differs from its account, and nothing else has one.
- Transfers count in neither income nor expense, anywhere. Each account shows `moved_in` and
  `moved_out` beside its income and expense; those follow the date filter, its balance doesn't.
- Filtering transactions by account finds transfers on either side.
- An account that received a transfer can't be deleted.
- The dashboard's balance splits into `available` and `savings`.

## Scenarios

### AT-0005-01 — A transfer moves money without being income or expense
- Given R1 000 in the bank and R50 in savings
- When I move R400 to savings
- Then the bank shows R400 moved out and savings R400 moved in, with balances to match
- And income and expense, per account and on the dashboard, are unchanged
- And the dashboard shows what's available apart from what's saved

### AT-0005-02 — Balances count each transfer once
- Given several transfers into savings and some interest earned there
- Then the savings balance is opening + moved in + interest, with nothing counted twice

### AT-0005-03 — Moved totals follow the dates; the balance doesn't
- When I filter to before the transfer
- Then nothing shows as moved, but the balance still includes it

### AT-0005-04 — A transfer needs two different accounts
- When I leave out where it goes, or send it to the same account
- Then I'm told the destination is wrong

### AT-0005-05 — A transfer has no unit, beneficiary or tags
- When I send them with a transfer
- Then the transfer is saved without them

### AT-0005-06 — Changing kind keeps the fields consistent
- When I change a transfer to an expense, its destination goes
- When I change an expense to a transfer, its beneficiary and tags go
- And changing to a transfer with no destination is refused

### AT-0005-07 — Both accounts list the transfer
- When I filter transactions to the bank, or to savings, or to transfers
- Then the transfer is listed each time

### AT-0005-08 — An account that received money stays
- When I delete the savings account a transfer went to
- Then it's refused

### AT-0005-09 — The database refuses a malformed transfer
- When a transfer without a destination, an income with one, or a transfer to its own account
  reaches the database
- Then the database refuses it

## Decisions
- A transfer is its own transaction kind, not a pair of income and expense rows.

## Implementation notes
- **Backend:** `apps/ledger/models.py` (kinds, constraints, `TransactionQuerySet`),
  `serializers.py`, `views.py` (balances: transfers are summed in their own subqueries, so they
  don't repeat rows of the `transactions` join; AT-0005-02).
- **Frontend:** the transaction form's Transfer kind; dashboard cards for available and savings.
- **Tests:** `apps/ledger/test_ledger.py`; realm isolation (`transfer_to` can't point into
  another realm) in `apps/realms/test_isolation.py`.
