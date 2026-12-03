# 0014 — Invoice PDFs, with payment details from invoice templates

- **Status:** Done (2026-12-03, after 0.3.0)
- **Depends on:** 0013
- **Django apps:** `invoices`, `ledger`
- **Touches:** frontend / backend
- **Release:** minor (migrations `ledger.0008`, `invoices.0002`), not released yet; no new
  Compose contents

## Why
Ruan needed each invoice as a PDF, with payment details, to send to the tenant. Ruan asked to
fill the payment details from "the loaded payment cards" (the bank accounts under Payment
methods).

## Scope
- In: invoice templates (sender, bank details, footer note) per unit with one default per realm;
  bank details on payment methods; a tenant name and email on rental units; a PDF per invoice;
  PDF buttons on the bill page and `/invoices`.
- Out (later specs): emailing invoices to tenants; a logo or custom layout.

## Design notes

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

## Scenarios

### AT-0014-01 — The PDF has lines, totals and how to pay
- When I download the house's invoice
- Then it's named "Invoice 2026-11-01 House.pdf" and shows who it's from, the invoice number,
  issue and due dates, the tenant it's billed to, each line, the totals, and the bank details
  with the invoice number as the reference

### AT-0014-02 — Without bank details it says to ask
- Given the template has no bank details and the flat has no tenant
- Then the flat's PDF says "Ask for payment details." and is billed to the flat by name

### AT-0014-03 — A paid invoice says paid
- Given the invoice was paid on 5 December
- Then its PDF is headed PAID, says when, and doesn't ask for payment

### AT-0014-04 — The owner's invoice lists its journals
- Then the owner's PDF is the owner's share, with the deposit journal and its own date

### AT-0014-05 — A unit's own template replaces the default
- Given the flat has its own template with another bank
- Then the flat's PDF uses it, the house's uses the default, and the owner's always uses the
  default

### AT-0014-06 — A unit is on one template only
- When I put the house on a second template
- Then I'm told "House already uses the One template"

### AT-0014-07 — Every realm starts with a default
- Then each realm has an empty default template, which I can fill from a bank account

### AT-0014-08 — There is always one default
- When I delete the default, or switch it off
- Then it's refused
- When I make another template the default
- Then the old one stops being it, and can then be deleted

### AT-0014-09 — Units keep their tenant
- When I set a unit's tenant name
- Then its name and email are kept

## Decisions
- Payment details are copied from a payment method, not linked, so a later change to the
  account doesn't rewrite old templates.
- ReportLab, so the image needs no system libraries.

## Implementation notes
Built as designed above.

- **Code:** `apps/invoices/pdf.py`, `InvoiceTemplate` in `apps/invoices/models.py`,
  `apps/ledger` (tenant fields, bank details), `src/routes/_app/invoice-templates/`.
- **Tests:** `apps/invoices/test_invoice_pdf.py`; realm isolation (templates can't take another
  realm's units; another realm's PDF isn't found) in `apps/realms/test_isolation.py`.
- **Not tested:** how the PDF looks when opened, beyond the text it contains.
