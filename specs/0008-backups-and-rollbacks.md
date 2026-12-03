# 0008 — Database backups and rollbacks

- **Status:** Done (2026-11-26, fixed 2026-11-27; written up afterwards, 2026-12-03)
- **Depends on:** 0006
- **Django apps:** `core`; the code is django-foundation's `foundation.backups`
- **Touches:** backend / jobs / infra
- **Release:** before releases were versioned; needed new Compose contents (a backups volume and
  `BACKUP_ROOT`, then Hatchet's token and address for `web`)

## Why
The NAS database had no backups, and Ruan was told this was the next priority. A bad migration or
a broken disk would lose every rand ever recorded.

## Scope
- In: scheduled `pg_dump` backups with retention, "Back up now", rolling back to a backup, all in
  the Django admin for superusers; optional S3 or S3-compatible storage; a maintenance page while
  a rollback runs.
- Out (later specs): restoring a single realm; backups of the uploaded files apart from the
  database (bill attachments live in Postgres, so they're included).

## Design notes
- `foundation.backups`, run by the Hatchet worker. The image carries `pg_dump`/`pg_restore` 18 to
  match the `postgres:18` server. `web` and `worker` share the `rent-tracker-backups` volume
  (`BACKUP_ROOT`), or backups go to S3 when `AWS_S3_BACKUP_BUCKET` is set.
- Backups hold every realm's data, so only superusers see them; realm admins never do.
- The admin (in `web`) creates schedules' crons and queues "Back up now" through Hatchet, so `web`
  needs the Hatchet token and `HATCHET_CLIENT_SERVER_URL` as well as `worker` (fixed in
  f7d8b5b: before that, saving a schedule failed with "API token is required" and nightly
  backups never ran).
- While a rollback runs, every request (sign-in and token refresh included) answers 503 with a
  maintenance code, so nobody's session is thrown away; the healthcheck says so too, and the app
  shows a maintenance page and reloads itself when it's over. The middleware sits below
  WhiteNoise, so an open tab can still load the app's files.

## Scenarios

### AT-0008-01 — Backups are switched on
- Then the backups app is installed, its files are named `rent-tracker…`, and its maintenance
  check runs after static files are served

### AT-0008-02 — Only superusers see backups
- When a superuser opens backups or schedules in the admin, they see them
- When staff who aren't superusers try, they don't

### AT-0008-03 — During a rollback the app waits
- While a rollback runs
- Then the API, sign-in refresh, the healthcheck and the admin all say the app is down for
  maintenance, with a time to retry
- And afterwards everything answers again

## Decisions
- Only superusers, because a dump holds every realm.
- Across a migration, the admin only restores backups made since the last migration; fix forward
  with a patch release instead of rolling back past one (CLAUDE.md).

## Implementation notes
- **Code:** `foundation.backups` in `../django-foundation`, wired in `config/settings.py`;
  `Dockerfile` (Postgres 18 client); `deploy/compose.template.yml` (volume, Hatchet settings for
  `web`).
- **Tests:** `apps/core/test_backups.py` covers this app's wiring; the package's own tests
  cover backing up and rolling back.
- **Not covered here:** a real backup and rollback on the NAS, and S3 storage.
