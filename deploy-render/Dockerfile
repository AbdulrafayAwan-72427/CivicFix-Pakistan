# CivicFix Pakistan — Render free tier, ONE container.
# Build context is the REPO ROOT (see render.yaml dockerContext).
#
# Render free web service = single Docker container, 512 MB RAM,
# ephemeral disk, sleeps when idle, must listen on $PORT.
# So this image contains only:
#   - the built React frontend, served by Caddy
#   - the C++ REST API on internal port 8080 (Caddy proxies /api
#     and /uploads to it, same architecture as local dev)
# The ML service (scikit-learn + onnxruntime MobileNet) does not
# fit in 512 MB next to the API, so it is omitted in this demo
# deploy. Complaints still save with empty AI fields — that is the
# designed ML-down behaviour. See README-RENDER.md.
#
# The Phase 4 server.cpp (X-Request-Id, /api/ready dbReady,
# CIVICFIX_ML_URL, CIVICFIX_DEMO_SEED) is overlaid from
# deploy-render/overlay/ because it is not on GitHub main yet.
# Delete the overlay COPY once Phase 4 is pushed to main.

# ---- Stage 1: build the React frontend ----
FROM node:20-alpine AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: build the C++ API ----
FROM debian:bookworm-slim AS api
RUN apt-get update && apt-get install -y --no-install-recommends \
      g++ cmake make libsqlite3-dev ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY backend-cpp/ ./backend-cpp/
COPY deploy-render/overlay/backend-cpp/src/server.cpp ./backend-cpp/src/server.cpp
RUN cmake -S backend-cpp -B build -DCMAKE_BUILD_TYPE=Release \
 && cmake --build build -j"$(nproc)"

# ---- Stage 3: Litestream (free-persistence DB replication) ----
# Pinned version + checksum. Litestream replicates the SQLite DB
# to free S3-compatible storage (Neon) when CIVICFIX_S3_* env vars
# are set; without them it never runs. v0.5.18+ auto-detects Neon
# endpoints. Checksum verified against the GitHub release asset
# litestream-0.5.20-linux-x86_64.tar.gz on 12 Dec 2026.
FROM debian:bookworm-slim AS litestream
ARG LITESTREAM_VERSION=0.5.20
ARG LITESTREAM_SHA256=4e1688865b0b3e064de9ca3c6b4145389c4835b05c416e584f034b9c3bf424f6
RUN apt-get update && apt-get install -y --no-install-recommends \
      curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL -o /tmp/litestream.tar.gz \
      "https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-${LITESTREAM_VERSION}-linux-x86_64.tar.gz" \
 && echo "${LITESTREAM_SHA256}  /tmp/litestream.tar.gz" | sha256sum -c - \
 && tar -xzf /tmp/litestream.tar.gz -C /usr/local/bin litestream \
 && chmod +x /usr/local/bin/litestream

# ---- Stage 4: runtime (Caddy + API + bootstrap) ----
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      libsqlite3-0 python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 1000 --create-home app
# Caddy is a static Go binary; copying it from the official image
# avoids adding Caddy's apt repository.
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/bin/caddy
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
WORKDIR /app
COPY --from=api /src/build/civicfix_api ./civicfix_api
COPY --from=web /src/frontend/dist /srv
COPY deploy-render/Caddyfile.render ./Caddyfile.render
COPY deploy-render/entrypoint.sh ./entrypoint.sh
COPY deploy-render/bootstrap_users.py ./bootstrap_users.py
COPY deploy-render/seed_demo.py ./seed_demo.py
COPY deploy-render/uploads_sync.py ./uploads_sync.py
# database/ and uploads/ live on Render's ephemeral disk. With
# CIVICFIX_S3_* env vars set, entrypoint.sh restores them from
# free object storage on boot and replicates/syncs changes back,
# so data survives restarts. Without those vars this is the old
# demo behaviour: reset on every deploy/restart, demo re-seeded.
RUN mkdir -p database uploads && chown -R app:app /app /srv \
 && chmod +x entrypoint.sh
USER app
# Render injects $PORT (default 10000). Caddy listens on it;
# the API stays internal on 8080.
ENV CIVICFIX_DEMO_SEED=0 \
    CIVICFIX_DEMO_DATA=1 \
    CIVICFIX_ML_URL=http://127.0.0.1:8000
CMD ["./entrypoint.sh"]
