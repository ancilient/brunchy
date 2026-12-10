# Brunchy notifications module

Push + inbox (spec: *Brunchy Notifications: Copy and Build Spec*, Dec 6, 2026). The server code is part of the
backend (`backend/src/notifications/`) so the normal build and Docker image include it; this folder keeps the docs,
the shared Flutter package and the helper scripts.

## Layout

```
backend/src/notifications/          # Server: copy, rules, FCM, API routes, BullMQ jobs
backend/tests/notifications.test.ts # Unit tests (copy + rules)
database/migrations/013_notifications.sql
notifications/
  README.md, DEPLOY.md
  apps/flutter_push/                # Shared Flutter push package (student + vendor)
  apps/student/                     # Notes
  scripts/                          # Run the apps on Android with push
```

## Backend wiring

Entry points the rest of the backend calls:

| Consumer | Imports |
|----------|---------|
| `backend/src/realtime.ts` | `./notifications/notify.js` |
| `backend/src/app.ts` | `./notifications/routes.js` |
| `backend/src/server.ts` | `./notifications/jobs.js` |
| Bills / checkout / auth | `./notifications/notify.js` / `jobs.js` |

Run migrations from `backend/` as usual (`npm run db:migrate`): `database/migrations/013_notifications.sql`.

## Env (`backend/.env`)

- `NOTIFICATION_PHASE` — `3` (default: ops + promos), `2` = no marketing crons
- `FCM_SERVER_KEY` — required for phone push; empty = inbox only

## Manager / admin APIs (inbox targets)

- `POST /api/v1/manager/products/:id/approve` — `vendor.menu_approved`
- `POST /api/v1/manager/products/:id/reject` `{ reason }` — `vendor.menu_rejected`
- `POST /api/v1/manager/payouts` `{ stallId, amount, period }` — `vendor.payout_sent`

IST cron jobs (Redis + `JOBS_ENABLED`) drive pileup, rush, daily/morning summaries, payment issues, and phase-3 promos.

## Mobile push (FCM)

Shared package: `notifications/apps/flutter_push/` (used by student + vendor).

**Production checklist:** [DEPLOY.md](./DEPLOY.md) — Firebase project, `google-services.json`, dart-defines, server key.

## Student app

Bell + inbox UI: `frontend/student_app/lib/notifications/`

## Tests

From `backend/`:

```bash
npm test
```

Includes `tests/notifications.test.ts`.

## Pickup code rule

Order-ready copy never includes the pickup code; students see the code only inside the app.