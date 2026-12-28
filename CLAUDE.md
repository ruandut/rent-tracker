# Rent Tracker

Tracks money in and out of a rental bank account, plus utilities and municipal charges per unit.
The [README](README.md) covers the stack, setup, commands and deployment; read it first. Each
feature's spec, with its acceptance tests, is in [`specs/`](specs/README.md). These are the
rules that aren't obvious from the code.

## CI/CD

We use **trunk-based development**: `main` is the only long-lived branch, every change reaches it
through a short-lived branch and a pull request, and `main` is always green and always
releasable. Releasing is a separate, deliberate step: a version bump. The README's "CI/CD",
"Updating" and "Rolling back" sections are the user-facing version of this.

### The flow

1. Cut a branch from an up-to-date `main`: `spec/NNNN-short-name` for a feature (the spec file's
   name, with its spec, code and tests), else `fix/…`, `docs/…`, `chore/…`; `release/X.Y.Z` for a
   release. Keep it small and short-lived: hours or days, not weeks.
2. Run `make test` and `make check`, then push and open a pull request into `main`. Fill in the
   template's Release, Compose and Tested lines.
3. **CI** runs on the pull request. It must pass, and the branch must be up to date with `main`
   ("Update branch" when it isn't).
4. Merge (merge commits only). GitHub deletes the branch; delete your local copy.
5. **CI** runs again on `main`. When it passes, **Publish image** builds that commit and pushes it
   as `main` and `sha-<commit>`. Nothing is deployed: servers run `latest`.
6. **Release** when Ruan asks: a `release/X.Y.Z` pull request that bumps `version` in
   `backend/pyproject.toml` (and `uv lock`). Once it merges, Publish image sees a version with no
   `v<version>` tag, so it also pushes `X.Y.Z`, `X.Y`, `X` and `latest`, tags the commit and
   publishes a GitHub Release with notes from the merged pull requests. Servers update to it.

### Workflows and automation

| What | Where | Runs on | Does |
|---|---|---|---|
| CI | `.github/workflows/ci.yml` | every pull request; pushes to `main` | `lint`: ruff check and format (only the `lint` dependency group), the frontend's `vp build`, `vp check` and `vp test run`, `docker buildx build --check .`. `test`: pytest against a Postgres 18 service with throwaway secrets. A newer push to the same ref cancels the older run. |
| Publish image | `.github/workflows/publish-image.yml` | CI passing on a push to `main`; "Run workflow" on `main` | Builds the image once, pushes `main` and `sha-<commit>`, and releases when the version is new. Pre-releases (`a`/`b`/`rc`/`.dev`) get only their own tag, never `latest`. |
| Dependabot | `.github/dependabot.yml` | weekly; security advisories as they land | Pull requests into `main`: grouped minor and patch updates per ecosystem (uv, npm, Actions, Docker), majors on their own. Vite+ is ignored and upgraded by hand (README). |
| CodeQL | GitHub's default setup (Settings → Code security) | pull requests into `main`; pushes to `main`; weekly | Code scanning. A finding is a review comment on the pull request, and unresolved comments block the merge. |

- **Actions are pinned to commit SHAs**, with the version in a comment (`@<sha> # v4.4.0`).
  Add new ones the same way; Dependabot keeps them current.
- **Never build the production image on the Mac.** CI lints the Dockerfile; Publish image builds
  it. So nothing builds the image before a merge: when a change touches the Dockerfile or base
  images, check the build's steps locally in the base image (without building the image).

### Rules on GitHub

Rulesets live on GitHub, not in the repo (Settings → Rules), with no one able to bypass them:

- **Protect main**: requires a pull request (all review threads resolved), the `lint` and `test`
  checks, and the branch up to date; blocks force pushes and deletion. The job names `lint` and
  `test` are its required checks: rename or add a required job only together with it, or every
  pull request waits forever.
- **Protect release tags**: `v*` tags can't be moved or deleted.

Repository settings that go with them (Settings → General → Pull Requests): merge commits only
(no squash or rebase), **Always suggest updating pull request branches** on (the "Update branch"
button), **Automatically delete head branches** on, and auto-merge off. Set all of these, and
both rulesets, in every repository that follows this flow: nothing in the repo enforces them.

### Working rules

- Never merge a pull request or turn on auto-merge unless Ruan asks. Never push to `main`.
- Bump the version only when Ruan asks; never tag by hand, and never move or delete a published
  tag or image version: rolling back pins them. Patch for fixes; minor for features, migrations
  or new Compose contents (say which in the PR, so the notes carry it); major for breaking
  changes.
- **The NAS runs `latest`**, so only releases reach it. The app shows its version and commit at
  the bottom of the user menu (`/api/auth/me/`'s `app`; the public healthcheck doesn't say).
- **Rolling back** is pinning the Compose file's image to an earlier version (`:0.1.0`) and
  redeploying, then going back to `latest` once a fix is released. Across a migration that isn't
  safe, and the admin only restores backups made since the last migration, so fix forward with a
  patch release instead.
- The NAS is managed through the UGOS Docker app, so its Compose file gets pasted in by hand. Any
  change that needs new Compose contents must say so, because a merge alone won't apply it. When
  a release needs the new contents (a new required setting), paste them before updating.

## Secrets

- `deploy/rent-tracker.compose.yml` holds real secrets. It's gitignored and must never be
  committed, printed or read into a conversation. Only `deploy/compose.template.yml` belongs in git.
- Change deployment settings in the template, then rerun `scripts/generate_compose.sh`, which keeps
  the existing secrets. Compare a hash of them before and after rather than displaying them.
- Postgres keeps the password it was created with, and Docker volumes outlive containers. A file
  with new secrets locks the app out of an existing database.
- Before committing, check that no secret values are in the staged diff.

## Production Compose

- Don't add one-shot containers. UGOS flags a project as Error when any container has stopped, so
  setup steps run in the background inside `postgres` and `hatchet`.
- Make startup order explicit: healthchecks prove that a dependency is really usable, and
  `depends_on` waits for them. Postgres readiness must be checked over TCP, because it answers on
  its socket during first-time setup, before other containers can connect.
- Keep volume names fixed, so they don't depend on what the Docker app calls the project.
- `web` talks to Hatchet as well as `worker`: the Django admin creates backup schedules' crons
  and queues "Back up now". Both read the token from the `hatchet_token` volume at start, and
  both need `HATCHET_CLIENT_SERVER_URL`, since the token names Hatchet's API as `localhost:8888`.
- A real address only belongs in generated output. The repo must stay deployable by anyone.

## Architecture skills

Load the matching skill before writing, reviewing or refactoring code, and work through its
"Finished when" list before calling the work done:

- `django-architecture` for anything in `backend/`.
- `react-architecture` for anything in `frontend/`.

How they apply here:

- Where a skill and this file differ, this file wins.
- Apply a skill to the code being touched. Don't restructure the rest unless Ruan asks.
- Where `react-architecture` says `lib/network/`, this project has `lib/api.ts`.

## Backend

- The captcha, rate limits, security headers, Postgres cache and Hatchet worker come from the
  shared `django-foundation` package (`../django-foundation`), switched on in `config/settings.py`.
  Change that code in the package, so every app built on it gets the fix.
- When moving django-foundation to a new tag, read the Upgrade steps of every version after the
  current one in its README's Release notes, oldest first, do them, then run `manage.py check`.
- Everything is multi-tenant. New domain models subclass `TenantModel` (`apps/realms/models.py`);
  viewsets extend `RealmScopedViewSet` and serializers `RealmScopedSerializer`
  (`apps/realms/access.py`). Names unique per realm go in `realm_unique`, never `unique=True`.
  Function views filter by `request.realm` themselves. Endpoints that work across realms opt out
  of the default `InRealm` permission, and Hatchet tasks span every realm.
- A new model's queryset extends `TenantQuerySet` (`apps/realms/querysets.py`), which won't run
  until it's inside a realm. Each use of `across_realms()` is listed, with its reason, in
  `apps/realms/test_isolation.py`. A link that keeps a record while it's in use is `RESTRICT`,
  never `PROTECT`, which would keep its whole realm from being deleted too. Add a row of the
  model to the `theirs` fixture (`apps/realms/conftest.py`), so deleting it with its realm is
  tested.
- Every endpoint gets a realm-isolation test in `apps/realms/test_isolation.py`: another realm's
  rows stay out of lists, detail routes 404, and foreign keys can't point into it.
- List endpoints filter through `apps/core/filters.py`, the shared date range and rental unit.
- Django drops `Meta.ordering` from aggregated queries, so annotated querysets need `order_by`.
- Use non-capturing groups in `re_path`: captured groups become view arguments.
- Hatchet tasks live in `apps/<app>/tasks.py` under `TASKS = [...]`. They run outside Django's
  request cycle, so call `close_old_connections()` around ORM work.
- Encrypt stored credentials with `apps/notifications/crypto.py` and never return them from the API.
- Two-factor sign-in is django-foundation's `foundation.mfa`, under `/api/auth/mfa/`. It belongs to
  the account, so `apps/accounts/urls.py` swaps its default `InRealm` for `IsAuthenticated`.
  `MFA_ENCRYPTION_KEY` encrypts its secrets; losing or changing it breaks everyone's app codes.

### Where a rule goes

| What it is | Where |
|---|---|
| A rule about one record | A method on its model, which checks, sets the fields and saves |
| Picking out many rows, or making new ones by a rule | A method on the model's queryset, in `querysets.py` |
| A whole action: several models, or one that sends email | A function in `services.py`, named for what it does |

- A service runs in `transaction.atomic`, locks the rows it checks and changes, and sends email in
  `transaction.on_commit`. Don't write one that only wraps a model or queryset method.
- Serializers check and shape input. Views, tasks, commands and the admin hold no rules: they
  make one call.
- A rule that says no raises `UserFacingError` (`apps/core/errors.py`), saying what to do instead.
  `apps/core/handlers.py` makes it a 400 and `TenantAdmin` shows it as a message, so nothing in
  between catches it. Never return `str(exc)`: CodeQL flags exception text reaching a response,
  and `main` won't merge with an unresolved finding.
- A model signal (`pre_save`, `pre_delete`) never holds a rule: it also runs when a whole realm is
  deleted. An app tells the ones that build on it what's happening through a signal of its own,
  as `apps/bills/signals.py` does.
- Admin classes for realm rows extend `TenantAdmin` (`apps/realms/admin.py`), and save and delete
  through the same methods as the app.
- Rows another row produces (a bill's invoices, readings and charges) are view-only in the admin
  (`ViewOnlyAdmin`) or refuse edits on the model.
- Templates with one default per realm extend `RealmTemplate` (`apps/realms/models.py`).
- `apps/core/test_architecture.py` checks what it can of this. If it fails, move the code; don't
  loosen the test.
- Months, money and id query parameters go through `apps/core/dates.py`, `money.py` and
  `filters.py` (`id_param`), not a new copy.

## Frontend

- TanStack Query owns server data, Zustand owns the access token (in memory, never persisted),
  the tab's realm and the shared filters, and TanStack Router owns the URL. Change realm only
  through `enterRealm()`, which drops the old realm's cached data.
- The refresh token is an HttpOnly cookie only `/api/auth/token/refresh/` and `logout/` read
  (django-foundation's spec 0018). Never put a token in `localStorage`, and never return one in
  a JSON body: answers that sign someone in go through `foundation.security.tokens.respond()`.
- Build for phone width too, using `useIsMobile()` when the layout has to change. Pages must not
  scroll sideways.
- Table rows stay one consistent height. Give the main text column `flexCell` from
  `components/page.tsx`, and keep each line to a single ellipsized line.
- Colours must work in both light and dark mode.
- Vite+ is upgraded by hand, not by Dependabot (README, "Upgrading Vite+"): `vite-plus` pins an
  exact `vite-plus-core`, and the catalog's `vite` alias in `pnpm-workspace.yaml` must match it.

### Where frontend code goes

| What it is | Where |
|---|---|
| A URL: its title, search params and guard | `src/routes/`, which names the feature's page and nothing more |
| A screen, its parts, types and API calls | `src/features/<feature>/` |
| Something two features' screens use that knows no feature | `src/components/`, `src/lib/`, `src/hooks/`, `src/stores/` |

- A feature's `api.ts` is the only place its endpoints and query keys are written. It names a hook
  for each thing the screens do (`useUnits`, `useSaveUnit`), built from `lib/queries.ts`.
- A feature imports another's `api.ts`, `types.ts` or what its `index.ts` shares, and nothing else
  inside it. Shared code never imports a feature.
- Before writing a form, dialog, list or total, use what's there: `useCrudDialog` with
  `RecordDialog`, `FormDialog`, `ConfirmDialog`, the fields in `components/form.tsx`, `ListState`
  and `RecordState` (loading, empty and error states), `useForm`, and `lib/format.ts`.
- Add money up in whole cents with `lib/money.ts`, never as decimals. The server owns every saved
  amount; a total shown while typing must round like it, tested on the same cases.
- `src/architecture.test.ts` checks what it can of this. If it fails, move the code; don't loosen
  the test.

## Spec-driven workflow

Every feature starts as a spec in `specs/` (see `specs/README.md`), copied from
`specs/_TEMPLATE.md`. Ruan writes or approves it; then it is built. Each scenario is an
acceptance test, `AT-<spec>-<nn>`, written from the user's point of view.

A spec is done when, in the same change:
1. Every scenario has a passing test named `test_at_<spec>_<nn>_<what>`. One test per scenario;
   a scenario only a person can check (layout, Compose, CI) says so, and the implementation
   notes say how it was checked.
2. Every new endpoint has its realm-isolation tests, and `make test` and `make check` pass.
3. The spec's status is `Done` and its implementation notes are filled in, including what
   wasn't tested.
4. `specs/README.md` is updated, and this file if a rule changed.

A change to a done feature updates its spec's scenarios in the same change, or adds a new spec
if it's a feature of its own. If a spec conflicts with these rules, stop and raise it first.

## Checking work

- `make test` needs the dev Postgres from `make up`, and runs the frontend's tests too. `make check` runs lint, formatting and types.
- Test a route through the resolver and middleware, not just its regex and view separately.
- Run new Hatchet behaviour against a real local worker. For Compose changes, run the `postgres`
  and `hatchet` services on a throwaway project, covering a fresh install and an upgrade.
- Say plainly what wasn't tested. The `web` and `worker` containers only run for real after a
  publish, and live Telegram delivery has never been confirmed from here.
- Don't report deployment logs' causes as fact when they're inferred; say what the logs prove.
