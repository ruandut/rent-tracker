# 0007 — Safe on the internet: captcha, rate limits and security headers

- **Status:** Done (2026-11-26; written up afterwards, 2026-12-03)
- **Depends on:** 0006
- **Django apps:** `accounts`, `core`; the code lives in django-foundation (`foundation.security`)
- **Touches:** frontend / backend / infra
- **Release:** before releases were versioned; needed new Compose contents (`ALTCHA_HMAC_KEY`,
  `NUM_PROXIES`, `HTTPS`)

## Why
Ruan wanted to reach the app from outside the home network. Exposed to the internet, sign-in can
be guessed at and the app can be framed or hammered, so it needs the usual protections first.

## Scope
- In: an ALTCHA proof-of-work captcha on sign-in, invitation sign-up and the Django admin's
  login; rate limits; security headers; an HTTPS switch.
- Out (later specs): two-factor sign-in (0009).

## Design notes
- `GET /api/auth/captcha/` issues a signed challenge carrying its issue time, uncached, to
  anyone. A solved challenge works once, not before `CAPTCHA_MIN_SECONDS` (3 s) after issue,
  and only if signed with this server's `ALTCHA_HMAC_KEY` by this endpoint. The captcha is
  checked before the password, so a guess without it learns nothing.
  `ALTCHA_VERIFICATION_ENABLED=false` turns it off (for development).
- Rate limits: per account when signed in, per IP when not, and stricter per IP on the sign-in
  routes. `X-Forwarded-For` is only trusted for `NUM_PROXIES` proxies. The healthcheck is never
  limited, or Docker would restart a healthy app. Counters and used challenges live in a
  Postgres cache table (there's no Redis), so they hold across workers.
- Headers on API responses and app pages: a Content Security Policy, Permissions-Policy,
  `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, and
  `Cross-Origin-Opener-Policy: same-origin`. `HTTPS=true` adds secure cookies and HSTS.
- On 2026-11-26 this moved into the shared django-foundation package, unchanged; it's switched
  on in `config/settings.py`. Fixes go in the package.

## Scenarios

### AT-0007-01 — A challenge is public and fresh
- When anyone asks for a captcha challenge
- Then they get one, uncached, stamped with the time it was issued

### AT-0007-02 — Signing in with a solved captcha
- When I sign in with my password and a solved captcha
- Then I'm signed in

### AT-0007-03 — Signing in needs the captcha
- When I sign in without one
- Then I'm told "Complete the captcha first."

### AT-0007-04 — The captcha is checked before the password
- When someone tries a wrong password without a captcha
- Then they're only told to complete the captcha, learning nothing about the password

### AT-0007-05 — A solved captcha works once
- When a solved captcha is used a second time
- Then it's refused as already used

### AT-0007-06 — Solving too fast is refused
- When a captcha is sent back sooner than a person could solve it
- Then it's refused, and that solution can't be used later either

### AT-0007-07 — The issue time can't be backdated
- When the challenge's issue time is altered
- Then it's refused as invalid

### AT-0007-08 — A forged challenge is refused
- When a challenge was signed with another key
- Then it's refused as invalid

### AT-0007-09 — Registering needs the captcha
- When I register from an invitation without a captcha
- Then no account is made until I solve one

### AT-0007-10 — The admin login needs the captcha
- When a superuser signs in to the Django admin without the captcha
- Then they're told to complete it, and aren't signed in until they do

### AT-0007-11 — The captcha can be switched off
- Given verification is turned off
- Then I can sign in without it

### AT-0007-12 — Sign-in is limited per address
- When one address tries to sign in too often
- Then it's told to slow down, even with a new client, and a forged `X-Forwarded-For` doesn't
  get around it

### AT-0007-13 — Signed-in requests are limited per account
- When I make too many requests
- Then I'm told to slow down

### AT-0007-14 — Signed-out requests are limited per address
- When an address calls public routes too often
- Then it's told to slow down, but the healthcheck always answers

### AT-0007-15 — Limits are shared through Postgres
- Then the cache that holds counters and used challenges is the Postgres table

### AT-0007-16 — API responses carry security headers
- When the API answers
- Then it carries the CSP, frame, sniffing, referrer, opener and permissions headers

### AT-0007-17 — App pages carry security headers
- When an app page is served
- Then it carries the same headers

### AT-0007-18 — HTTPS mode hardens cookies and sends HSTS
- Given HTTPS is on
- Then responses carry Strict-Transport-Security

## Decisions
- ALTCHA (self-hosted proof of work), not a third-party captcha service.
- Moved into django-foundation so every app built on it gets the same fixes.

## Implementation notes
- **Code:** `foundation.security` in `../django-foundation` (v0.1.0 then), switched on in
  `config/settings.py`; the admin login hook in `config/urls.py`. The SPA's login and register
  forms embed the widget.
- **Tests:** `apps/accounts/test_captcha.py` (the tests stayed here when the code moved).
  AT-0007-17 goes through the real resolver and middleware.
- **Not covered by a test:** the widget in the browser, and the generator's new questions.
