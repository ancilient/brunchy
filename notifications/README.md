# Brunchy notifications module

Self-contained folder for push + inbox (spec: *Brunchy Notifications: Copy and Build Spec*, Dec 6, 2026).

## Layout

```
notifications/
  README.md
  migration/           # SQL (also applied by backend db:migrate)
  backend/             # Server: copy, rules, FCM, API routes, BullMQ jobs
  tests/               # Unit tests (copy + rules)
  apps/
    student/           # Notes + future vendor/student shared Flutter package
```

## Backend wiring

The main API still boots from `backend/`, but notification code lives here:

| Consumer | Imports |
|----------|---------|
| `backend/src/realtime.ts` | `notifications/backend/notify.js` |
| `backend/src/app.ts` | `notifications/backend/routes.js` |
| `backend/src/server.ts` | `notifications/backend/jobs.js` |
| Bills / checkout / auth | `notifications/backend/notify.js` / `jobs.js` |

Run migrations from `backend/` as usual (`npm run db:migrate`) — `012_notifications.sql` is loaded from `notifications/migration/`.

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

## Typecheck

`notifications/backend` resolves npm packages via a symlink (created automatically on `npm install` in `backend/`):

`notifications/backend/node_modules` → `backend/node_modules`

## Tests

From `backend/`:

```bash
npm test
```

Includes `notifications/tests/unit.test.ts`. Vitest and `tsc` include `../notifications/backend` via `backend/tsconfig.json`.

## Pickup code rule

Order-ready copy never includes the pickup code; students see the code only inside the app.