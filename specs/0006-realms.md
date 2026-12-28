# 0006 — Realms: separate rentals, shared with invited people

- **Status:** Done (2026-11-07; written up afterwards, 2026-12-03; invitations changed 2026-12-24)
- **Depends on:** 0001–0005
- **Django apps:** `realms`, and every domain app
- **Touches:** frontend / backend / jobs
- **Release:** before releases were versioned; the migration moved existing data

## Why
Ruan asked for multi-tenancy "same shape as threadboss": separate sets of rentals (realms), each
shared with chosen people, and nobody seeing a realm they aren't in.

## Scope
- In: realms, memberships (admin or member), invitations by email with a register link, a
  focused realm per person, per-tab realms, every domain model scoped to a realm, delivery
  settings and summaries per realm, realm-isolation tests for every endpoint.
- Out (later specs): open sign-up; custom roles; moving data between realms.

## Design notes
- `apps.realms` (its own app, as Ruan asked): `Realm`, `RealmMembership` (admin, member),
  `RealmInvitation`, and `Profile`, which keeps each person's focused realm in a side table
  rather than a custom user model, because the NAS database already existed.
- Every domain model subclasses `TenantModel`; viewsets extend `RealmScopedViewSet`, serializers
  `RealmScopedSerializer`. Names unique per realm go in `realm_unique`. `InRealm` is a default
  DRF permission.
- Each browser tab sends `X-Realm`; without it the server uses the focused realm. Someone in no
  realm gets a clear "no realm" answer, not an empty app.
- `/api/realms/`: list, create, rename (admins), switch, members (role changes and removal by
  admins; at least one admin stays), leave, delete (typing the name), invitations (send, cancel).
  `/api/auth/register/` and `/api/auth/invitations/<token>/` work signed out;
  `/api/realms/invitations/<token>/accept/` and `reject/` answer with the signed-in account.
- An invitation is answered only through its link, which carries a random token and works once,
  for 7 days. The email address is just where it was sent: nobody checks that an account's
  address is really its owner's, so it never decides who sees or accepts an invitation, and an
  address that's already on an account can still register. If the email fails, the invitation
  still exists. `EMAIL_URL` is optional and only used for invites.
- Admins can copy every open link in their realm, so when an admin is removed, leaves or becomes
  a member, all of the realm's open invitations are cancelled.
- When someone leaves or is removed, `realms` sends `member_left`, and `notifications` switches
  off the realm's email summaries to their account's address.
- A new realm gets the maintenance tag and George's bill template. Summaries and delivery
  settings belong to their realm, and Hatchet tasks span every realm.
- Frontend: a realm switcher, realms pages, invite registration, and `enterRealm()`, which drops
  the old realm's cached data.

## Scenarios

### AT-0006-01 — I see my realm and my other realms
- When I ask who I am
- Then I see the realm I'm in, my role, and my other realms

### AT-0006-02 — Someone in no realm is told so
- Given I belong to no realm
- When I ask who I am
- Then I'm told I have no realm

### AT-0006-03 — A new realm is set up with me as admin
- When I create a realm
- Then I'm its admin, it's my focus, and it has the maintenance tag and George's template

### AT-0006-04 — Someone in no realm can create one
- Given I belong to no realm
- Then I can still create one

### AT-0006-05 — I see only my realms
- When I list realms
- Then I see only those I'm a member of

### AT-0006-06 — Other realms are not found
- When I open, rename or delete a realm I'm not in
- Then it isn't found

### AT-0006-07 — Switching remembers my realm
- When I switch realm
- Then it becomes my focus for next time

### AT-0006-08 — Only admins rename
- When a member renames the realm
- Then it's refused; an admin can

### AT-0006-09 — Members see the member list
- When a member opens the member list
- Then they see everyone in the realm, with their roles

### AT-0006-10 — Roles change, but one admin stays
- When an admin makes the last admin a member
- Then it's refused

### AT-0006-11 — Admins remove members
- When an admin removes a member
- Then they're out of the realm

### AT-0006-12 — Admins remove themselves by leaving
- When an admin tries to remove themselves
- Then it's refused: they leave instead

### AT-0006-13 — The only member can't leave
- When the only member leaves
- Then it's refused; they delete the realm instead

### AT-0006-14 — Members leave
- When a member leaves
- Then they're out, and the realm stays

### AT-0006-15 — The last admin hands over first
- When the last admin leaves while others remain
- Then they must name a member to take over, who becomes admin as they leave

### AT-0006-16 — Deleting needs the name and removes everything
- When an admin deletes the realm, typing its name
- Then the realm and all its data are gone, paid invoices and settled bills included, other realms
  are untouched, and it's nobody's focus
- And a wrong name, or a member trying, is refused

### AT-0006-17 — Only admins invite
- When a member sends an invitation
- Then it's refused

### AT-0006-18 — A new address gets a register link
- When an admin invites an address with no account
- Then an email with a register link is sent

### AT-0006-19 — Someone with an account gets the same link
- When an admin invites an address that has an account
- Then the email has the invitation's link, as for a new address

### AT-0006-20 — A failed email still invites
- When the invitation email can't be sent
- Then the invitation still exists, and the admin is told the email failed and given the link

### AT-0006-21 — No duplicate invitations or members
- When an admin invites someone already invited or already a member
- Then it's refused

### AT-0006-22 — Admins cancel invitations
- When an admin cancels an invitation
- Then it's gone

### AT-0006-23 — An account with my email doesn't get my invitation
- Given someone registered an account with my address, through a realm of their own
- When an admin invites me
- Then that account can't see or accept the invitation
- And I can still join with the link

