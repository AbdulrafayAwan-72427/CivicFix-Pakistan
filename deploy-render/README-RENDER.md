# CivicFix Pakistan — Render free demo deploy

One Docker container on Render's free web-service tier: Caddy
serves the built React frontend and proxies `/api` + `/uploads`
to the C++ API (internal port 8080), exactly like local dev.
This is a **portfolio/demo deployment**, not production.

## Honest limits of the free tier

- **Sleeps when idle.** After ~15 minutes without traffic the
  instance stops; the next visitor waits roughly a minute while
  it wakes and rebuilds its database. Normal for free Render.
- **Ephemeral disk, with free persistence available.** By default
  the SQLite database and uploaded photos reset on every deploy
  and wake-from-sleep, and labelled demo data re-seeds so the
  demo never looks empty. With the `CIVICFIX_S3_*` env vars set
  (see "Free persistence" below), Litestream continuously
  replicates the database to free S3-compatible object storage
  and `uploads_sync.py` syncs photos to the same bucket; both are
  restored on boot, so complaints, users and photos survive
  restarts and redeploys. Replication lag is a few seconds: a
  complaint submitted in the exact moment the instance stops
  could still be lost. If storage is unreachable at boot, the app
  still starts in demo mode and logs a loud warning — it never
  crash-loops. `bootstrap_users.py` and `seed_demo.py` are
  idempotent, so a restored database is never re-seeded or
  duplicated.
- **No ML service.** scikit-learn + onnxruntime (MobileNet) do
  not fit in the free tier's 512 MB next to the API. Complaints
  still save normally with empty AI fields — the designed
  ML-down behaviour — but there is no AI category suggestion or
  image hint in this demo. The full stack (with ML) is the
  Oracle/VM bundle in `deploy/`.
- **512 MB RAM.** Fine for the C++ API + Caddy; do not add the
  ML service or a second app to this container.
- **No shell** on the free tier, which is why users are
  bootstrapped from env vars instead of `create_admin.py`.
- Known demo passwords never work here:
  `CIVICFIX_DEMO_SEED=0` is baked into the image and
  `render.yaml`.

## Files that must be added to the GitHub repo

Repo root:

- `render.yaml` (copy of `deploy-render/render.yaml`)

New folder `deploy-render/`:

- `deploy-render/Dockerfile`
- `deploy-render/Caddyfile.render`
- `deploy-render/entrypoint.sh`
- `deploy-render/bootstrap_users.py`
- `deploy-render/seed_demo.py` (labelled demo data, demo only)
- `deploy-render/uploads_sync.py` (photo sync to object storage)
- `deploy-render/overlay/backend-cpp/src/server.cpp`
  (Phase 4 server; delete the overlay once Phase 4 is on main)
- `deploy-render/README-RENDER.md` (this file, optional)

Nothing else changes. `database/civicfix.db` in the repo is not
used by this deploy — the container starts from a fresh DB.

## Deploy steps (Render dashboard)

1. Go to render.com → **Get Started** → sign up **with GitHub**
   (no card needed for the free tier).
2. **New +** → **Blueprint** → connect the
   `AbdulrafayAwan-72427/CivicFix-Pakistan` repository. Render
   reads `render.yaml` from the repo root and proposes the
   `civicfix-pakistan` free web service.
   (Alternative: **New + → Web Service**, pick the repo, set
   Runtime = Docker, Dockerfile path
   `./deploy-render/Dockerfile`, plan = Free, health check path
   `/api/ready`, and add the env vars below by hand.)
3. When prompted for the `sync: false` env vars, set:
   - `CIVICFIX_ADMIN_EMAIL` — your admin login email
   - `CIVICFIX_ADMIN_PASSWORD` — a strong password only you know
     (this is the public site's Admin — never reuse a demo password)
   - `CIVICFIX_DEMO_CITIZEN_EMAIL` /
     `CIVICFIX_DEMO_CITIZEN_PASSWORD` — optional demo login you
     can share on the portfolio so visitors can try the citizen
     side without registering. Leave blank to disable.
   - `CIVICFIX_DEMO_STAFF_PASSWORD` — optional; lets the seeded
     demo staff accounts log in for Staff-side demos.
4. **Apply / Create** and wait for the first build (a few
   minutes: frontend build + C++ compile).
5. Open the `https://civicfix-pakistan.onrender.com` URL Render
   gives you. First load may take ~1 minute (wake-up).
6. Verify: log in as Admin, check the Operations Center loads;
   log in as the demo Citizen (if set), submit a test complaint,
   confirm it gets a tracking code and appears in My complaints.
   The AI fields will be empty — expected without ML (above).

## Updating

Push to `main` → Render rebuilds automatically (if auto-deploy
is on). Without the persistence env vars, every deploy resets the
demo database; with them, data is restored from object storage.

## When this outgrows the demo

Real pilot = persistent disk + ML + HTTPS on your own domain:
use the `deploy/` bundle (docker-compose, three services) on a
VM, where `create_admin.py` and backups work properly.

## Free persistence (Neon Object Storage, Rs 0, no card)

One-time setup by the owner — keys are set in the Render
dashboard only, never committed and never pasted into chat:

1. neon.tech → sign up **with GitHub** (free plan, no card).
2. Create a project (any name, e.g. `civicfix`; region Singapore
   `ap-southeast-1` is closest to Pakistan — object storage is
   available there).
3. In the project, open the **Storage / Object storage** tab and
   create a bucket, e.g. `civicfix-persistence` (private).
4. Open **Connect → Storage** (or branch → Credentials) and
   create an S3 credential with `storage:read` + `storage:write`
   scopes. Copy the endpoint
   (`https://br-....storage....aws.neon.tech`), the access key ID
   (`token_id`) and the secret (`s3_secret_access_key`, shown
   once).
5. Render dashboard → civicfix-pakistan → Environment → set:
   `CIVICFIX_S3_ENDPOINT`, `CIVICFIX_S3_BUCKET`,
   `CIVICFIX_S3_ACCESS_KEY`, `CIVICFIX_S3_SECRET_KEY`,
   `CIVICFIX_S3_REGION` (the region from step 2).
6. Save (Render redeploys). First boot starts from the current
   demo data and begins replicating; from then on, restarts and
   redeploys restore complaints, users and photos.
7. Verify: submit a complaint with a photo, wait ~10 seconds,
   Manual Deploy → Deploy latest commit, then check the complaint
   and photo are still there and you can still log in.

Limits: Neon free = 5 GB storage per project and 5 GB/month
network transfer shared with the project — plenty for this demo,
watch it if photos grow. Sleep/cold-start and no-ML limits above
still apply. `CIVICFIX_REPLICA_DIR` in `entrypoint.sh` is a
file-replica mode for local testing only; never set it on Render.
