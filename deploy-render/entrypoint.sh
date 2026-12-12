#!/bin/sh
# CivicFix on Render free: one container, two processes.
#   1. C++ API on internal 8080 (creates schema + seeds areas)
#   2. bootstrap_users.py inserts Admin/demo Citizen from env vars
#      (only when the users table is empty — every fresh deploy)
#   3. Caddy in the foreground on $PORT, serving the frontend and
#      proxying /api + /uploads to the API.
# If the API dies, /api/ready stops answering and Render's health
# check restarts the instance.
set -eu
cd /app
mkdir -p database uploads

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

echo "CivicFix demo up: Caddy on port ${PORT:-10000}, API internal on 8080 (pid $API_PID)"
exec caddy run --config /app/Caddyfile.render --adapter caddyfile
