# 0018 — Revocable JWTs: the blacklist, and the refresh token in an HttpOnly cookie

- **Status:** Done (2026-12-24)
- **Depends on:** 0007, 0009; django-foundation's spec 0018 (revocable sign-in tokens), in the
  first release that has it. Moving from 0.4.1 also means doing the upgrade steps of 0.4.2,
  0.5.0 and 0.6.0 first, oldest first.
- **Django apps:** `accounts`; SimpleJWT's `token_blacklist`; the token views and cookie are
  django-foundation's (`foundation.security`, `foundation.mfa`)
- **Touches:** frontend / backend / jobs
- **Release:** minor (the blacklist's migrations); new Compose contents: no. Everyone signs in
  again once.

## Why
A security audit of a sister app with the same sign-in found the same gaps here (checked
2026-12-24 against `config/settings.py`, `stores/auth.ts` and django-foundation 0.4.1):

- **Nothing can be revoked.** `SIMPLE_JWT` sets `ROTATE_REFRESH_TOKENS` but neither
  `token_blacklist` nor `BLACKLIST_AFTER_ROTATION`, so every refresh token works for its full 14
  days, even after it's been rotated. A stolen one can be refreshed forever.
- **Signing out only forgets.** The sidebar's sign-out clears the browser's storage; a copied
  refresh token keeps working.
- **A password change doesn't end sessions.** Unlike the audited app, `CHECK_REVOKE_TOKEN` isn't
  set either, so changing or resetting a password (in the Django admin; the app has no page for
  it) leaves every old session signed in. Only making the account inactive stops them.
- **The 14-day refresh token is in `localStorage`** (`rent-tracker.auth`), where any script on
  the page can read it. The strict CSP (`script-src 'self'`) and no `innerHTML` /
  `dangerouslySetInnerHTML` / `eval` in the frontend keep that unlikely, but a compromised npm
  package would turn one moment of XSS into a session that never ends.

The sessions in question open Ruan's finances, and the app is on the internet (0007).

## Scope
- In: SimpleJWT's blacklist with blacklisting after rotation; a sign-out endpoint that
  blacklists; ending every token of the account when a used refresh token comes back, with a
  short grace for tabs refreshing at once; a password change blacklisting the account's tokens;
  the refresh token in an HttpOnly cookie and the access token in memory only; CSRF protection
  for the cookie routes; a daily cleanup of expired tokens.
- Out (later specs): a fixed upper limit on a session's length (an `auth_time` claim carried
  through rotation); a list of my signed-in devices on the Security page; checking revocation on
  every API request; moving away from JWTs (considered and declined, see Decisions).
- Not relevant here, though in the audit: websockets (this app has none), the password hash in
  tokens (`CHECK_REVOKE_TOKEN` is off), Excel uploads (no `.xlsx` reading).

## Design notes

### Blacklist and rotation
- `rest_framework_simplejwt.token_blacklist` in `INSTALLED_APPS`, and
  `BLACKLIST_AFTER_ROTATION: True`. Each refresh token issued is recorded as an
  `OutstandingToken`; a rotated one is blacklisted. Lifetimes are unchanged (access 15 minutes,
  refresh 14 days).
- Every way of getting tokens goes through SimpleJWT's `RefreshToken.for_user` (or the
  serializer's `get_token`), so each one is outstanding, including the 2FA step in
  `foundation.mfa`.
- **Reuse ends the account's tokens.** A custom refresh serializer: when the refresh token sent
  is already blacklisted —
  - blacklisted less than **10 seconds** ago → 401 with code `token_rotated`, and nothing else
    happens: another tab just won the race, the browser already holds the new cookie, and the
    client retries once;
  - longer ago → treat it as stolen: blacklist every outstanding, unexpired refresh token of
    that user, and 401. Every device signs in again.
- **Password changes** blacklist every outstanding refresh token of the user (a `pre_save` on
  the user when the password hash changes, so the admin, `changepassword` and any later reset
  page are all covered).
- **Inactive accounts** can't refresh (SimpleJWT checks `is_active` on refresh) or use an access
  token (`JWTAuthentication` checks it too).
- Access tokens aren't checked against the blacklist, so one already issued lives out its 15
  minutes after a revoke (see Decisions).
- **Sign-out**: `POST /api/auth/token/logout/` blacklists the token in the cookie and clears the
  cookie. It answers 204 even with no or a bad cookie.
- **Cleanup**: a daily Hatchet task (cron) runs SimpleJWT's `flushexpiredtokens`, which deletes
  outstanding and blacklisted rows whose tokens have expired. It closes old connections around
  the ORM work.

### The cookie
- `POST /api/auth/token/`, `POST /api/auth/mfa/login/` and `POST /api/auth/token/refresh/` set
  the refresh token as a cookie and answer `{"access": "…"}` only. Refresh reads the cookie,
  not a body.
