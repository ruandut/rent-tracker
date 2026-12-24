# 0003 — Scheduled summaries by email and Telegram

- **Status:** Done (2026-11-06; written up afterwards, 2026-12-03)
- **Depends on:** 0001
- **Django apps:** `notifications`
- **Touches:** frontend / backend / jobs
- **Release:** before releases were versioned

## Why
Ruan wants the account's position to arrive by itself (by email or Telegram, daily, weekly,
monthly or once) instead of having to open the app.

## Scope
- In: delivery settings (an SMTP server, a Telegram bot), summary schedules, a Hatchet task that
  sends what's due, a "Send test" button, the Summaries screen.
- Out (later specs): sending invoices to tenants; reading bank emails into transactions.

## Design notes
- `GET/PATCH /api/notifications/settings/` holds the delivery settings: SMTP host, port, user,
  password, from address; Telegram bot token. Per realm since 0006.
- Credentials are encrypted at rest with `apps/notifications/crypto.py` (a key derived from
  `DJANGO_SECRET_KEY`) and never returned: the API says only whether one is set. A blank value
  in a PATCH keeps the saved one.
- A saved SMTP password only goes to the server it was saved for: changing the host, port or TLS
  needs the password again, and removing the host forgets it.
- `/api/notifications/schedules/`: name, channel (email or Telegram), recipient (an email
  address or a Telegram chat id, which may be a negative group id), frequency (once, daily,
  weekly, monthly), start, enabled. `next_run_at` is worked out on save; a past start rolls
  forward to the next run, and a one-off in the past is refused.
- Repeats follow from the start time. Monthly on the 29th–31st falls on the last day of shorter
  months and returns to the chosen day after.
- The `send-due-summaries` Hatchet task runs every minute: it sends each due schedule once and
  moves it on. Missed runs (e.g. after downtime) send one summary, not a backlog. A failure is
  stored on the schedule (`last_error`) and the schedule still moves on. A one-off turns itself
  off after sending.
- The summary: account balance and each account's balance, plus money in and out this month
  and this year, in rand (`R 1 234.50`).
- `POST …/schedules/<id>/test/` sends now and reports success or the error, without moving the
  schedule.

## Scenarios

### AT-0003-01 — A schedule repeats from its start
- Given a schedule starting 15 January at 08:00
- Then daily runs on the 16th, weekly on the 22nd, monthly on 15 February, all at 08:00

### AT-0003-02 — A once-only schedule runs once
- Given a once-only schedule
- Then it runs at its start time, and never again

### AT-0003-03 — Monthly on the 31st uses short months' last day
- Given a monthly schedule starting 31 January
- Then it runs on 28 February, then 31 March

### AT-0003-04 — A summary covers the balance, the month and the year
- Given a bank account and this month's rent
- When a summary is built
- Then it shows the account balance, each account, and money in for the month and the year

### AT-0003-05 — Email goes through my mail server
- Given my realm's SMTP settings
- When a summary is emailed
- Then it's sent through my server, from my address, to the schedule's recipient

### AT-0003-06 — Telegram can send to a group
- When I give a group's chat id (a negative number)
- Then the schedule is saved

### AT-0003-07 — An unset channel says what's missing
- When a summary goes to email or Telegram and it isn't set up
- Then the error says "Email isn't set up" or "Telegram isn't set up"

### AT-0003-08 — A due schedule sends once and moves on
- When the task runs twice in a row
- Then one summary is sent, and the next run is in the future

### AT-0003-09 — Missed runs send one summary
- Given a daily schedule that hasn't run for 30 days
- Then one summary is sent, and the next run is within a day

### AT-0003-10 — A one-off turns itself off
- When a once-only schedule has sent
- Then it's disabled, with no next run

### AT-0003-11 — A failure is recorded, not retried every minute
- When sending fails
- Then the schedule shows the error, and the next try is the next scheduled run

### AT-0003-12 — Switched-off and future schedules wait
- Then nothing is sent for a disabled schedule, or one not yet due

### AT-0003-13 — A past start rolls forward
- When I create a monthly schedule that started 40 days ago
- Then its next run is in the future

### AT-0003-14 — A one-off in the past is refused
- When I create a once-only schedule for an hour ago
- Then I'm told the start time is wrong

### AT-0003-15 — Bad recipients are refused
- When the recipient isn't an email address (for email), or is a phone number or words (for
  Telegram)
- Then I'm told the recipient is wrong

### AT-0003-16 — Credentials are never shown again
- When I save an SMTP password and a bot token
- Then the settings say they are set, without showing them

### AT-0003-17 — Credentials are encrypted at rest
- Then a stored credential doesn't contain the plain value, and decrypts back to it

### AT-0003-18 — Leaving a credential blank keeps it
- When I save the settings with the password left blank
- Then the saved password stays

### AT-0003-19 — Send test reports without touching the schedule
- When I press Send test and delivery isn't set up
- Then I see why it failed, and the schedule's next run is unchanged

### AT-0003-20 — A mail server failure is explained in plain words
- Given my mail server refuses the login, the from address or the recipient, or can't be reached
- When an email is sent
- Then I'm told which of those went wrong, without the server's own reply, which goes to the
  server log instead

### AT-0003-21 — A new mail server needs the password again
- Given a saved SMTP password
- When an admin changes the server, port or TLS without entering the password
- Then it's refused, and nothing changes

### AT-0003-22 — Removing the mail server forgets its password
- When I clear the SMTP server
- Then the saved password is gone

### AT-0003-23 — One broken summary doesn't stop the others
- Given a summary that fails in a way nobody expected
- Then the other summaries still go out, and the broken one says it failed, without details

## Decisions
- Hatchet stays in production for this task (and later backups).

## Implementation notes
- **Backend:** `apps/notifications` (`models.py`, `delivery.py`, `services.py`, `crypto.py`,
  `tasks.py`); frontend `src/routes/_app/summaries/`.
- **Tests:** `apps/notifications/test_notifications.py`; realm isolation of settings and
  Send test in `apps/realms/test_isolation.py`.
- **Error messages** (AT-0003-20, added 2026-12-06): `DeliveryError` is an
  `apps.core.errors.UserFacingError`, and views show its `.message`, never `str(exc)`. A mail
  server's reply used to be shown as is; CodeQL flagged that as exposing exception details.
- **Checked live:** an email summary arrived from the NAS on 2026-11-06. **Not confirmed:** a
  live Telegram send, which has never been watched arriving from here.
- **Mail password and broken summaries** (AT-0003-21 to 23, added 2026-12-24 after a security
  audit): a realm's admin could point the mail server at their own and be sent the saved
  password. The form asks for the password again, checked in the browser. **Not tested:** a real
  mail server, or the change running in a real worker.
