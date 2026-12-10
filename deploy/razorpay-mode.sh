#!/usr/bin/env bash
# Switch the Brunchy API between Razorpay TEST and LIVE keys. Run on the server, in /opt/brunchy/deploy:
#
#   bash razorpay-mode.sh status        which mode the API is using now
#   bash razorpay-mode.sh save-live     store the live keys once (asks for them; rzp_live_...)
#   bash razorpay-mode.sh save-test     store the test keys once (asks for them; rzp_test_...)
#   bash razorpay-mode.sh test          switch to TEST keys and restart the API
#   bash razorpay-mode.sh live          switch back to LIVE keys and restart the API
#
# The keys are kept in deploy/.env.razorpay-live and deploy/.env.razorpay-test (root-only, never committed).
# Each switch saves a copy of the previous deploy/.env first. Docs: docs/razorpay-modes.md.
set -euo pipefail
cd "$(dirname "$0")"
COMPOSE="docker compose -f docker-compose.prod.yml"

current_mode() {
  local id; id=$(grep '^RAZORPAY_KEY_ID=' .env | cut -d= -f2- || true)
  case "$id" in rzp_live_*) echo live ;; rzp_test_*) echo test ;; *) echo unknown ;; esac
}

save_keys() { # $1 = live|test
  local mode=$1 prefix="rzp_$1_" file=".env.razorpay-$1"
  if [[ "$mode" == live && "$(current_mode)" == live ]] && read -r -p "Copy the live keys already in .env? [Y/n] " a && [[ "${a:-y}" =~ ^[Yy]$ ]]; then
    grep -E '^RAZORPAY_(KEY_ID|KEY_SECRET|WEBHOOK_SECRET)=' .env > "$file"
  else
    read -r -p "$mode Key ID ($prefix...): " id
    [[ "$id" == "$prefix"* ]] || { echo "That is not a $mode Key ID. Nothing saved."; exit 1; }
    read -r -s -p "$mode Key Secret: " secret; echo
    [[ ${#secret} -ge 16 ]] || { echo "The Key Secret looks too short. Nothing saved."; exit 1; }
    read -r -s -p "$mode webhook secret (from the Razorpay Dashboard in $mode mode; Enter for none): " hook; echo
    printf 'RAZORPAY_KEY_ID=%s\nRAZORPAY_KEY_SECRET=%s\nRAZORPAY_WEBHOOK_SECRET=%s\n' "$id" "$secret" "$hook" > "$file"
    unset secret hook
  fi
  chmod 600 "$file"
  echo "Saved the $mode keys in deploy/$file."
}

switch_to() { # $1 = live|test
  local mode=$1 file=".env.razorpay-$1"
  [[ -f "$file" ]] || { echo "No saved $mode keys yet. Run: bash razorpay-mode.sh save-$mode"; exit 1; }
  if [[ "$(current_mode)" == "$mode" ]]; then echo "Already in $mode mode."; exit 0; fi
  if [[ "$mode" == test ]]; then
    echo "WARNING: in TEST mode real students cannot pay (UPI apps do not open) and test orders go into the real database."
    read -r -p "Type TEST to continue: " ok; [[ "$ok" == TEST ]] || { echo "Cancelled."; exit 1; }
  fi
  cp .env ".env.before-$mode-$(date +%Y%m%d%H%M%S)"
  chmod 600 .env.before-*
  while IFS='=' read -r k v; do
    [[ -z "$k" ]] && continue
    if grep -q "^$k=" .env; then sed -i "s|^$k=.*|$k=$v|" .env; else echo "$k=$v" >> .env; fi
  done < "$file"
  grep -q '^PAYMENT_GATEWAY=' .env && sed -i 's|^PAYMENT_GATEWAY=.*|PAYMENT_GATEWAY=razorpay|' .env || echo 'PAYMENT_GATEWAY=razorpay' >> .env
  $COMPOSE up -d api >/dev/null 2>&1
  echo "Restarting the API..."; sleep 15
  $COMPOSE logs api --tail 20 2>&1 | grep -o 'Payments: Razorpay ([a-z-]*)' | tail -1
  [[ "$mode" == live ]] && echo "Back on LIVE: students pay with real money again." || echo "Now on TEST. Switch back with: bash razorpay-mode.sh live"
}

case "${1:-status}" in
  status) echo "Razorpay mode: $(current_mode)"; ls -1 .env.razorpay-* 2>/dev/null | sed 's/^/saved: /' || true ;;
  save-live) save_keys live ;;
  save-test) save_keys test ;;
  live|test) switch_to "$1" ;;
  *) echo "Usage: bash razorpay-mode.sh status|save-live|save-test|test|live"; exit 1 ;;
esac
