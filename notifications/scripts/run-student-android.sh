#!/usr/bin/env bash
# Run student app on a connected Android device/emulator with Firebase + API URL.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
GS="$ROOT/frontend/student_app/android/app/google-services.json"
APP="$ROOT/frontend/student_app"
API_KEY=$(node -e "const j=require('$GS'); console.log(j.client[0].api_key[0].current_key)")
APP_ID=$(node -e "const j=require('$GS'); console.log(j.client[0].client_info.mobilesdk_app_id)")
PROJECT=$(node -e "const j=require('$GS'); console.log(j.project_info.project_id)")
SENDER=$(node -e "const j=require('$GS'); console.log(j.project_info.project_number)")
if [[ -n "${BRUNCHY_API_HOST:-}" ]]; then
  IP="$BRUNCHY_API_HOST"
elif flutter devices 2>/dev/null | grep -q 'emulator-'; then
  IP=10.0.2.2
else
  IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo 127.0.0.1)"
fi
API_URL="http://${IP}:4000/api/v1"

echo "API_URL=$API_URL"
cd "$APP"
flutter pub get
flutter devices
DEVICE_ARGS=()
if [[ -n "${FLUTTER_DEVICE_ID:-}" ]]; then DEVICE_ARGS=(-d "$FLUTTER_DEVICE_ID"); fi
exec flutter run "${DEVICE_ARGS[@]}" \
  --dart-define=FIREBASE_API_KEY="$API_KEY" \
  --dart-define=FIREBASE_APP_ID="$APP_ID" \
  --dart-define=FIREBASE_PROJECT_ID="$PROJECT" \
  --dart-define=FIREBASE_MESSAGING_SENDER_ID="$SENDER" \
  --dart-define=API_URL="$API_URL"