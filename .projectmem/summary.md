# projectmem - brunchy

_Last updated: 2026-12-03_

## Project purpose
Campus canteen pre-ordering for Sathyabama University, by Ancilient Technologies. Students order and pay on their phone, get one bill per stall, and collect their food at the counter with a pickup code. Stalls receive paid orders and do almost no extra work.

## Recent issues
- [DONE] #legacy_efe9 Legacy issue: Merge pull request #15 from ancilient/fix/misleading-screens (fixed)
- [DONE] #legacy_ee0f Legacy issue: Merge origin/main into Backend-2 and resolve conflicts. (fixed)
- [DONE] #legacy_dcbf Legacy issue: Merge pull request #11 from ancilient/fix/vendor-login-logo (fixed)
- [DONE] #legacy_cf74 Legacy issue: Vendor app: close the "Marked ready! Undo" bar after the undo window (fixed)
- [DONE] #legacy_c03e Legacy issue: Merge pull request #10 from ancilient/fix/deploy-script-tweaks (fixed)
- [DONE] #legacy_8890 Legacy issue: Vendor app: fix missing logo on the login screen (fixed)
- [DONE] #legacy_7d42 Legacy issue: Merge pull request #13 from ancilient/fix/vendor-live-badge-hours (fixed)
- [DONE] #legacy_6e1f Legacy issue: Vendor app: real Accepting orders switch, show when the canteen is closed (fixed)
- [DONE] #legacy_6cf8 Legacy issue: Merge pull request #12 from ancilient/fix/open-badge-hours (fixed)
- [DONE] #legacy_6bf1 Legacy issue: Merge pull request #16 from ancilient/fix/inventory-daily-qty (fixed)
- ...and 2 older fixed issues not shown (`pjm search`, or `get_issue(issue_id)` via MCP)

## Decisions
- No decisions logged yet.

## Notes
- Merge pull request #8 from ancilient/feat/android-razorpay-checkout
- Production deployment: Docker image, Caddy HTTPS, VPS setup and backups
- Merge pull request #9 from ancilient/feat/production-deploy
- Deploy scripts: keep an existing Docker install, root-only backups
- Student app: OPEN badges follow canteen hours and stall state
- Real dashboard and sold-today figures; honest auto-start, wait timer and header
- Vendor inventory: keep the daily quantity for + and Reset, show real sold today separately
- Vendor app: choose canteen and stall after login, kept for the day
- Merge: Merge branch 'feature/vendor-canteen-stall-selection' of https://github.com/ancilient/brunchy into feature/vendor-cantee

## Key files
- `backend/.env.example`
- `backend/README.md`
- `backend/src/config.ts`
- `backend/vitest.config.ts`
- `docs/api/openapi.yaml`
- `frontend/student_app/lib/api/mappers.dart`
- `frontend/student_app/lib/screens/cart.dart`
- `frontend/student_app/lib/screens/modals.dart`
- `frontend/student_app/lib/state/app_state.dart`
- `frontend/student_app/pubspec.lock`
- `frontend/vendor_app/.metadata`
- `frontend/vendor_app/pubspec.lock`
- `frontend/vendor_app/web/index.html`
- `.github/workflows/backend-tests.yml`
- `README.md`
- `backend/src/services/bills.ts`
- `backend/src/services/checkout.ts`
- `backend/src/services/orders.ts`
- `backend/tests/checkout.test.ts`
- `backend/tests/vendor.test.ts`

## Open questions
- None logged yet.
