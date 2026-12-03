# 0009 — Two-factor sign-in

- **Status:** Done (2026-11-27; written up afterwards, 2026-12-03)
- **Depends on:** 0007
- **Django apps:** `accounts`; the code is django-foundation's `foundation.mfa`
- **Touches:** frontend / backend / infra
- **Release:** before releases were versioned; needed new Compose contents
  (`MFA_ENCRYPTION_KEY`)

## Why
With the app on the internet (0007), a stolen password would be enough to see Ruan's finances. A
second factor stops that.

## Scope
- In: an authenticator app (TOTP), security keys or passkeys (WebAuthn), recovery codes; a
  Security page to manage them; sign-in that asks for a code or key after the password; the
  Django admin's login asking too.
- Out (later specs): forcing 2FA on everyone in a realm; SSO.

## Design notes
- `foundation.mfa` under `/api/auth/mfa/`. 2FA belongs to the account, not a realm, so
  `apps/accounts/urls.py` swaps the default `InRealm` permission for `IsAuthenticated`: someone
  in no realm, or in a tab naming a realm they aren't in, still manages their factors.
- With 2FA on, `POST /api/auth/token/` answers `mfa_required` and an `mfa_token` instead of
  tokens; `POST /api/auth/mfa/login/` with a code or key gives the tokens. Without 2FA, sign-in
  is unchanged.
- Ten recovery codes, each usable once.
- `MFA_ENCRYPTION_KEY` (Fernet) encrypts the secrets. Losing or changing it breaks everyone's
  app codes. The generator adds it, keeping the other secrets.

## Scenarios

### AT-0009-01 — Signing in with an app code
- Given I've set up an authenticator app
- When I sign in with my password
- Then I'm asked for a code, with no tokens yet
- And with the code I'm signed in, and my session works and refreshes like any other

### AT-0009-02 — A recovery code works once
- When I sign in with a recovery code, it works
- When I use the same code again, it's refused

### AT-0009-03 — Without 2FA, sign-in is unchanged
- Given I haven't set up 2FA
- When I sign in
- Then I get my tokens straight away

### AT-0009-04 — 2FA belongs to the account
- Given I'm in no realm, or my tab names a realm I'm not in
- Then I can still set up and see my 2FA
- And signed out, I can't

### AT-0009-05 — Nobody else sees or changes my keys
- Given someone in another realm has a security key
- Then I can't see, rename or remove it

### AT-0009-06 — I only see and change my own factors
- Given someone else has an authenticator app
- Then I don't see it, and removing "my" app doesn't touch theirs

### AT-0009-07 — The admin login asks for the code
- Given a superuser with an authenticator app
- When they sign in to the Django admin with only their password
- Then they aren't signed in until they give the code

## Decisions
- Uses django-foundation v0.2.0's MFA, so every app on the package shares it.

## Implementation notes
- **Code:** `foundation.mfa`; `apps/accounts/urls.py` (`account_wide`); the SPA's
  `src/routes/_app/security/` and `src/features/security/`, and the login form's second step.
- **Tests:** `apps/accounts/test_mfa.py`; AT-0009-05 is in `apps/realms/test_isolation.py`.
- **Not covered by a test:** passkeys and security keys in a real browser.
- The same change added CI (`lint` and `test`, see CLAUDE.md), which has no scenarios here.
