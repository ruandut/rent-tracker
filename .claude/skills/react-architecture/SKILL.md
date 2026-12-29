---
name: "react-architecture"
description: "Use when writing, reviewing, refactoring or scaffolding any React or TypeScript frontend code (features, TanStack routes, API hooks, state, shadcn components, tests) or a frontend CLAUDE.md."
---

# React architecture

How to structure a React frontend that talks to a Django API. The aim is that each feature is self-contained, server data has one owner, and the server stays in charge of the business rules.

## Before you write code

1. Read the project's `CLAUDE.md` and `frontend/CLAUDE.md` if they exist. Where they differ from this skill, the project's files win.
2. Check the feature, `components/` and `lib/` for something that already does the job. Reuse it.
3. In an existing project that doesn't follow this structure, apply it to the code you are touching. Don't restructure the rest unless asked.

## Stack

| Concern | Use | Instead of |
|---|---|---|
| Tooling | Vite+ (`vp`), pnpm, TypeScript | npm, separate ESLint or Prettier |
| Routing | TanStack Router, file routes | React Router |
| Server data | TanStack Query | Stores or component state |
| Client state | Zustand | React context as a global store |
| UI | shadcn, Tailwind | Other component libraries |

## Principles

- Write each rule once. When something is needed a second time, move it somewhere shared.
- Group by feature, not by file type: one folder per area of the product.
- Dependencies point one way. Features use shared code; shared code never imports a feature.
- Keep the edges thin. Routes pass work on.
- The server decides. The browser may check or preview a rule, but is never the only place it is enforced.
- A rule that matters has a test that fails when someone skips it.
- A file past about 400 lines is usually doing two jobs. Split it.
- Names explain the code. Comment only a reason the code can't show.

## Folders

```
src/
  routes/              thin file routes: the URL, the guard, which page to show
  features/orders/     everything one feature needs
    api.ts             its endpoints, query keys and hooks
    types.ts           its types, matching the API
    orders-page.tsx    the screen
    order-dialog.tsx   components only this feature uses
    totals.ts          logic without UI
    totals.test.ts     its tests
  components/          components two or more features use
  components/ui/       shadcn
  lib/                 shared code without UI: network, money, dates
  stores/              Zustand stores
```

## Features

- New code starts in its feature. When a second feature needs it, move it to `components/` or `lib/`.
- A feature may import another feature's `api.ts` and `types.ts`, and nothing else from it.
- `components/`, `lib/` and `stores/` never import from a feature.
- A route file reads the URL and shows one page from a feature. It holds no forms, tables or dialogs.

## Talking to the API

- Only a feature's `api.ts` knows its endpoints and query keys. Components call its hooks.
- Only `lib/network/` calls `fetch`. It adds the token, refreshes it once after a 401, and turns every failure into one `ApiError` with a message fit to show.
- After a write, the hook refreshes what changed. Components don't have to remember.

```ts
// features/orders/api.ts
const keys = {
  all: ["orders"] as const,
  list: (filters: OrderFilters) => ["orders", "list", filters] as const,
}

export function useOrders(filters: OrderFilters) {
  return useQuery({
    queryKey: keys.list(filters),
    queryFn: () => request<Order[]>("orders/", { query: filters }),
  })
}

export function useCancelOrder() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => request<Order>(`orders/${id}/cancel/`, { method: "POST" }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.all }),
  })
}
```

```tsx
// routes/_app/orders/index.tsx
export const Route = createFileRoute("/_app/orders/")({
  validateSearch: orderSearch,
  component: OrdersPage,
})
```

`request` and `ApiError` are the project's own, in `lib/network/`. If they don't exist yet, build them there first.

## Who owns which state

| State | Owner |
|---|---|
| Anything the server knows | TanStack Query. Never copy it into a store. |
| Filters, tabs, whatever should survive a reload or a shared link | The URL, through TanStack Router |
| The session and preferences used across screens | Zustand |
| One component's own state, such as an open menu | `useState` |

If the app has realms (several customer organisations), switching realm goes through one function, which also clears the old realm's cached data.

## Rules, permissions and sums

- The server owns the business rules. The screen shows what the API returns.
- Show and hide actions by permission, never by a role's name. The server still checks every request.
- A form that previews a total uses one shared money helper. It works in whole cents, rounds as the server does, and is tested on the same cases.

## Components and screens

- One component does one job.
- Each picker, dialog, table and formatter exists once.
- Every screen has a loading, an empty and an error state.
- Every screen works in light and dark mode and at phone width. Use theme tokens, not fixed colours.
- Every control has a visible label or an accessible name.
- An action that can't be undone asks first, in a dialog that names what will go.

## Types and tests

- Types match the API exactly. No `any`, and no casts to silence an error.
- Logic without UI, such as sums, dates and parsing, has unit tests next to it.
- Lint rules hold the borders: `fetch` only in `lib/network/`, and no imports from inside another feature.

## Finished when

- Every piece of logic sits in the feature or shared folder that owns it, and none of it is written twice.
- New logic has tests, and all tests, lint and type checks pass.
- The `CLAUDE.md` files still match, if a rule, a feature or a tool changed.

## Setting up a new project's CLAUDE.md files

When asked to set up a new project or write its rules files:

- Root `CLAUDE.md`: the principles, the stack and the "Finished when" list, plus what the project does, its commands, and decisions the code can't show.
- `frontend/CLAUDE.md`: the frontend rules above that apply, plus the project's features, theme and wording.
- Keep each file short: only what isn't obvious from the code, one rule per line.
- Never put a rule in two files. Link to it instead.
- Setup and deployment go in `README.md`.
- These rules cover architecture only. Ask for the project's own rules on secrets, branches and releases.