# Brunchy documents

```
docs/
├── api/                API contract: every request and response (backend team owns it)
├── client-reference/   client PDFs and images (kept on your computer only, not in git)
└── vendor-batch-flutter-handoff.md  Flutter delivery notes and the backend handoff contract
```

## Vendor batch and billing handoff
`docs/vendor-batch-flutter-handoff.md` records the Flutter changes delivered for the client's V1 scope and the API, data, and validation work the backend team must complete before release. Read it before changing the vendor batch, handover, history, or closing flows.

## Client documents (not in git)
The repository is public, so these stay out of git (see `.gitignore`). Ask the team lead for copies and put them in `docs/client-reference/`:

- `Ancilient_Canteen_Blueprint_v3.1.pdf`: full blueprint (architecture, database design, SQL, APIs)
- `brunchy_build_guide.pdf`: what the UI/UX, student app, vendor app and backend must do, build order, launch tests
- `Brunchy_OTP_Workflow_Team_Guide.pdf`: 3-digit pickup-code handover at the counter
- `brunchy_student_app_flow.pdf`: student app screen flow