- Cookie: foundation's `refresh_token`, `HttpOnly`, `SameSite=Strict`,
  `Path=/api/auth/token/`, `Max-Age` the refresh lifetime. `Secure` follows the `HTTPS`
  setting, like the session and CSRF cookies: a LAN-only install (`HTTPS=false`) is served
  over http, where browsers drop `Secure` cookies.
- **CSRF** for refresh and sign-out (the only routes that read the cookie):
  - `SameSite=Strict`;
  - the `Origin` header, when present, must be the request's own origin or one of
    `CSRF_TRUSTED_ORIGINS`, else 403;
  - an `X-Requested-With` header (foundation's `TOKEN_CSRF_HEADER`), else 403: a cross-site
    page can't send it without a CORS preflight, which this app's CORS settings refuse.
  Everything else keeps `Authorization: Bearer`, which a browser never sends on its own, so the
  rest of the API needs no CSRF token.
- Account-wide routes: refresh and sign-out opt out of `InRealm` like the 2FA routes, and
  ignore `X-Realm`.

### The frontend
- `stores/auth.ts` keeps the access token in a plain (not persisted) Zustand store. On first
  load it removes the old `rent-tracker.auth` key from `localStorage`.
- On page load, `_app.tsx`'s guard awaits one refresh: success → in; 401 → `/login`. The login
  route does the same in reverse. `isLoggedIn()` becomes this async check.
- Refreshing across tabs: each tab keeps its own access token; the cookie is shared. Where
  `navigator.locks` exists (a secure context), refreshes run under one lock
  (`rent-tracker.refresh`), so tabs take turns and each sends the latest cookie. Over plain http
  there's no lock, and the server's 10-second grace plus one retry on `token_rotated` covers the
  race. Within a tab, concurrent 401s still share one refresh, as now.
- Sign-out calls the logout endpoint, then clears the store and the query cache.
- Files still come through `fetch` with the bearer token (unchanged).

### What this doesn't stop
Malicious code running in an open tab can still call the API with the in-memory access token,
or copy that token for its last minutes. The cookie stops it walking off with a credential that
outlives the tab. The CSP stays the main defence.

### Upgrading
After the release, the old tokens in `localStorage` aren't accepted by the new refresh endpoint
(it reads only the cookie, and they were never recorded as outstanding), so everyone signs in
once more. The migrations only add the blacklist's tables.

## Scenarios

### AT-0018-01 — Signing in gives a cookie, not a refresh token
- Given I have no second factor
- When I sign in with my password
- Then the answer has an access token and no refresh token
- And it sets an HttpOnly, SameSite=Strict refresh cookie scoped to `/api/auth/token/`

### AT-0018-02 — The second step of 2FA gives the cookie too
- Given I have an authenticator app
- When I finish signing in with a code
- Then I get an access token and the refresh cookie, and no refresh token in the answer

### AT-0018-03 — Refreshing uses the cookie and rotates it
- Given I'm signed in
- When my access token runs out and the app refreshes
- Then I get a new access token and a new cookie, and the old cookie's token no longer refreshes

### AT-0018-04 — A reused refresh token signs the account out everywhere
- Given I'm signed in on my laptop and my phone, and the laptop's refresh token was rotated more
  than 10 seconds ago
- When someone sends the laptop's old token
- Then it's refused
- And neither the laptop's current token nor the phone's can refresh any more

### AT-0018-05 — Two tabs refreshing at once don't sign me out
- Given two tabs send the same refresh cookie at the same moment
- Then one gets new tokens, the other is told `token_rotated`
- And the other's retry with the new cookie succeeds, and I stay signed in

### AT-0018-06 — Signing out ends that session for real
- Given I'm signed in on my laptop and my phone
- When I sign out on my laptop
- Then the laptop's cookie is cleared, and a copy of its refresh token is refused
- And my phone stays signed in

### AT-0018-07 — Changing my password signs out every session
- Given I'm signed in on two devices
- When my password is changed or reset
- Then neither device can refresh any more

### AT-0018-08 — An inactive account can't refresh
- Given I'm signed in
- When an admin makes my account inactive
- Then refreshing is refused

### AT-0018-09 — Another site can't use my cookie
- Given I'm signed in
- When a refresh or sign-out arrives from another origin, or without the app's header
- Then it's refused with 403, and my tokens are untouched

### AT-0018-10 — The cookie is Secure exactly when HTTPS is on
- With `HTTPS` on, the refresh cookie is `Secure`
- With `HTTPS=false` (a LAN-only install), it isn't, so sign-in works over http

### AT-0018-11 — Expired tokens are cleaned up
- Given an outstanding token and a blacklisted one that have both expired, and one that hasn't
- When the daily cleanup runs
- Then the expired ones are gone, and the current one still refreshes

### AT-0018-12 — Refresh and sign-out work whatever realm my tab names
- Given my tab names a realm I've left, or none
- Then refreshing and signing out still work
- And signing out blacklists only the token in my own cookie

### AT-0018-13 — Reloading keeps me signed in, with nothing secret stored (checked by hand)
- Given I'm signed in
- When I reload the page
- Then I'm still signed in after one refresh
- And `localStorage` holds no token, and the old `rent-tracker.auth` key is gone

## Decisions
Ruan chose (2026-12-24):

- **Keep JWTs.** Django's sessions were weighed: as secure once JWTs are revocable, and less
  custom code for this app alone, but django-foundation's other apps (eden-tracker, rag,
  millrace) use SimpleJWT, two of them over websockets, and one shared fix serves all of them.
