# Expenses widget (`<split-expenses>`)

The Splitwise-style expense splitter, built as an Angular Elements web component with Shadow DOM. It is its own
project (Angular 20, own `package.json`) so it does not touch the portal's Angular 19 build. Its API is the Hisab
Barabar v1 contract of `labs-service` (`/api/v1/expenses/**`, see below).

```bash
npm ci
npm start          # dev page on http://localhost:4200, proxies /api and /dev to labs-service on :8084
npm run build      # dist/.../browser/main.js, the single script a host page loads
```

Dev page: `http://localhost:4200/?as=alice@example.com` (needs `labs-service` running with the `dev` profile, which
provides `/dev/token`). Add `&theme=dark` to force a theme.

## The API contract

The widget follows `docs/api/hisab-barabar-v1.openapi.yaml` in `labs-service` (the reasons are in
`docs/adr/0001-hisab-barabar-architecture.md`): UUID string ids, money as integers in minor units (`amountMinor`),
percent in basis points, `PUT` for edits (no `PATCH`), keyset-paged lists (`limit`, `before`, `nextBefore`). People are
the owner's own records: a name (up to 60 characters) and an optional email that comes back masked. The types are in
`src/app/models.ts`; the limits (60, 100 and 254 characters, 100000000000 minor units) sit next to them and in
`money.ts` and `guest-ledger.ts`.

- **One engine.** Splitting, balances and simplified debts are the server's. The browser parses what is typed into
  integers (`money.ts`, string logic, no floating point) and shows the numbers it is given. Its only sums are the
  checks that catch a typing mistake (what is still to assign, percentages that must total 100) and what you paid
  minus your own share on an expense row.
- **Two backends, one interface.** Screens talk to `Api`, which hands each call to `HttpBackend` (signed in: the
  API, with the host's credentials) or `GuestBackend` (guest), both implementing `LedgerBackend`.
- **Guest mode** keeps the guest's people, groups and expenses in this tab's `sessionStorage` (`sw-guest-v2`), with
  the guest caps (15 people, 5 groups, 15 members a group, 150 expenses, 75 payments, a 128 KB request, dates from
  2000-01-01 to 2100-12-31 as on the server). Every number
  comes from the two anonymous calculators, `POST /guest/split` (what each person owes for one expense) and
  `POST /guest/compute` (balances, simplified debts, totals for the whole ledger), asked once per ledger version. Their
  bodies hold only opaque refs, currencies and integers: never a name, an email or a description. So guest mode needs a
  connection; the widget sends an empty ledger to `/guest/compute` when it opens to wake the service.
- The expense form previews the shares with `POST /guest/split` 400 ms after the last change, in both modes. Saving
  sends the typed values; the server (or, for a guest, the calculator) works out each person's share again.
- **Signing in with guest data.** A guest's ledger stays in the tab's `sessionStorage` across the sign-in round trip, so
  the signed-in widget finds it. Nothing is automatic: a banner says what the tab holds ("2 groups, 7 expenses": numbers
  only) and the person chooses. *Keep it* sends the whole ledger as one `POST /import`. `guest-export.ts` builds the
  `LedgerExport` v1 document: people as stored, members as listed, expenses and payments in the order they were made,
  each expense's splits as typed, `isSelf` on the guest, an `email` only where one was typed, and no `owedMinor`, because
  the server works every amount out again. Only once the server has taken it is the tab cleared and the lists read again
  from the account, and a name or default currency the guest chose goes over in one `PUT /me`. *Discard it* clears the
  tab and sends nothing. If the server does not take it (400, 401, 409, 413, 429, unreachable) the data stays and a fixed
  sentence says why; it never repeats a name, an email or a description (`guest-handoff.ts`).
- **A change of mode starts over.** When the host changes `auth-mode` (the session ended, say), the groups store, `me`
  and the open screen are forgotten and the widget starts at Home, so the other ledger's lists never stay on screen.
- **Warming.** Besides the widget's own empty ledger to `/guest/compute` when a guest opens it, the portal wakes
  `labs-service` before the app opens: once per page view, when the Applications card gets pointer, focus or touch
  (`labs-warmup.service.ts` in the portal), so a cold start (about 20 seconds) is not waited for in the popup.

The specs use the worked examples of the contract as fixtures (`src/app/contract-examples.ts`).

## Host contract

| | |
|---|---|
| Attributes | `api-base-url` (use `/api/v1/expenses`), `auth-mode` (`token`, `cookie`, `guest`), `signed-in`, `default-currency`, `theme` (`light`, `dark`, `auto`) |
| Properties | `tokenProvider` (async function returning a bearer token), or `token` |
| Events | `authError`, fired on a 401; `signInRequested`, fired by a guest's "Sign in" button |

## Styling

The widget reads the portal's design tokens at runtime (`--color-primary`, `--color-bg`, `--color-surface`,
`--color-text`, `--color-subtext`, `--color-border`, `--font-sans`, ...) and falls back to the same defaults, so it
matches the portal and follows its `dark` class on `<html>` with no styling of its own to maintain.

## Status

Mounted in the portal as a popup over the Applications page (`/apps/hisab-barabar`, `expenses-page.component.ts`): a
guest when nobody is signed in, and in cookie mode (saved through the gateway with the portal's session cookie) when
someone is. The `persistSignedIn` flag in the portal's environment files switches cookie mode off, which makes everyone a
guest again.
