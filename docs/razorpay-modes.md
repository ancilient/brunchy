# Razorpay: test mode and live mode

Brunchy has two Razorpay key pairs:

| | Test mode | Live mode |
|---|---|---|
| Key ID starts with | `rzp_test_` | `rzp_live_` |
| Money | none (simulated) | real |
| UPI apps (Google Pay, PhonePe) | do not open; use card `4111 1111 1111 1111` or Netbanking → Success | work |
| Razorpay Dashboard | toggle "Test mode" (top) | toggle "Live mode" |
| Webhook | set separately in test mode | set separately in live mode |

The **apps never contain the keys**. The server sends the Key ID to the app at checkout, so switching the mode on a
server needs **no new app build**: change the keys, restart the API.

## The three places Brunchy runs

| Where | Who uses it | Razorpay mode | How to test there |
|---|---|---|---|
| **Your PC** (development) | you, while building | **test** (always) | `docker compose up -d mysql redis`, then `npm run dev` in `backend/`. Phone: `adb reverse tcp:4000 tcp:4000` and an app built with `--dart-define=API_URL=http://localhost:4000/api/v1`. |
| **Staging server** | team testers | **test** (always) | A second copy of the backend with its own database at `https://staging-api.189-72-176-193.sslip.io`. Build test apps with `--dart-define=API_URL=https://staging-api.189-72-176-193.sslip.io/api/v1`. Run with `bash staging.sh setup|deploy|status|logs|reset` (deploy/README.md). |
| **Production** (`api.189-72-176-193.sslip.io`) | real students from Play | **live** (always) | Only a real, cheap order (refund it afterwards if you want). |

**Rule:** production stays on live keys. In test mode real students cannot pay, and test orders mix into real sales,
statements and settlements. Use your PC or a staging server for testing.

## Switching a server between test and live (emergency or short checks only)

Run on the server (`ssh root@189.72.176.193`, then `cd /opt/brunchy/deploy`):

```bash
bash razorpay-mode.sh status        # which mode now
bash razorpay-mode.sh save-live     # once: store the live keys (it can copy them from .env)
bash razorpay-mode.sh save-test     # once: store the test keys (from Razorpay Dashboard → Test mode → API Keys)
bash razorpay-mode.sh test          # switch to TEST (asks you to type TEST), restarts the API
bash razorpay-mode.sh live          # switch back to LIVE, restarts the API
```

The script keeps the keys in `deploy/.env.razorpay-live` / `.env.razorpay-test` (readable by root only, never in git),
saves a copy of `.env` before every switch, and prints `Payments: Razorpay (live)` or `(test)` after the restart.

**Before switching production to test:** do it when the canteens are closed (after 10 PM), and switch back right after.
Orders created in one mode cannot be paid in the other (the student just orders again).

### Doing it by hand (if the script is missing)
1. `nano /opt/brunchy/deploy/.env` and set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` to the
   keys of the mode you want (copy them from the Razorpay Dashboard with the matching mode toggled).
2. `docker compose -f docker-compose.prod.yml up -d api`
3. `docker compose -f docker-compose.prod.yml logs api --tail 20` must show `Payments: Razorpay (live)` (or `(test)`).

## Webhooks
Razorpay keeps webhooks per mode. In each mode: Dashboard → Account & Settings → Webhooks →
URL `https://<API_DOMAIN>/api/v1/payments/webhook`, events `payment.captured` and `payment.failed`, and the same secret
you saved with `save-live` / `save-test`.

## Never
- Never put live keys in `backend/.env` on your PC or in an app build.
- Never commit `.env`, `.env.razorpay-*` or any key to git.
- Never paste secret keys into chat or screenshots.
