# Brunchy Admin (web)

Admin dashboard for the Brunchy canteens, built from `Brunchy-Admin-Dashboard-PRD.pdf` (Draft v1).
The UI is complete and talks only to the real backend at `VITE_API_URL`. There is no fake API or
database in this folder: the backend team implements the contract in
`../Brunchy-Admin-Backend-Handover.pdf` (where to plug the API in, all endpoints, server rules, glossary).

## Run against a real backend

```sh
cp .env.example .env      # set VITE_API_URL and VITE_GOOGLE_CLIENT_ID
npm run dev               # http://localhost:5173
```

| Variable | Meaning |
|---|---|
| `VITE_API_URL` | Backend base URL including `/api/v1` (default `http://localhost:4000/api/v1`) |
| `VITE_GOOGLE_CLIENT_ID` | Public Google Web client ID. Empty hides the Google button. |

If the backend returns `devLogin: true` from `GET /auth/options`, the sign-in page shows dev sign-in buttons.

## Where the API is wired

- `src/lib/api.ts`: the only `fetch` call (auth header, refresh cookie, 401 retry, error parsing).
- `src/lib/types.ts`: every request and response shape.
- `src/lib/useLive.ts`: Socket.IO (`bill.new`, `bill.updated`).
- `src/pages/*.tsx`: one file per screen.

## Feature report coverage

`Brunchy Admin Panel Feature Requirements Report.pdf` (sections 1–14) is implemented: per-section permissions with
read-only money and contact masking (server-enforced), Google + OTP sign-in with idle logout, dashboard with 7-outlet
snapshot and alerts, order actions (refund, status, notes), payment breakdowns, settlements (T+2, prepare → approve →
paid, PDF statements, ledger), canteen/stall/menu content with image compression, vendor permissions, ad slots with
crop tool and scheduling, fees/offers/coupons/global switches/festival theme, notifications, support inbox and reviews,
growth analytics, Zoho Books export, webhook retry, health, backups, blocking and test mode. Items the report marks
"Later" (delivery, Brunchy Pass, promotions, cash booking fee, revenue-vs-target, referral tracking) are not built.
Every endpoint and the server-side rules each feature depends on are in the backend handover PDF.

## Checks

```sh
npm test                  # unit tests: IST/₹ formatting, CSV rules
npm run build             # type check + production build
npm run e2e               # needs a freshly seeded staging backend (handover section 13); Playwright: every page, permissions, orders, refunds, settlements, ads, settings, idle logout
```