- **SimpleJWT's `token_blacklist`** for revocation, rather than a session table of our own.
- **The refresh token in an HttpOnly cookie; the access token stays in memory** and in the
  `Authorization` header. A cookie for it would make every endpoint need CSRF protection, and
  it only lives 15 minutes.
- **Built in django-foundation**, as its spec 0018: the cookie, the token views (`LoginView`,
  the 2FA step, refresh, logout), the refresh serializer with reuse handling, the
  password-change hook, the cleanup task and system checks, released as a minor version so its
  other apps get the same fix. This spec covers adopting it: settings, URLs and the frontend.
  Its scenarios prove the wiring end to end.
- **Reuse ends every session of the account**, not just the one the token came from: simplest,
  and reuse outside the grace window means theft.
- **Access tokens aren't checked against the blacklist**: one issued before a revoke can live up
  to 15 minutes, rather than a query on every request.
- **A fixed session limit (the audit's step 6)** is a later spec.

## Implementation notes
Built on django-foundation 0.7.1; 0.7.0 implements the server side (its spec 0018). Moving from
0.4.1, the upgrade steps of 0.4.2, 0.5.0, 0.6.0 and 0.7.1 were "none"; 0.7.0's were done.

Key files:

- `backend/config/settings.py`: `token_blacklist` installed; `foundation.tokens(env,
  debug=DEBUG)` replaces this app's own `SIMPLE_JWT` (same lifetimes).
- `backend/apps/accounts/urls.py`: `token/refresh/` → foundation's `RefreshView`, new
  `token/logout/` → `LogoutView`.
- `backend/apps/realms/views.py`: joining from an invitation signs in through
  `tokens.respond()`, so it too answers `{"access"}` and sets the cookie (the spec didn't name
  this route).
- `frontend/src/stores/auth.ts`: the access token in a plain Zustand store; the old
  `rent-tracker.auth` key removed on load; `isLoggedIn()` is async and refreshes once;
  refreshes send `X-Requested-With: rent-tracker`, retry once on `token_rotated`, and run under
  `navigator.locks` where it exists; `logout()` calls `token/logout/`.
- `frontend/src/routes/_app.tsx`, `login.tsx`: async guards. `src/features/auth/` and
  `src/features/shell/user-menu.tsx`: the new store and sign-out.
- Tests: `backend/apps/accounts/test_tokens.py` (AT-0018-01..11, plus joining from an
  invitation), `backend/apps/realms/test_isolation.py` (AT-0018-12). `test_mfa.py`,
  `test_captcha.py` and `core/test_backups.py` now refresh with the cookie.

Deviations and additions:

- From django-foundation: only a token blacklisted by rotation counts as reused. One revoked by
  signing out or a password change, sent again, is a plain 401 `token_not_valid`, so an old
  device refreshing later can't sign out the session that replaced it. A password hash Django
  upgrades on sign-in (after a Django upgrade) ends the account's other sessions once.
- A refresh answered 429 isn't treated as a sign-out. On 0.7.0, refresh shared the sign-in
  routes' strict per-IP limit (`THROTTLE_AUTH`, 10/min), which reloading the page a few times
  in a minute reached while checking this by hand. 0.7.1 gives refresh and sign-out their own
  limit (`THROTTLE_REFRESH`, 60/min); the frontend keeps the 429 handling as a fallback.
- Once a refresh says the tab has no session, the login page's guard doesn't ask again, so a
  signed-out page load makes one refresh request, not two.

Checked by hand (AT-0018-13), in the in-app browser against `make api` and `make web` on
localhost: signing in left `localStorage` with only the filters and realm and
`document.cookie` empty; a reload made one refresh (200) and stayed signed in; signing out
called `token/logout/` (204), and the next load went to the login page after one 401; signing
in again in the same tab worked.

Not tested: two real tabs racing (the tests send the same cookie twice; localhost counts as a
secure context, so the browser check used the Web Locks path, not the grace window alone); a
LAN install over plain http (`HTTPS=false`); the `web` and `worker` containers, which only run
for real after a publish; `flush-expired-tokens` on a real Hatchet server (the test uses the
SDK's `mock_run`).
