#!/bin/sh
# CivicFix on Render free: one container.
#   1. (persistence mode only) restore DB + photos from object storage
#   2. C++ API on internal 8080 (creates schema + seeds areas)
#   3. bootstrap_users.py inserts Admin/demo Citizen from env vars
#      (per-account idempotent: no-ops when they already exist)
#   4. seed_demo.py inserts labelled demo complaints ONLY when the
#      complaints table is empty (never duplicates into a restored DB)
#   5. (persistence mode only) Litestream replicates the DB and
#      uploads_sync.py pushes new photos, both in the background
#   6. Caddy in the foreground on $PORT, serving the frontend and
#      proxying /api + /uploads to the API.
# If the API dies, /api/ready stops answering and Render's health
# check restarts the instance.
#
# FREE PERSISTENCE (12 Dec 2026): Render's free disk is ephemeral,
# so with storage env vars set, the SQLite DB is continuously
# replicated by Litestream to free S3-compatible object storage
# (Neon Object Storage, 5 GB free) and restored on every boot;
# uploads/ photos are synced to the same bucket. Env vars (set in
# the Render dashboard by the owner, never in git):
#   CIVICFIX_S3_ENDPOINT / CIVICFIX_S3_BUCKET /
#   CIVICFIX_S3_ACCESS_KEY / CIVICFIX_S3_SECRET_KEY /
#   CIVICFIX_S3_REGION
# With NONE of them set, behaviour is exactly the old demo mode:
# fresh DB every boot, demo data re-seeded. If restore/replication
# fails, the app still boots in demo mode and logs loudly — the
# public demo must never crash-loop because storage is down.
# CIVICFIX_REPLICA_DIR (file replica) exists for local testing only.
set -eu
# CIVICFIX_APP_DIR override exists so the exact entrypoint can be
# runtime-tested outside the container; Render uses the /app default.
APP_DIR="${CIVICFIX_APP_DIR:-/app}"
cd "$APP_DIR"
mkdir -p database uploads

PERSIST=0
LITESTREAM_CONFIG=/tmp/litestream.yml
if [ -n "${CIVICFIX_REPLICA_DIR:-}" ]; then
  PERSIST=1
  mkdir -p "$CIVICFIX_REPLICA_DIR"
  cat > "$LITESTREAM_CONFIG" <<EOF
dbs:
  - path: $APP_DIR/database/civicfix.db
    replicas:
      - type: file
        path: $CIVICFIX_REPLICA_DIR/db
        sync-interval: 1s
EOF
  echo "persistence: FILE replica at $CIVICFIX_REPLICA_DIR (local test mode)"
elif [ -n "${CIVICFIX_S3_ENDPOINT:-}" ] && [ -n "${CIVICFIX_S3_BUCKET:-}" ] \
  && [ -n "${CIVICFIX_S3_ACCESS_KEY:-}" ] \
  && [ -n "${CIVICFIX_S3_SECRET_KEY:-}" ]; then
  PERSIST=1
  # Litestream expands ${...} from the environment, so no secret is
  # ever written into this file.
  cat > "$LITESTREAM_CONFIG" <<EOF
dbs:
  - path: $APP_DIR/database/civicfix.db
    replicas:
      - type: s3
        bucket: \${CIVICFIX_S3_BUCKET}
        path: civicfix/db
        endpoint: \${CIVICFIX_S3_ENDPOINT}
        region: \${CIVICFIX_S3_REGION}
        access-key-id: \${CIVICFIX_S3_ACCESS_KEY}
        secret-access-key: \${CIVICFIX_S3_SECRET_KEY}
        sync-interval: 1s
EOF
  echo "persistence: S3 replica bucket=$CIVICFIX_S3_BUCKET endpoint=$CIVICFIX_S3_ENDPOINT"
else
  echo "persistence: OFF (no storage env vars) — demo mode, data resets on restart"
fi
export CIVICFIX_S3_REGION="${CIVICFIX_S3_REGION:-us-east-1}"

if [ "$PERSIST" = "1" ]; then
  if [ ! -f database/civicfix.db ]; then
    echo "persistence: restoring database from replica..."
    if litestream restore -config "$LITESTREAM_CONFIG" \
         -if-replica-exists database/civicfix.db; then
      echo "persistence: database restore done (fresh start if replica was empty)"
    else
      echo "WARNING: database restore FAILED — booting in demo mode with a fresh database. Check the CIVICFIX_S3_* env vars." >&2
    fi
  fi
  if ! python3 uploads_sync.py pull uploads; then
    echo "WARNING: uploads restore FAILED — continuing without restored photos." >&2
  fi
fi

./civicfix_api 8080 database/civicfix.db &
API_PID=$!

# Wait for the API to create the schema and answer /api/ready.
python3 - <<'PY'
import sys, time, urllib.request
for _ in range(60):
    try:
        with urllib.request.urlopen("http://127.0.0.1:8080/api/ready", timeout=2) as r:
            if r.status == 200:
                sys.exit(0)
    except Exception:
        time.sleep(0.5)
print("API did not become ready in 30s", file=sys.stderr)
sys.exit(1)
PY

python3 bootstrap_users.py database/civicfix.db
python3 seed_demo.py database/civicfix.db

if [ "$PERSIST" = "1" ]; then
  litestream replicate -config "$LITESTREAM_CONFIG" &
  echo "persistence: Litestream replicating (pid $!)"
  python3 uploads_sync.py loop uploads &
  echo "persistence: uploads sync loop running (pid $!)"
fi

echo "CivicFix demo up: Caddy on port ${PORT:-10000}, API internal on 8080 (pid $API_PID)"
exec caddy run --config "$APP_DIR/Caddyfile.render" --adapter caddyfile