### AT-0006-24 — Accepting joins and opens the realm
- When I open an invitation's link, signed in, and accept
- Then I'm a member and the realm is my focus
- And the link doesn't work a second time

### AT-0006-25 — Rejecting doesn't join
- When I reject an invitation
- Then I'm not a member

### AT-0006-26 — An invitation can't be answered without its link
- When I try to accept or reject an invitation without its token
- Then it isn't found, and it still waits for an answer

### AT-0006-27 — The invite link shows who invited me
- When I open a register link, signed out
- Then I see the realm and who invited me

### AT-0006-28 — Registering from an invite joins only that realm
- When I register from a register link
- Then I have an account, with the invited email, as a member of that realm and no other
- And the link doesn't work a second time

### AT-0006-29 — Registering checks the password and username
- When the password is weak, or the username is taken (in any letter case)
- Then registering is refused

### AT-0006-30 — There is no open sign-up
- When someone registers without a valid invitation
- Then it's refused

### AT-0006-31 — Summaries use their own realm
- Given two realms with their own delivery settings and summaries
- When the summaries are sent
- Then each realm's summary has its own figures and goes through its own settings

### AT-0006-32 — The first login gets a realm
- When the first login is made on a fresh install
- Then it's the admin of a realm called "My rentals"

### AT-0006-33 — Lists hide other realms
- Then every list shows only my realm's rows

### AT-0006-34 — Other realms' rows are not found
- When I open, change or delete another realm's row
- Then it isn't found, and the row is unchanged

### AT-0006-35 — Links can't point into another realm
- When a transaction names another realm's unit, account, beneficiary or tag
- Then it's refused

### AT-0006-36 — New rows land in my realm
- When I create anything
- Then it belongs to the realm I'm in, whatever I send

### AT-0006-37 — Names are unique per realm
- Then my realm can have a unit with the same name as another realm's, but not two of its own

### AT-0006-38 — Each tab works in its own realm
- Given I'm in two realms
- When a tab names one in `X-Realm`
- Then it sees that realm's data, whatever my focus

### AT-0006-39 — A realm I'm not in is refused
- When a tab names a realm I'm not in, or something that isn't a realm
- Then it's refused as not a member

### AT-0006-40 — Without a realm, the API says so
- Given I belong to no realm
- When I ask for realm data
- Then I'm told I have no realm

### AT-0006-41 — Signed-out requests are still refused
- When someone signed out asks for realm data
- Then they're refused as signed out, not as realm-less

### AT-0006-42 — The dashboard counts only my realm
- Then the dashboard's totals leave out other realms' money

### AT-0006-43 — Delivery settings are per realm
- Then each realm has its own SMTP and Telegram settings, and sees only its own

### AT-0006-44 — Invitations expire
- Given an invitation sent more than 7 days ago
- Then its link no longer works, it's off the pending list, and the address can be invited again

### AT-0006-45 — Links stop working when an admin goes
- Given open invitations
- When an admin is removed, leaves or is made a member
- Then none of the realm's open links work any more

### AT-0006-46 — Summaries to someone who left stop
- Given an email summary to a member's address
- When they leave or are removed
- Then it's switched off; other people's, and those in their other realms, carry on

## Decisions
- Ruan accepted: focus kept in `Profile`, not a custom user model; joining only by email invite
  plus register link, no open sign-up; delivery settings per realm; a server-wide `EMAIL_URL`
  optional and only for invites.
- Deliberate differences from threadboss: each tab sends `X-Realm`; the last member can't leave
  (they delete the realm, typing its name); leaving your last realm never deletes the user.
- 2026-12-24, after a security audit: invitations used to be matched to accounts by email
  address, which let anyone who had registered an address first take invitations sent to it. The
  in-app list of invitations, which relied on that, is gone.
- The upgrade migration put all existing data into a realm called "My rentals", with every
  existing user as admin.

## Implementation notes
- **Backend:** `apps/realms` (`models.py`, `access.py`, `services.py`, `views.py`), and every
  domain app moved onto `TenantModel`.
- **Tests:** `apps/realms/test_realms.py` and `apps/realms/test_isolation.py`. The isolation
  file also holds each later feature's own isolation tests (CLAUDE.md requires one per
  endpoint); those keep plain names, since they're not that feature's scenarios.
- **Invitation changes (2026-12-24):** no migration; an invitation's age comes from
  `created_at`, so ones older than 7 days stop working on upgrade. Summaries record no author, so
  only those sent to the leaver's own account address are switched off: Telegram ones, and ones to
  another address, have to be checked by hand under Summaries.
  Checked by hand in the browser: signing in from a link and accepting (at 375 px wide too),
  declining, a used link, an existing member, and switching account. **Not tested:** an
  invitation email reaching a real mail server, and two answers at the very same moment (the
  test answers one invitation twice, from two copies loaded before either was answered).
- **Checked:** the upgrade migration on a copy of the dev database. **Not tested:** that
  migration on the NAS's own data before it ran there.
- **Deleting a realm (2026-12-27)** failed once a unit had a rent or a hand-made invoice, or once
  a bill's invoice was marked paid. The links that keep units and accounts in use are now
  `RESTRICT` instead of `PROTECT`, which lets a whole realm go, and the paid-invoice rule moved
  out of a `pre_delete` receiver (0013). The three `restrict_deletes` migrations change nothing in
  the database. AT-0006-16's realm now has a row of every model that belongs to realms, and the
  test fails when a new model is missing from it (`theirs` in `apps/realms/conftest.py`).
- **The strict queryset (2026-12-27):** `apps/realms/querysets.py`. Rows that belong to a realm
  can't be listed, counted, changed or deleted without saying which one, so a forgotten filter is
  an error instead of a leak. The invoice models use it so far.
