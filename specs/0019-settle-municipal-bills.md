# 0019 — Municipal bills settled by one or more ledger payments

- **Status:** Done (2026-12-27)
- **Depends on:** 0001, 0004, 0013
- **Django apps:** `bills`
- **Touches:** frontend / backend
- **Release:** minor, 0.8.0 (a feature, with a migration); new Compose contents: no

## Why
A municipal bill has two sides. Tenants and the owner pay their shares **into** the rental
account, which marking invoices paid covers (0013). The municipality is then paid **out of** the
rental account, sometimes in several payments, and nothing records that: the outgoing payments
sit in the ledger with no link to their bill, and a bill can't show what is still owed. Asked for
on 2026-12-27.

## Scope
- In: linking one or more outgoing ledger payments to a bill, from the bill or from the payment;
  what's been paid and what's still owed; marking a bill settled by hand; showing settled, part
  paid, unsettled and overdue bills.
- Out (later specs): making the ledger payment from the bill; matching payments automatically;
  reminders and summaries of unsettled bills.

## Design notes

"Settled" is the municipality being paid. "Paid" on an invoice is a tenant or the owner paying.
The two are independent: neither changes the other, and a bill can be settled before its invoices
are paid.

### Model
`BillPayment(TenantModel)`, one ledger payment's part in paying one bill:

| Field | Notes |
|---|---|
| `bill` | FK, `related_name="payments"` |
| `transaction` | FK to a ledger `Transaction`, CASCADE. Same realm, and an expense |
| `amount` | How much of the payment went to this bill, more than zero |

- One row per (bill, transaction). A payment can also be shared between bills, so its amounts
  across bills can't add up to more than the payment.
- `Bill` gains `settled_on`: a date, set only when marking it settled by hand.
- No amounts are added to the ledger. The payments are already expenses there, so linking them
  changes no balance or total.

### Status
- **Amount to pay** is the bill's `amount_due`, else the sum of its lines, journals included.
- **Paid** is the sum of its payments' amounts. **Still owed** is the rest, never below zero.
- **Settled:** nothing is still owed, or it was marked settled by hand. **Part paid:** some is
  paid and some still owed. **Unsettled:** nothing is paid. A bill that isn't settled is also
  **overdue** once its due date has passed.
- Status is worked out, not stored, so it follows when a payment or the bill changes.
- Marking settled by hand is for a bill paid outside the ledger, or one whose remainder was
  carried onto the next bill. It then counts as owing nothing.

### Changes to a linked payment
- Deleting it from the ledger removes its links, so its bills owe that amount again.
- Making it income or a transfer, or lowering it below what's linked, is refused with "This
  payment is linked to a municipal bill. Unlink it first." A receiver in `apps.bills` does this,
  so the ledger doesn't need to know about bills.

### API
- `POST /api/bills/{id}/payments/` `{payments: [{transaction, amount?}, …]}` links one or more
  payments, all or none. `amount` defaults to the smaller of what the bill still owes and what
  the payment has left. A payment that's already linked has its amount replaced.
- `GET /api/bills/{id}/payments/` lists the outgoing payments that could be linked, each with how
  much is `left`: those within 60 days of the due date, or any that match `q`.
- `DELETE /api/bills/{id}/payments/{payment_id}/` unlinks one.
- `POST /api/bills/{id}/settle/` `{settled_on?}` marks it settled by hand (today by default);
  `POST /api/bills/{id}/unsettle/` undoes that. Neither touches the payments.
- Bills, in the list and on their own, gain read-only `amount_to_pay`, `amount_paid`,
  `amount_owed`, `settled_on`, `status` and `payments`. Saving a bill never changes these
  directly.
- `GET /api/bills/` takes `status=settled|unsettled` (unsettled includes part paid), within the
  usual filters, and `transaction=<id>`, whatever the date range. With a unit filter these
  amounts are still the whole bill's, since the municipality is paid for all of it.
- Any member of the realm can do this, as for paying invoices.

### UI
- **Bill page:** a **Payments to the municipality** section beside Invoices: the amount to pay,
  paid, still owed, the due date and a status chip, then a row per payment (date, description,
  account, amount) with **Unlink**.
- **Link payments** opens a dialog listing expenses within 60 days of the due date (the bill's
  month if it has none), with a search for others. Tick as many as apply; each ticked one
  shows its amount, which can be changed. A running total shows what will still be owed.
  Payments with nothing left to link aren't offered.
- **Mark settled**, with a date, and **Mark unsettled** are in the section's menu.
- **Municipal bills page:** a status chip on each row, a Show filter (all, unsettled, settled)
  and a stat card for the total still owed.
- **Transaction dialog:** an existing expense gains a **Municipal bill** section with the bills
  it paid and how much of each, and a picker of unsettled bills to link it to. It isn't shown for
  income or transfers.
- Rows stay one height, nothing scrolls sideways on a phone, and colours work in light and dark.

## Scenarios

The examples use a November bill with R3,200 to pay, due 15 December, and two expenses from the
rental account: R2,000 on 5 December and R1,200 on 12 December.

### AT-0019-01 — Several payments settle a bill
- When I link both payments to the bill
- Then it shows both, R3,200 paid, nothing owed, and is settled

### AT-0019-02 — One payment leaves it part paid
- When I link only the R2,000 payment
- Then the bill is part paid, with R1,200 still owed

### AT-0019-03 — Unlinking a payment
- Given both payments are linked
- When I unlink the R1,200 one
- Then the bill owes R1,200 again, and the payment is still in the ledger

