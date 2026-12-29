# Specs

Every feature starts as one file here: `NNNN-short-name.md`, copied from
[`_TEMPLATE.md`](_TEMPLATE.md). Ruan writes or approves it, then it gets built.

## Lifecycle

`Draft` → `Approved` → `In progress` → `Done`

Each spec is built on its own branch, `spec/NNNN-short-name`, cut from `main`, and reaches
`main` through a pull request once it's Done; GitHub won't take it any other way, and CI must
pass. Merging doesn't release it: a release is its own pull request, as CLAUDE.md describes.

```bash
git switch main && git pull && git switch -c spec/0016-short-name
```

A spec is Done when every scenario has a passing test named `test_at_<spec>_<nn>_<what>`, every
new endpoint has its realm-isolation tests in `backend/apps/realms/test_isolation.py`, and
`make test` and `make check` pass. A scenario only a person can check (layout, Compose, CI) says
so, and the implementation notes say how it was checked.

To find the test for a scenario, search for its name: `AT-0013-07` is
`test_at_0013_07_…`.

```bash
grep -rn "def test_at_0013_" backend/apps
```

## Writing good scenarios

- From the user's point of view: "When I mark the invoice paid", not "When I POST".
- One behaviour per scenario, named after the rule it proves.
- Observable outcomes: what the user sees, not which task ran.
- Say who is acting whenever access matters (admin, member, someone in another realm).
- Invented data only: no real names, addresses, account or meter numbers.

## History

Specs 0001 to 0011 and 0015 were written on 2026-12-03, after the features were built, from the
commits, the decisions recorded at the time and the tests; their scenarios were matched to tests
that already existed, which were renamed. 0012 to 0014 grew out of the bill allocation and
invoices spec written before that work.

## Index

| Spec | Title | Status |
|---|---|---|
| [0001](0001-rental-ledger.md) | The rental ledger: money, usage and charges | Done |
| [0002](0002-self-hosted-deployment.md) | Running on my own server | Done |
| [0003](0003-scheduled-summaries.md) | Scheduled summaries by email and Telegram | Done |
| [0004](0004-municipal-bills-and-templates.md) | Municipal bills and their templates | Done |
| [0005](0005-savings-and-transfers.md) | Savings accounts and transfers between accounts | Done |
| [0006](0006-realms.md) | Realms: separate rentals, shared with invited people | Done |
| [0007](0007-internet-exposure.md) | Safe on the internet: captcha, rate limits and security headers | Done |
| [0008](0008-backups-and-rollbacks.md) | Database backups and rollbacks | Done |
| [0009](0009-two-factor-sign-in.md) | Two-factor sign-in | Done |
| [0010](0010-releases-and-version.md) | Versioned releases, and showing which one runs | Done |
| [0011](0011-bill-pdfs-and-meters.md) | Reading bill PDFs, and meters linked to units | Done |
| [0012](0012-bill-allocation-and-george-formats.md) | Bill allocation, and George's two PDF formats | Done |
| [0013](0013-invoices.md) | Invoices from bills, marked paid | Done |
| [0014](0014-invoice-pdfs-and-templates.md) | Invoice PDFs, with payment details from invoice templates | Done |
| [0015](0015-login-walkthrough.md) | A walkthrough of the app beside the sign-in form | Done (checked by hand) |
| [0016](0016-rent-invoices.md) | Monthly rent invoices, on their own or with the municipal charges, emailed | Done |
| [0017](0017-manual-invoices.md) | Invoices made by hand, with their own lines; paid invoices can be reopened | Done |
| [0018](0018-session-cookies.md) | Revocable JWTs: the blacklist, and the refresh token in an HttpOnly cookie | Done |
| [0019](0019-settle-municipal-bills.md) | Municipal bills settled by one or more ledger payments | Done |
| [0020](0020-import-bank-statements.md) | Bank statements imported into the ledger | Done |
