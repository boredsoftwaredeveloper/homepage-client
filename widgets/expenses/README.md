# Expenses widget (`<split-expenses>`)

The Splitwise-style expense splitter, built as an Angular Elements web component with Shadow DOM. It is its own
project (Angular 20, own `package.json`) so it does not touch the portal's Angular 19 build. Its API is
`labs-service` (`/api/v1/expenses/**`).

```bash
npm ci
npm start          # dev page on http://localhost:4200, proxies /api and /dev to labs-service on :8084
npm run build      # dist/.../browser/main.js, the single script a host page loads
```

Dev page: `http://localhost:4200/?as=alice@example.com` (needs `labs-service` running with the `dev` profile, which
provides `/dev/token`). Add `&theme=dark` to force a theme.

## Host contract

| | |
|---|---|
| Attributes | `api-base-url` (use `/api/v1/expenses`), `default-currency`, `theme` (`light`, `dark`, `auto`) |
| Properties | `tokenProvider` (async function returning a bearer token), or `token` |
| Event | `authError`, fired on a 401 |

## Styling

The widget reads the portal's design tokens at runtime (`--color-primary`, `--color-bg`, `--color-surface`,
`--color-text`, `--color-subtext`, `--color-border`, `--font-sans`, ...) and falls back to the same defaults, so it
matches the portal and follows its `dark` class on `<html>` with no styling of its own to maintain.

## Status

Not mounted in the portal yet. Still to do: a cookie sign-in mode (the portal's gateway keeps tokens server-side, so
the widget cannot be handed a bearer token) and a page that loads the built script.
