# Notifications — production deploy

## Backend (`backend/.env`)

```env
NOTIFICATION_PHASE=3          # 1=launch, 2=+ops, 3=+promos (cron promos need 3)
# FCM HTTP v1 (recommended — Legacy API is disabled on new Firebase projects):
FCM_SERVICE_ACCOUNT_PATH=./firebase-service-account.json
# Optional legacy only (old projects): FCM_SERVER_KEY=
JOBS_ENABLED=true
REDIS_URL=redis://...
```

Run `npm run db:migrate` so `notifications/migration/012_notifications.sql` is applied.

## Firebase project (one project, two apps)

1. Create a project at [Firebase Console](https://console.firebase.google.com).
2. Add **Android** apps:
   - Student: package `com.brunchy.brunchy` (check `student_app/android/app/build.gradle.kts`)
   - Vendor: package `com.brunchy.brunchy_vendor`
3. Download `google-services.json` into each app’s `android/app/`.
4. Add **iOS** apps if shipping iOS; upload APNs key to Firebase.
5. **Push from the server (v1):** Project settings → **Service accounts** → **Generate new private key** → save as `backend/firebase-service-account.json` (add to `.gitignore`; never commit). Set `FCM_SERVICE_ACCOUNT_PATH` in `backend/.env`.
6. Razorpay webhooks: enable `payment.captured`, `payment.failed`, and **`refund.processed`** (refund push uses `onRefundCompleted`).

### Flutter build defines (both apps)

After registering apps, set dart-defines (or use `flutterfire configure` and replace `BrunchyFirebaseOptions`):

```bash
flutter build apk --release \
  --dart-define=FIREBASE_API_KEY=... \
  --dart-define=FIREBASE_APP_ID=1:...:android:... \
  --dart-define=FIREBASE_PROJECT_ID=your-project \
  --dart-define=FIREBASE_MESSAGING_SENDER_ID=... \
  --dart-define=API_URL=https://api.yourdomain.com/api/v1
```

### Android

- Apply `com.google.gms.google-services` plugin in app `build.gradle` (see Firebase Flutter docs).
- Vendor: copy `assets/audio/new_order.mp3` to `android/app/src/main/res/raw/new_order.mp3` for the `vendor_orders` channel sound.
- Student: notification permission is requested **after first successful payment** (spec).

### Web (dev only)

Chrome uses **inbox only** unless `FIREBASE_VAPID_KEY` is set. Production push targets **Android/iOS**.

## Verify

```bash
node notifications/scripts/walkthrough.mjs
```

On device: order → vendor **Ready** → student sees inbox + system notification (with FCM configured).