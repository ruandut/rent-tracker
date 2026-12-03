# 0010 — Versioned releases, and showing which one runs

- **Status:** Done (2026-11-27; written up afterwards, 2026-12-03)
- **Depends on:** 0002
- **Django apps:** `accounts`
- **Touches:** frontend / backend / infra
- **Release:** 0.1.0, the first versioned release

## Why
Every merge to `main` reached the NAS straight away, and there was no way to tell from the app
which build was running, or to go back to an earlier one.

## Scope
- In: publishing the image only after CI passes (CI itself came with 0009's change); releases when
  `backend/pyproject.toml`'s version is new; the running version and commit in the user menu;
  updating and rolling back in the README.
- Out (later specs): showing an "Updatable" badge in UGOS (unproven).

## Design notes
- CLAUDE.md ("Git, CI, releases and deployment") and the README ("Releases and CI", "Updating",
  "Rolling back") hold the full flow. In short: Publish image runs after CI passes on `main`,
  pushes `main` and `sha-<commit>`, and when `v<version>` isn't a tag yet it also pushes
  `X.Y.Z`, `X.Y`, `X` and `latest`, tags the commit and publishes a GitHub Release.
  Pre-releases get only their own tag. The NAS runs `latest`, so only releases reach it.
- The image carries its commit (`APP_COMMIT`). `/api/auth/me/`'s `app` gives the version (from
  `pyproject.toml`) and commit; the public healthcheck doesn't, so outsiders can't tell.

## Scenarios

### AT-0010-01 — I see which release is running
- When I open the user menu
- Then I see the version, and the commit when the image carries one

### AT-0010-02 — The public healthcheck doesn't say
- When anyone asks the healthcheck
- Then it doesn't name the version

## Decisions
- Ruan asks for each release; never tag by hand, and never move or delete a published tag.

## Implementation notes
- **Code:** `.github/workflows/ci.yml`, `.github/workflows/publish-image.yml`, `Dockerfile`
  (`APP_COMMIT`), `apps/accounts/views.py` (`me`), the SPA's user menu.
- **Tests:** `apps/accounts/test_version.py`.
- **Not covered by a test:** the workflows themselves. GitHub shows Releases v0.1.0, v0.2.0 and
  v0.3.0 (checked 2026-12-03), so the release path has run. Whether the NAS picked up 0.3.0
  wasn't confirmed from here.
