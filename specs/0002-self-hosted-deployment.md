# 0002 — Running on my own server

- **Status:** Done (2026-11-06, with later additions; written up afterwards, 2026-12-03)
- **Depends on:** 0001
- **Django apps:** `core`, `accounts`
- **Touches:** backend / infra
- **Release:** before releases were versioned; every change here needed new Compose contents

## Why
Ruan runs the app on a UGREEN NAS through the UGOS Docker app, which takes a Compose file pasted
in by hand and pulls images; it can't build them reliably. Anyone else should be able to deploy
it the same way to their own server.

## Scope
- In: one image serving the API and the built frontend; a generated Compose file with its
  secrets; the image published from `main`; first-time setup without one-shot containers; a
  first login; a public hostname and tunnel.
- Out (later specs): versioned releases (0010), backups (0008).

## Design notes
- Django serves the built SPA through WhiteNoise. Every path that isn't `api/`, `admin/` or
  `static/` returns `index.html`, uncached, so a new release shows on the next reload.
- `make compose` (`scripts/generate_compose.sh`) asks for the server's address, port, first
  login, the GitHub repo whose image to run, and optionally a public https hostname, the proxies
  in front and a tunnel's Docker network. It writes `deploy/rent-tracker.compose.yml`
  (gitignored) from `deploy/compose.template.yml`. Rerunning it keeps the earlier answers and
  the existing secrets, and adds missing ones.
- Startup order is explicit: Postgres is healthy only once it accepts TCP connections; the
  Hatchet token step waits for Hatchet's config. Setup steps run in the background inside
  `postgres` and `hatchet`, because UGOS marks a project as Error when any container has
  stopped. Volume names are fixed.
- `bootstrap_admin` makes the first login from `ADMIN_USERNAME` / `ADMIN_PASSWORD` once, and
  never resets its password afterwards.
- GitHub Actions builds and publishes the image on every push to `main` (built from GitHub's
  source archive at first, since some hosts' Docker has no git; servers no longer build).

## Scenarios

### AT-0002-01 — Every app page is served
- When I open any of the app's pages directly, e.g. `/transactions` or `/payment-methods/`
- Then the server answers with the app

### AT-0002-02 — The API, the admin and static files stay with Django
- When I open `/api/…`, `/admin/…` or `/static/…`
- Then the app page isn't served in their place

### AT-0002-03 — Opening a page directly doesn't fail
- When I open an app page by its address
- Then it loads, rather than erroring (the catch-all once passed its capture groups to the
  view, and every page returned a 500)

### AT-0002-04 — A new release shows on reload
- When the app page is served
- Then it isn't cached, so the next reload picks up a new release

### AT-0002-05 — The first login is made once and never reset
- Given `ADMIN_USERNAME` and `ADMIN_PASSWORD` are set
- When the container starts, and starts again after I've changed my password
- Then the login exists, and my password is the one I chose

### AT-0002-06 — No first login without credentials
- When the credentials aren't set
- Then setup stops and says so

## Decisions
- No one-shot containers (UGOS shows them as Error); setup runs inside `postgres` and `hatchet`.
- Servers pull the published image and never build; the Mac never builds the production image.
- A real address only belongs in generated output: the repo stays deployable by anyone.

## Implementation notes
- **Files:** `Dockerfile`, `deploy/compose.template.yml`, `scripts/generate_compose.sh`,
  `apps/core/views.py` (`spa`), `config/urls.py` (`SPA_ROUTE`, non-capturing groups),
  `apps/accounts/management/commands/bootstrap_admin.py`.
- **Tests:** `apps/core/test_spa.py`, `apps/accounts/test_bootstrap_admin.py`. The route is
  tested through the resolver, not just its regex (AT-0002-03 was that bug).
- **Not covered by a test:** the Compose generator, healthchecks and startup order, the public
  hostname and tunnel (4240b46), publishing the image. They were proven by deploying to the NAS,
  first on 2026-11-06. Compose changes are checked as CLAUDE.md says: `postgres` and `hatchet`
  on a throwaway project, fresh install and upgrade.
