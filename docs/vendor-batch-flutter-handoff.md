# Vendor batch and billing: Flutter delivery and backend handoff

## Requirement summary

Sources reviewed: `Brunchy_Vendor_Batch_and_Billing_System (1).pdf`, `Brunchy_Simple_Guide (2).pdf`, and `Brunchy_Backend_Change_Guide (1).pdf` supplied on 9 December 2026.

The concept document describes controlled kitchen intake, review before acceptance, verified collection, and a daily reconciliation statement. Acceptance and preparation are not fulfilment. The Simple Guide identifies the application gaps and prioritizes V1. The Backend Change Guide describes the transactions, persistence, jobs, permissions, API additions, and financial calculations that the backend team must implement.

Confirmed scope: V1; prepaid online orders; 3-digit pickup code only; whole-batch acceptance or decline. The user explicitly selected whole batches and assigned no-show policy to the backend team. Flutter does not decide refunds or expire uncollected orders. Pickup slots, acceptance timeouts, printing, workload intelligence, and forecasting remain later phases.

## Flutter changes

- New arrivals stay queued until a vendor action. No automatic promotion after arrival, ready, collection, cancellation, or a capacity change.
- Orders opens **Review batches**, which reads server-assigned batches, item totals, kitchen notes, workload level, pending kitchen count, shared batch settings, and delays. No phone-local time grouping or per-bill acceptance loop remains.
- **Accept All Orders** and **Decline All Orders** each make one request. Decline asks for a reason and explicitly warns about refunds. A delayed batch is disabled. Errors remain visible and refresh from the server.
- Batch size accepts 1–100; close interval accepts 1–30 minutes. Delay offers 5, 10, or 15 minutes. Server events and a 30-second refresh update the screen.
- GRIDLOCK requests a real 10-minute stall pause. The screen does not claim a successful pause until confirmed.
- Student cart supports a kitchen note per product line, limited to 200 characters. Notes persist with the cart and travel in checkout. Student receipts, vendor cards, pickup details, and batch review show notes.
- Handover handles both backend error codes and existing normalized app codes. Unexpected failures no longer promise nonexistent synchronization.
- With server capability enabled, failed network handovers for locally known ready, paid bills are persisted. Reconciliation sends the original timestamp. Duplicate confirmations clear the queue; rejected reconciliations remain for manager review. The **Offline handovers** screen shows pending and failed entries. Local records survive normal logout and are scoped to the original staff account and stall. The app never counts a queued handover as confirmed collection.
- Order **History** exposes server audit records. **Manual collection correction** is visible only with explicit `correctOrders` permission from the server.
- **End Day** opens the daily statement instead of the old inventory action that cancelled active orders. Closing uses the new endpoint, shows pending-order confirmation, and displays the returned closed statement after reload.
- Dashboard displays server-supplied `inProgress` separately from revenue. The backend must change the sales calculation; Flutter does not reconstruct financial totals.

## Backend work required before release

No files under `backend/` or `database/` were changed. Implement the guide's V1 migrations, batch assignment during verified payment, batch sweeper, transaction-safe decisions, audit records, refunds, socket events, notes, offline timestamp validation, history, permissions, closing snapshot, and collected-only reporting.

Deploy the backend before releasing these Flutter changes. On an old server, batch/closing/history requests show an error; there is deliberately no fallback that accepts bills one at a time. Existing new bills without a batch must be included in a server-owned, actionable “Earlier orders” batch. Its ID must work with the same atomic decision endpoints.

### API calls used by Flutter

All paths are relative to `/api/v1`. IDs may be JSON strings or numbers in batch responses. Timestamps are ISO 8601 UTC. Financial amounts are numeric rupees, not paise or formatted strings. Dates are IST business dates.

| Method and path | Request / behavior |
| --- | --- |
| GET `/vendor/batches` | Response below. |
| POST `/vendor/batches/:id/accept` | `{}`; accept the whole batch atomically. No partial IDs or automatic capacity override. |
| POST `/vendor/batches/:id/decline` | `{ "reason": "OUT_OF_STOCK" }`; also `KITCHEN_ISSUE` or `STALL_EMERGENCY`. Atomically decline and initiate refunds. |
| POST `/vendor/batches/delay` | `{ "minutes": 5 }`; 5, 10, or 15. |
| PATCH `/vendor/stall/settings` | `{ "batchSize": 20, "batchCloseMin": 3 }`. |
| GET `/vendor/reports/closing?date=YYYY-MM-DD` | Statement envelope below. |
| POST `/vendor/day/close` | `{ "date": "YYYY-MM-DD", "confirmPending": false }`. `BILLS_PENDING` opens a second confirmation, then sends true. |
| GET `/vendor/bills/:id/history` | History envelope below, including explicit correction permission. |
| POST `/vendor/bills/:id/manual-collect` | `{ "code": "427", "reason": "Device failure at counter" }`; validate `correctOrders` server-side. |
| POST `/vendor/bills/:id/handover` | Existing `{ "code": "427" }`, plus `offlineAt` only during reconciliation. |
| POST `/checkout` | Existing `items[]` gains optional trimmed `note` (max 200 characters). Keep it when reserving stock and confirming shortages. |

