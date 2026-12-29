#!/usr/bin/env bash
# Validates all Supabase migrations against a throwaway vanilla Postgres
# container (with a minimal Supabase shim), then runs behavioural smoke tests.
# Requires Docker. Usage: bash scripts/verify-db.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="famly-verify-db"
IMAGE="${PG_IMAGE:-postgres:17}"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

docker run -d --name "$NAME" -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
  if docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 2

run_file() {
  echo "==> $(basename "$1")"
  docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres < "$1"
}

run_file "$ROOT/supabase/tests/shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do run_file "$f"; done
run_file "$ROOT/supabase/tests/smoke.sql"
run_file "$ROOT/supabase/tests/console_smoke.sql"
run_file "$ROOT/supabase/tests/billing_smoke.sql"
run_file "$ROOT/supabase/tests/analytics_smoke.sql"
run_file "$ROOT/supabase/tests/feedback_smoke.sql"
run_file "$ROOT/supabase/tests/multi_family_smoke.sql"
echo "Database verification complete."
