# projectmem - brunchy

_Last updated: 2026-12-09_

## Project purpose
Campus canteen pre-ordering for Sathyabama University, by Ancilient Technologies. Students order and pay on their phone, get one bill per stall, and collect their food at the counter with a pickup code. Stalls receive paid orders and do almost no extra work.

## Recent issues
- [OPEN] #0004 orders_fix_regression_test.dart contains five unconditional expect(false,isTrue) placeholders, including obsolete auto-start expectations. [frontend/vendor_app/test/regression/orders_fix_regression_test.dart] (open)
- [OPEN] #0003 Vendor queue auto-accepts orders and bulk acceptance hides partial failures; client requires explicit atomic batch review. [frontend/vendor_app/lib/features/orders/orders_cubit.dart] (open)
- [OPEN] #0002 Handover network error shows 'Offline. Handover will sync when connected.' but no offline queue exists; handover is lost [frontend/vendor_app/lib/features/handover/handover_service.dart:31] (open)
- [OPEN] #0001 Vendor handover checks error code ORDER_ALREADY_COLLECTED but backend sends ALREADY_COLLECTED; double-collect shows generic error [frontend/vendor_app/lib/features/handover/handover_service.dart:26] (open)
- [DONE] #legacy_fd42 Legacy issue: Merge pull request #24 from ancilient/fix/payment-deadlock-retry (fixed)
- [DONE] #legacy_fd36 Legacy issue: Require the upload key only for the App Bundle; release APKs without it use the debug key (CI, team test builds) (fixed)
- [DONE] #legacy_89c8 Legacy issue: Merge pull request #23 from ancilient/feature/ui-fix-integration (fixed)
- [DONE] #legacy_84bc Legacy issue: Merge UI-FIX (student app redesign) into current main (fixed)
- [DONE] #legacy_3c90 Legacy issue: Merge pull request #25 from ancilient/fix/google-signin-rate-limit (fixed)

## Decisions
- Pickup verification uses the 3-digit pickup code only; no QR code for students (client decision, Brunchy vendor batch/billing plan). [backend/src/services/bills.ts]
- Implement the client batch/billing V1 in Flutter only; backend/database changes belong to the backend team. Prepare an integration handoff. V1.5–V3 remain later scope. [frontend/]
- User confirmed whole-batch acceptance/decline only. Backend team decides uncollected-order policy; Flutter must not impose automatic no-show expiry/refunds. [frontend/vendor_app/]

## Notes
- Student app: refresh pubspec.lock after the merge (drops the unused listen package)
- Payments: retry deadlocked transactions and lock bills in stall order
- Google sign-in limits: 600 per internet address, 10 per Google account
- Play Store readiness: release signing, account deletion, no photo permissions, ads hidden
- Merge pull request #26 from ancilient/feature/play-store-readiness
- Admin panel API: sign-in, canteens, stalls, vendors, menu, settings, orders, payments, settlements, reports
- Merge pull request #28 from ancilient/feature/admin-api
- Host the admin dashboard on the server (Caddy site at ADMIN_DOMAIN)
- Merge pull request #29 from ancilient/feature/host-admin-dashboard
- "Rename Fire a Batch button to Accept All Orders"

## Key files
- `backend/src/db/catalog.ts`
- `backend/tests/catalog.test.ts`
- `docs/admin-guide.md`
- `frontend/student_app/lib/screens/login_choose.dart`
- `frontend/student_app/lib/screens/modals.dart`
- `frontend/student_app/lib/state/app_state.dart`
- `frontend/student_app/lib/state/models.dart`
- `frontend/student_app/test/clock12_test.dart`
- `frontend/vendor_app/lib/core/utils/date_formatter.dart`
- `frontend/vendor_app/lib/features/dashboard/widgets/peak_hours_bar.dart`
- `frontend/vendor_app/lib/features/orders/orders_screen.dart`
- `frontend/student_app/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`
- `frontend/student_app/assets/stalls/burger.png`
- `frontend/student_app/assets/stalls/chai.png`
- `frontend/student_app/assets/stalls/juice.png`
- `frontend/student_app/assets/stalls/parotta.png`
- `frontend/student_app/lib/api/mappers.dart`
- `frontend/student_app/lib/main.dart`
- `frontend/student_app/lib/screens/cart.dart`
- `frontend/student_app/lib/screens/home.dart`

## Open questions
- None logged yet.