`GET /vendor/stall` must add `stall.capabilities.offlineHandover: true` **only after** the server validates and audits `offlineAt`. Missing/false disables durable offline acceptance. This additional capability handshake prevents an old backend from silently stripping the timestamp and recording an ordinary handover.

Return `items[].note` in all BillView responses and `bill.new` / `bill.updated`. For repeated products, preserve notes according to the agreed per-product-line rule; do not silently lose them in `mergeLines`.

Emit `batch.ready` and `batch.updated` in the authorized stall room. Flutter refetches the board, including on socket reconnect. Enforce delay and batch ownership on the server, even if a client has a stale view.

```json
{
  "batches": [{
    "id": "17", "label": "A", "status": "awaiting_acceptance", "billCount": 20,
    "createdAt": "2026-12-09T06:30:00Z", "closedAt": "2026-12-09T06:33:00Z", "delayedUntil": null,
    "items": [{ "productId": "2", "name": "Dosa", "quantity": 35 }],
    "notes": [{ "billId": "7", "orderCode": "ORD-00007", "productName": "Dosa", "note": "Less spicy" }],
    "workload": { "level": "normal", "score": 35 },
    "bills": []
  }],
  "pendingInKitchen": 12,
  "settings": { "batchSize": 20, "batchCloseMin": 3, "nextBatchAfter": null }
}
```

`bills` contains the full BillView records belonging to the batch, not just IDs. Known review statuses are `open` and `awaiting_acceptance`. Batch counts and items must reflect remaining active bills, including cancellations before a decision.

### Response details requiring backend agreement

The supplied guide does not fully define the closing and history JSON shapes. Flutter uses the following explicit envelopes. Please implement these shapes or agree changes with the app team before integration. Missing monetary values display “Not supplied”, never invented zeroes.

```json
{
  "date": "2026-12-09", "closed": null,
  "orders": { "placed": 186, "accepted": 179, "collected": 179, "cancelled": 7, "declined": 0, "refunded": 0, "expired": 0, "pending": 0 },
  "sales": { "food": 12450, "discounts": 0, "adjustments": 0, "gst": 0, "total": 12450 },
  "payments": [{ "method": "upi", "status": "success", "amount": 12700 }],
  "refunds": [{ "billNo": "A180", "orderCode": "ORD-00180", "amount": 250, "reason": "STALL_REJECTED", "status": "processed" }],
  "fees": { "platformFee": 0, "convenienceFee": 0, "commission": 0, "commissionGst": 0 },
  "settlement": { "expected": 12450, "netPayout": 12450, "pendingAmount": 12450, "status": "pending", "dueDate": null, "bankRef": null },
  "exceptions": [{ "type": "handover_offline", "billId": "7", "orderCode": "ORD-00007", "message": "Reconciled offline collection", "createdAt": "2026-12-09T07:00:00Z" }]
}
```

These figures illustrate shape only. Use the existing `settlementFigures()` formula and correctly allocate payments across stall bills; do not duplicate a multi-stall order's payment in each stall report. When closed, `closed` is a non-null snapshot descriptor and the response sections represent the stored snapshot. Reopening remains an admin operation.

```json
{
  "history": [{ "action": "handover", "role": "vendor", "actorUserId": "2", "name": "Vendor", "oldValue": { "status": "ready" }, "newValue": { "status": "collected" }, "createdAt": "2026-12-09T07:00:00Z" }],
  "permissions": { "correctOrders": false }
}
```

The guide's route sample guards manual collect with `acceptOrders`, while its recommendation specifies `correctOrders`. Use **correctOrders**, default false, and enforce it on the server. Flutter hiding a button is not authorization.

Dashboard adds `inProgress: { "orders": 12, "value": 850 }`. Change all sales/top-item/peak-hour calculations to collected only. Preserve existing `ALREADY_COLLECTED`, `ORDER_NOT_READY`, `BILL_NOT_ACTIVE`, `CODE_WRONG`, and `CODE_LOCKED` contracts.

## Integration checks for the backend team

1. Two vendor devices see identical batches and settings. The 21st order at size 20 starts a new batch. A stale half-filled batch closes after the configured interval.
2. Forced failure inside acceptance/decline rolls back the entire batch. Repeated decisions and wrong-stall access fail visibly. Delay is enforced server-side.
3. Notes survive checkout, shortages, payment, sockets, history, and receipt display.
4. Turn off the network after loading a ready order; record handover, restart, reconnect under the same staff/stall, and verify one collection with the original timestamp. Conflicts remain visible. Wrong staff/stall must never replay the record.
5. Manual correction requires `correctOrders`; reject inactive bills and record actor, time, reason, and previous status.
6. Ready/preparing bills do not count as sales. Closing equals the admin settlement calculation and remains stable after close. `BILLS_PENDING` requires confirmation. No-show behavior follows the policy selected by the backend team.
7. Confirm student and vendor apps together against the deployed API before production release. UI/contract tests alone cannot prove refunds, atomicity, audit persistence, or settlement correctness.
