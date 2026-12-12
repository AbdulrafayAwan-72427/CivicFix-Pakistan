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

# ---- Stage 3: runtime (Caddy + API + bootstrap) ----
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      libsqlite3-0 python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 1000 --create-home app
# Caddy is a static Go binary; copying it from the official image
# avoids adding Caddy's apt repository.
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/bin/caddy
WORKDIR /app
COPY --from=api /src/build/civicfix_api ./civicfix_api
COPY --from=web /src/frontend/dist /srv
COPY deploy-render/Caddyfile.render ./Caddyfile.render
COPY deploy-render/entrypoint.sh ./entrypoint.sh
COPY deploy-render/bootstrap_users.py ./bootstrap_users.py
COPY deploy-render/seed_demo.py ./seed_demo.py
# database/ and uploads/ live on Render's ephemeral disk: they
# survive while the instance runs, and reset on every deploy or
# restart after sleep. That is expected for this demo.
RUN mkdir -p database uploads && chown -R app:app /app /srv \
 && chmod +x entrypoint.sh
USER app
# Render injects $PORT (default 10000). Caddy listens on it;
# the API stays internal on 8080.
ENV CIVICFIX_DEMO_SEED=0 \
    CIVICFIX_DEMO_DATA=1 \
    CIVICFIX_ML_URL=http://127.0.0.1:8000
CMD ["./entrypoint.sh"]