### AT-0019-04 — One payment shared between bills
- Given a second bill of R800 and a single payment of R4,000
- When I link the payment to both bills
- Then R3,200 goes to the first and R800 to the second, and both are settled

### AT-0019-05 — A payment can't be used twice over
- When I link more than a payment has left
- Then I'm told how much it has left, and none of the payments I chose are linked

### AT-0019-06 — Only outgoing payments count
- When I try to link income or a transfer
- Then I'm told "Choose an outgoing payment", and nothing is linked

### AT-0019-07 — Linking moves no money
- When I link the payments
- Then the account balance, income and expenses are the same as before

### AT-0019-08 — Settle a bill by hand
- Given the bill is unsettled or part paid
- When I mark it settled without a date
- Then it's settled today and counts as owing nothing
- When I mark it unsettled, then what it owes comes from its payments again

### AT-0019-09 — Settling and invoices are separate
- Given the bill has unpaid invoices
- When its payments settle it
- Then its invoices are still unpaid, and marking them paid changes nothing about its payments

### AT-0019-10 — A bill with payments can still be corrected
- Given the bill is settled by its payments
- When I move a charge from one unit to another, then its payments are unchanged
- When I raise its amount due to R3,500, then it's part paid with R300 owed

### AT-0019-11 — A bill with payments, or marked settled, can't be deleted
- When I delete it
- Then I'm told to unlink its payments or mark it unsettled first, and nothing is deleted

### AT-0019-12 — A linked payment changes safely
- When I delete the R1,200 payment from the ledger, then the bill owes R1,200 again
- When I make a linked payment income, or lower it below what's linked, then it's refused with
  "Unlink it first"

### AT-0019-13 — The list shows what's still owed
- Given a settled, a part paid and an unsettled bill
- Then listing the unsettled ones gives the last two, each with what it still owes, and a bill
  with no amount due entered uses the sum of its lines

### AT-0019-14 — Another realm can't see or use it
- Given a bill and a payment in another realm
- When I link to, unlink from, settle or unsettle their bill, or link their payment to mine
- Then it's a 404 or refused, and nothing changes

### AT-0019-15 — The screens (checked by hand)
- From the bill page I can link several payments at once, and from an expense link it to a bill,
  and undo both
- An unsettled or part paid bill past its due date shows Overdue
- At 375 px wide nothing scrolls sideways, and it reads in light and dark mode

## Open questions (answered; see Decisions)
1. **Unpaid remainders:** the next bill's amount due can include what was left on this one, so
   both would show it as owed. Recommended: mark the older bill settled by hand once its
   remainder is on the next bill. Working this out automatically is a later spec.
2. **Editing a bill with payments:** recommended: allowed, with what's owed following the change.
   Paid invoices stay locked.
3. **Bills already logged:** recommended: they start unsettled, because the app can't know which
   were paid, so older ones show as overdue until you link payments or mark them settled.

## Decisions
- 2026-12-27: a bill can have several payments, and the user can link several transactions to it
  (Ruan).
- 2026-12-27: Ruan approved the spec with every recommendation: a remainder carried onto the next
  bill is cleared by marking the older bill settled by hand; a bill with payments can still be
  edited; bills already logged start unsettled.

## Implementation notes
Built as designed. Details the design left open:

- **What a payment can be linked for:** more than the bill owes is allowed when the amount is typed
  in, and the bill's page says by how much. Without an amount, a bill with nothing left to pay
  takes no more.
- **Deleting a bill** is refused by `delete_bill`, which the app and the Django admin both use, not
  by a `pre_delete` receiver, so a whole realm with linked payments can still be deleted.
- **On a phone** the Municipal bills table drops its Units and Usage columns, so the status and
  the total both fit.
- **Dates:** the default for `settled_on`, and for an invoice's `paid_on`, now looks up today when
  it's needed. Passing `timezone.localdate` itself was captured at import, so a test that fakes
  the date could leak into later ones, depending on the order they ran in.

- **Code:** `apps/bills/services.py` (linking, and the guard on linked ledger payments),
  `querysets.py` (the status filter), `models.py` (`BillPayment`, `Bill.settled_on`, the amounts
  and status worked out from them, and what's offered), `serializers.py`, `views.py`, migration
  `bills.0009_bill_payments`. Frontend: `src/components/bill-payments.tsx` (the bill page's
  section, its dialogs, the status chip, and the transaction dialog's Municipal bill section),
  `src/routes/_app/bills/index.tsx`.
- **Tests:** `apps/bills/test_payments.py` (`test_at_0019_01` to `_13`);
  `test_at_0019_14_…` in `apps/realms/test_isolation.py`. 415 backend tests pass, as do
  `make check` and `vp build`.
- **Checked by hand (AT-0019-15),** in the browser against a throwaway realm in the dev database:
  linking two payments at once settled a bill, and unlinking one left it part paid and overdue;
  linking a payment to a bill from the expense; settling by hand; the refusal to delete a bill
  with payments; unsaved edits on the bill's page surviving all of that; the bill page, bills
  list and both dialogs at 375 px wide in light mode, and at desktop width in dark mode, with no
  sideways scroll.
- **Not tested:** two people linking the same payment at the same moment (the rows are locked, but
  no test runs it concurrently), Mark unsettled and unlinking from the expense in the browser
  (the API tests cover both calls), and the migration on the NAS's data.
