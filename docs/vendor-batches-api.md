# Vendor batches, notes, offline handover and day close — backend API (V1)

Implements the *Brunchy Vendor Backend Handoff* and *Backend Change Guide* (V1). All paths are under `/api/v1`, need a
vendor access token scoped to a stall, and return errors as `{ error: { code, message, details? } }`. Money is rupees
(numbers), timestamps ISO 8601 UTC, dates IST business days.

## Batches
Every paid bill joins its stall's open batch (in the payment transaction). A batch closes for review when it reaches the
stall's batch size, or after `batchCloseMin` minutes (sweeper every 20 s). Bills paid before batching existed appear as
one server-owned batch labelled `Earlier`.

| Method and path | Body | Notes |
|---|---|---|
| `GET /vendor/batches` | | `{ batches: [{ id, label, status, billCount, createdAt, closedAt, delayedUntil, items[], notes[], workload, bills[] }], pendingInKitchen, settings: { batchSize, batchCloseMin, nextBatchAfter } }`. Counts reflect bills still waiting. |
| `POST /vendor/batches/:id/accept` | `{}` (optional `prepMinutes`) | Whole batch in one transaction. Needs `acceptOrders`. |
| `POST /vendor/batches/:id/decline` | `{ reason }` (`OUT_OF_STOCK`, `ITEM_UNAVAILABLE`, `KITCHEN_ISSUE`, `STALL_EMERGENCY`, `STALL_REJECTED`) | Rejects and refunds every bill (bill + fee shares); stock returned except `OUT_OF_STOCK`. |
| `POST /vendor/batches/delay` | `{ minutes: 5 \| 10 \| 15 }` | Decisions refused until then (`BATCH_DELAYED`). |
| `PATCH /vendor/stall/settings` | `{ batchSize: 1-100, batchCloseMin: 1-30 }` | Shared by every phone at the stall. |

Errors: `BATCH_NOT_FOUND` (404, also another stall's batch), `BATCH_ALREADY_DECIDED` (409), `BATCH_DELAYED` (409).
Socket events in the stall room: `batch.ready`, `batch.updated` (payload `{ id }`; refetch the board).

## Notes
`POST /checkout` items accept `note` (trimmed, max 200). Repeated lines of one product are merged and their notes joined
with `; `. Every bill view returns `items[].note`; batches return `notes[]`.

## Handover, history, corrections
- `POST /vendor/bills/:id/handover` accepts `offlineAt` (ISO; not in the future beyond 5 min, not older than 24 h,
  else `OFFLINE_TIME_INVALID`). Stores `collectedOfflineAt` and audits `handover_offline`. Existing codes unchanged:
  `ALREADY_COLLECTED`, `ORDER_NOT_READY`, `BILL_NOT_ACTIVE`, `CODE_WRONG`, `CODE_LOCKED`.
- `GET /vendor/stall` adds `batchSize`, `batchCloseMin`, `nextBatchAfter` and `capabilities.offlineHandover: true`.
- `GET /vendor/bills/:id/history` → `{ history: [{ action, role, actorUserId, name, oldValue, newValue, createdAt }], permissions: { correctOrders } }`.
- `POST /vendor/bills/:id/manual-collect` `{ code, reason }` — needs the vendor permission `correctOrders` (default off;
  admin: `PATCH /admin/users/:id { permissions: { …, correctOrders: true } }`). Only accepted/preparing/ready bills.

## Sales, closing, day close
- Dashboard sales, top items and peak hours count **collected** bills only; `inProgress: { orders, value }` shows
  accepted, preparing and ready bills.
- `GET /vendor/reports/closing?date=` (needs `viewEarnings`) → `{ date, closed, orders, sales, payments, refunds, fees,
  settlement, exceptions }`. Commission and expected payout use the admin `settlementFigures()`.
- `POST /vendor/day/close` `{ date, confirmPending }` → `BILLS_PENDING` (409, `details.pending`) when bills are still
  new/accepted/preparing and `confirmPending` is false; `DAY_ALREADY_CLOSED` (409). The statement is stored as a
  snapshot. **No-show rule:** ready bills nobody collected become `expired` with `cancel_reason = NOT_COLLECTED`, no
  automatic refund (shown under exceptions; an admin can refund).
- Admin: `POST /admin/stalls/:id/reopen-day { date, reason }`; `PATCH /admin/stalls/:id` accepts `batchSize`, `batchCloseMin`.

## Deploy
Migration `012_vendor_batching.sql` runs when the API container starts. Deploy the backend before releasing the vendor
app build from `staging`; the current Play vendor app keeps working (it still accepts bills one at a time).
