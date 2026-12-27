# 0015 — A walkthrough of the app beside the sign-in form

- **Status:** Done (2026-12-03; written up afterwards, the same day)
- **Depends on:** 0001–0014 (it shows their screens)
- **Django apps:** none
- **Touches:** frontend
- **Release:** patch (no migrations); not released yet; no new Compose contents

## Why
The code is public but sign-in isn't, so visitors couldn't see what the app does.

## Scope
- In: a slider of eight real screens on the login page, with captions and a link to the source.
- Out (later specs): a public demo realm anyone can sign in to.

## Design notes
- Eight screens: dashboard, expense tracking, municipal bills, splitting a bill, invoices,
  invoice templates, an invoice PDF, and water and electricity. Screenshots come from a realm of
  made-up data, in light and dark (`.webp`), following the theme.
- It moves on every 6 seconds, pauses on hover or focus, and stays put for reduced motion.
  Arrows, dots, arrow keys and swipes move it too. Only the current and next screens load.
- On a phone the sign-in card comes first, with a link down to the walkthrough.
- No API: it's static files in the SPA (`src/features/showcase/`).

## Scenarios

There's no frontend test runner yet, so every scenario here is **checked by hand**.

### AT-0015-01 — Visitors see what the app does
- When I open the sign-in page signed out
- Then I see the walkthrough beside the form, with a caption per screen and a link to the source

### AT-0015-02 — It follows the theme
- When the app is in dark mode
- Then the screenshots are the dark ones

### AT-0015-03 — It moves on, and stops when I'm looking
- Then it moves on every 6 seconds, pauses while I hover or focus it, and doesn't move by
  itself when I've asked for reduced motion

### AT-0015-04 — I can move it myself
- When I use its arrows, dots, the arrow keys or a swipe
- Then it changes screen

### AT-0015-05 — Sign-in comes first on a phone
- Given a phone-width screen
- Then the sign-in card is first, with a link down to the walkthrough, and nothing scrolls
  sideways

### AT-0015-06 — It loads only what it shows
- Then only the current and next screenshots are loaded

## Decisions
- Real screens from made-up data only; no real names, addresses or amounts.

## Changes

- **2026-12-05, with 0016:** the Invoices screen shows rent invoices beside the municipal ones
  (Rent, Rent + municipal and Municipal labels, and when each was emailed), and its caption says
  rent is invoiced on a chosen day, with or without the municipal charges, and emailed. Both
  screenshots were retaken at 1600 × 1000 from the branch's made-up data (Oak Street Rentals,
  Flat A and Garden Cottage) with Playwright, and checked by eye in light and dark.

## Implementation notes
- **Code:** `src/features/showcase/` (slider and screenshots), `src/features/auth/login-page.tsx`,
  `src/index.css`. Committed as 8ed56b1.
- **Tests:** none automated (no frontend test runner). How it was checked by hand wasn't
  recorded in the commit; this spec was written afterwards from the commit and the code.
