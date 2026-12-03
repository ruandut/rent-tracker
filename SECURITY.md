# Security policy

## Reporting a vulnerability

Please don't open a public issue for a security problem. Report it privately through
**[Security → Report a vulnerability](https://github.com/ruandut/rent-tracker/security/advisories/new)**
on this repository. You'll get a reply within a few days, and credit in the advisory once a fix is
released, if you'd like it.

Useful things to include: what an attacker could do, the steps to reproduce it, and the version
(shown at the bottom of the user menu) or commit you tested.

## Supported versions

Only the latest release gets fixes. Servers run the `latest` image, so a fix reaches them with the
next release.

## Scope

In scope: the Django API, the React app, the published container image, and the generated Compose
file. Out of scope: a server's own network setup, and denial of service by volume.

## How the app protects data

- Every row belongs to a realm, and every endpoint is tested to keep other realms' rows out.
- Sign-in uses short-lived JWTs, a proof-of-work captcha, rate limits and optional two-factor
  (authenticator app, recovery codes or security key).
- Stored credentials and two-factor secrets are encrypted at rest.
- Secrets live only in the generated Compose file, which is never committed.
