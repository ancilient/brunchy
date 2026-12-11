#!/usr/bin/env bash
# Staging server: a separate test copy of the Brunchy backend (own database, Razorpay TEST keys). Run in /opt/brunchy/deploy.
#
#   bash staging.sh setup     first time: makes .env.staging (asks for the Razorpay TEST keys), starts staging, loads demo data
#   bash staging.sh deploy    after "git -C /opt/brunchy pull": rebuild and restart the staging API (migrations run on start)
#   bash staging.sh status    containers and the payments mode
#   bash staging.sh logs      follow the staging API logs
#   bash staging.sh reset     DELETE the staging database and start again with demo data (asks first)
#
# Production is never touched, except that production's Caddy learns the staging address (STAGING_DOMAIN in .env).
set -euo pipefail
cd "$(dirname "$0")"
S="docker compose -f docker-compose.staging.yml --env-file .env.staging"
P="docker compose -f docker-compose.prod.yml"

kv() { grep "^$1=" "$2" 2>/dev/null | cut -d= -f2- || true; }
set_kv() { if grep -q "^$1=" "$3"; then sed -i "s|^$1=.*|$1=$2|" "$3"; else echo "$1=$2" >> "$3"; fi; }

wait_healthy() {
  echo "Waiting for the staging API..."
  for _ in $(seq 1 40); do
    [[ "$($S ps api-staging --format '{{.Status}}' 2>/dev/null)" == *healthy* && "$($S ps api-staging --format '{{.Status}}')" != *unhealthy* ]] && return 0
    sleep 3
  done
  echo "The staging API did not become healthy. See: bash staging.sh logs"; exit 1
}

load_demo_data() {
  $S exec -T api-staging node dist/db/migrate.js seed
  # Testers can order at any hour on staging: canteens open all day (production hours are not affected).
  $S exec -T staging-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" brunchy -e "UPDATE canteens SET opening_time = \"00:00:00\", closing_time = \"23:59:00\", last_order_minutes = 0"' 2>/dev/null
  echo "Demo canteens, stalls and menu loaded (menu for the next 30 days)."
}

case "${1:-status}" in
  setup)
    api_domain=$(kv API_DOMAIN .env)
    [[ -n "$api_domain" ]] || { echo "API_DOMAIN is missing in deploy/.env"; exit 1; }
    domain="staging-${api_domain}"
    if [[ ! -f .env.staging ]]; then
      read -r -p "Razorpay TEST Key ID (rzp_test_...): " id
      [[ "$id" == rzp_test_* ]] || { echo "Staging takes TEST keys only (rzp_test_...). Nothing changed."; exit 1; }
      read -r -s -p "Razorpay TEST Key Secret: " secret; echo
      [[ ${#secret} -ge 16 ]] || { echo "The Key Secret looks too short. Nothing changed."; exit 1; }
      read -r -s -p "Razorpay TEST webhook secret (Enter for none): " hook; echo
      umask 077
      cat > .env.staging <<EOF
# Staging settings (made by staging.sh; never commit). Production settings stay in .env.
STAGING_DOMAIN=${domain}
MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)
DB_PASSWORD=$(openssl rand -hex 24)
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
JWT_ACCESS_MINUTES=15
JWT_REFRESH_DAYS=30
PAYMENT_GATEWAY=razorpay
RAZORPAY_KEY_ID=${id}
RAZORPAY_KEY_SECRET=${secret}
RAZORPAY_WEBHOOK_SECRET=${hook}
GOOGLE_CLIENT_IDS=$(kv GOOGLE_CLIENT_IDS .env)
DEV_LOGIN=false
IGNORE_CANTEEN_HOURS=false
JOBS_ENABLED=true
RATE_LIMIT_ENABLED=true
LOG_LEVEL=info
EOF
      unset secret hook
      echo "Made deploy/.env.staging."
    fi
    mkdir -p staging-uploads && chown 1000:1000 staging-uploads
    set_kv STAGING_DOMAIN "$domain" .env
    $S up -d --build
    wait_healthy
    [[ "$($S exec -T staging-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -N brunchy -e "SELECT COUNT(*) FROM canteens"' 2>/dev/null)" == 0 ]] && load_demo_data
    $P up -d caddy >/dev/null 2>&1   # production's Caddy picks up the staging address (gets its HTTPS certificate)
    echo "Staging is at https://${domain}/api/v1  (apps: --dart-define=API_URL=https://${domain}/api/v1)"
    ;;
  deploy)
    $S up -d --build api-staging
    wait_healthy
    $S logs api-staging --tail 20 2>&1 | grep -E 'applied|Payments' || true
    ;;
  status)
    $S ps --format '{{.Service}}  {{.Status}}'
    $S logs api-staging --tail 50 2>&1 | grep -o 'Payments: Razorpay ([a-z-]*)' | tail -1 || true
    echo "Address: https://$(kv STAGING_DOMAIN .env.staging)/api/v1"
    ;;
  logs) $S logs -f --tail 100 api-staging ;;
  reset)
    read -r -p "This deletes every staging order, user and change. Type RESET to continue: " ok
    [[ "$ok" == RESET ]] || { echo "Cancelled."; exit 1; }
    $S down -v
    $S up -d
    wait_healthy
    load_demo_data
    ;;
  *) echo "Usage: bash staging.sh setup|deploy|status|logs|reset"; exit 1 ;;
esac
