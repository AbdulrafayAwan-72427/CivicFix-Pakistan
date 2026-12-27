<div align="center">

# 🏙️ CivicFix Pakistan

### Municipal complaint management for Pakistani cities — report, track, resolve

![C++17](https://img.shields.io/badge/C%2B%2B-17-18324D?style=for-the-badge)
![React](https://img.shields.io/badge/React-18-149ECA&logo=react&logoColor=white?style=for-the-badge)
![SQLite](https://img.shields.io/badge/SQLite-0B756F&logo=sqlite&logoColor=white?style=for-the-badge)
![FastAPI](https://img.shields.io/badge/FastAPI-ML_routing-009688&logo=fastapi&logoColor=white?style=for-the-badge)
[![License MIT](https://img.shields.io/badge/License-MIT-AC592E?style=for-the-badge)](LICENSE)

</div>

---

A complete municipal complaint management system for Pakistani cities.
Citizens report civic problems — garbage, broken roads, water shortages,
blocked drains, streetlights — with a photo and a map pin, and track
the report from submission to resolution. City staff work through the
reports in order, and admins manage the whole operation from one
dashboard.

## Live demo

**https://civicfix-pakistan.onrender.com**

The demo covers Lahore (Gulberg, Model Town, Johar Town, DHA
Phase 5, Faisal Town), premium Islamabad areas (Bahria Town, DHA
Islamabad, F-7, F-8, E-7) and Askari in Rawalpindi, with clearly
labelled demo complaints across all of them. More areas can be
added as the pilot grows. Anyone can track a complaint by its code
on the login page, no account needed.

The demo runs on a free tier, so please read the limits before
judging it: the service sleeps when idle, so the first load can
take about a minute (the page says the server is waking up and
retries automatically); with free object-storage replication
configured, complaints and photos survive restarts (a few seconds
of replication lag is possible — a complaint submitted in the
exact moment the service stops could still be lost), otherwise
data resets on restart and the labelled demo data is re-seeded;
and the smart-routing (ML) service is not part of the free
deployment, so complaints there save without a suggested
category. It is a portfolio demo, not a production deployment.

## How it works

1. **A citizen reports a problem** — title, description, category,
   area, a photo of the problem, and a pin dropped on the map.
2. **The system helps route it** — it suggests a category from the
   description and the photo, so the report lands with the right team.
   A human always makes the final call.
3. **An admin assigns it** to a staff member and updates its status
   as work progresses. Staff post progress updates on the case, and
   the citizen can add follow-ups — both sides see the same thread.
   If the same problem is reported twice, an admin marks the second
   report as a duplicate of the first instead of working it twice.
4. **The citizen tracks it** with a tracking code (like `CFX-7K3M9P`),
   watching it move: Submitted → Under Review → Assigned →
   In Progress → Resolved. Every change is recorded in a recorded
   audit trail, and a wrong status change can be undone. When
   something changes on their report — a new status, an assignment,
   a staff update — the citizen finds it in their notifications.

## Features

**For citizens**
- Submit a report with a photo and a map location
- Track any report by its code, with a step-by-step progress view
- See all your own reports, plus the full history of each one
- Add follow-up notes on your own reports, and get notified when
  the status changes, your report is assigned, or staff post an update

**For staff**
- A work queue in first-come-first-served order
- All active complaints with their photo, location, and history
- Post progress updates on the cases you work on, and get notified
  when a citizen follows up or a case is escalated to you

**For admins**
- Operations dashboard: totals, resolution rate, charts by status,
  category, and area
- Search, filter, and sort complaints; export them as CSV
- A live map with a pin for every located complaint
- Assign complaints to staff, change statuses, and undo mistakes
- Reassign a case to another staff member — the timeline records
  who had it before
- Reject with a reason the citizen can see; reopen closed cases
- Mark duplicate reports and close them against the original;
  escalate urgent cases to priority 5
- Manage the team: add staff members who can then log in
- A full audit feed of every action taken

**Accounts and security**
- Real login with email and password; passwords are stored salted
  and hashed, never in plain text
- Login tokens expire after 30 days; logging out ends the session
  immediately. The login page remembers your email for next time
  and lets the browser save your password
- Each role sees only its own tools — citizens can't reach admin
  pages, and staff can't manage users

**Interface — the Civic Ledger design**
- One design across Citizen, Staff, Admin and the login page:
  paper background, bottle green and gold, serif headings
  (IBM Plex Serif) with Source Sans 3 body text, self-hosted
- Citizen dashboard with category tiles, stat cards, a
  step-by-step tracking timeline, and a complaints table with
  search, filters and pagination
- Admin operations centre: KPI cards, charts by area and
  category, oldest open cases with their real age in days,
  team workload, recent activity, and a priority work queue
- Night mode and Urdu labels for main headings, from the header;
  Urdu renders in self-hosted Noto Nastaliq Urdu (loaded only
  when Urdu text is shown), with correct right-to-left spans
- One design-token system drives every colour on every page;
  the public login page states the demo coverage areas and that
  this is a demonstration, not an official government service
- Accessible by default: status is never shown by colour alone,
  touch targets are at least 44px, keyboard focus is visible,
  and reduced-motion preferences are respected

## Tech stack

| Part | Technology |
| --- | --- |
| Backend API | C++17, zero-dependency REST API (standard library + sockets) |
| Database | SQLite |
| Frontend | React 18 + Vite, Leaflet maps (OpenStreetMap) |
| Smart routing | Python + FastAPI service that suggests a category from the complaint text and photo |

The React app talks only to the C++ API; the API owns the database
and calls the Python service. The frontend never touches the database
directly.

## Project structure

```
CivicFix-Pakistan/
├── backend-cpp/
│   ├── Include/              # Models and the database layer
│   ├── src/server.cpp        # REST API server
│   ├── src/Database.cpp      # SQLite access, migrations
│   └── src/main.cpp          # Console demo
├── frontend/                 # Vite + React 18 (Citizen / Staff / Admin)
├── ml-service/               # FastAPI service: text + photo categorisation
│   ├── app.py  train.py  requirements.txt
│   └── datasets/complaints.csv
├── database/
│   ├── civicfix.db           # Local database (not tracked in git)
│   └── schema.sql
├── documentation/
│   ├── API.md                # API endpoints + examples
│   ├── LOCAL_TESTING.md      # Local testing guide
│   └── DEPLOYMENT.md         # Going-live guide
└── .gitignore
```

## Run it locally (3 terminals)

Full steps, a test checklist, and troubleshooting are in
`documentation/LOCAL_TESTING.md`. Short version, from the project
root, testing on a **copy** of the database:

**Terminal 1 — C++ API (port 8080):**
```
copy database\civicfix.db database\api_test.db
backend-cpp\civicfix_api.exe 8080 database\api_test.db
```
If you changed the C++ code, rebuild it first in VS Code:
`Ctrl+Shift+P` → "Tasks: Run Task" → "Build CivicFix API".
Stop the running API before rebuilding — Windows locks a running
`.exe` file, so the build can't replace it while it's running.

**Terminal 2 — React frontend (port 5173):**
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. The dev server proxies `/api` to
http://localhost:8080, so the API must be running on 8080.

**Terminal 3 — Smart routing service (port 8000):**
```
cd ml-service
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
python train.py
uvicorn app:app --port 8000
```
The API still works if this service is down — new complaints just
save without a suggested category until it is back.

**Demo logins:** demo-password seeding is OFF by default and only
runs for local development when you explicitly set
`CIVICFIX_DEMO_SEED=1`. For deployments, create the first admin
(and optionally a demo citizen/staff) from environment variables
— see `deploy-render/README-RENDER.md`. No real credentials are
stored in this repository, and the database file is not tracked
in git.

## API

See `documentation/API.md` for the full endpoint list. Highlights:

- `GET /api/health`, `/api/areas`, `/api/complaints`, `/api/stats`
- `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout`,
  `GET /api/auth/me`
- `POST /api/complaints` (tracking code auto-generated, photo and
  map pin included), track by `GET /api/complaints/track/CFX-7K3M9P` (public, code/status/date only)
- `PATCH /api/complaints/{id}/status` with validated transitions
  (Submitted → Under Review → Assigned → In Progress → Resolved);
  rejecting needs a reason, and closed cases can be reopened
- `POST /api/complaints/{id}/duplicate` (Admin) and
  `/api/complaints/{id}/escalate` (Admin), `GET`/`POST`
  `/api/complaints/{id}/notes` (progress thread), `GET`
  `/api/me/notifications` (in-app inbox)
- `POST /api/assignments`, `GET /api/queue`,
  `POST /api/admin/undo` — the last admin action can be undone

## Current status

Working today: login, report submission with photo and map pin,
tracking, staff queue, admin dashboard and map, assignments, status
changes with undo, audit trail, and category suggestions from text
and photos.

**Security (8 Nov 2026):** every read endpoint now needs a login,
and a citizen only ever sees their own complaints — staff and admin
see the full picture, citizens and staff see names without emails or
phone numbers. Only tracking a complaint by its code stays public,
and tracking codes are random now (like `CFX-7K3M9P`) instead of
countable numbers, so nobody can walk through them and read other
people's reports.

**Interface fixes (8 Nov 2026):** the mobile layout now works
(the viewport tag was broken, so phones never got it); the login
form and progress stepper have their proper styling; registering
lets you pick your area instead of silently putting everyone in
Gulberg; the loading screen shows a spinner and gives up after 10
seconds instead of hanging; and the API-down message shows the
right start command for your computer.

**Interface, second round (8 Nov 2026):** the admin page is split
into Overview / Complaints / Team / Actions tabs, and a complaint
opens in a side drawer instead of scrolling you away from the
table; every list shows a loading state, every action button shows
it is busy, and success messages dismiss themselves; rejecting or
undoing asks first; citizens answer "how urgent is this?" in plain
words instead of picking their own priority number; staff see a
"My assignments" view of their own work. Logins are also harder to
attack now: 5 failed attempts lock an email out for 15 minutes,
and passwords are hashed 10,000 times instead of once (old
passwords keep working and upgrade automatically on next login).

**Deployment-ready (8 Nov 2026):** the API now sends CORS
headers and answers preflight requests, so a frontend served from
any origin can call it directly — no proxy needed for a deployed
build. The backend also builds with CMake now
(`backend-cpp/CMakeLists.txt`), and a login that expires
mid-session returns to the login page instead of erroring on
every action.

**Review fixes (8 Nov 2026):** a second outside review found a
stored-XSS hole in the admin map — complaint titles were dropped
into popup HTML as a string. Map popups are now built from DOM
nodes with `textContent`, so a title is always shown as plain
text. The same review found the frontend README and deployment
guide still describing the app as if it had no login; both now
match the current code. The API also takes a CORS origin
allowlist now: set `CIVICFIX_ALLOWED_ORIGINS` to a
comma-separated list of your frontend origins before a public
deployment (unset means any origin, which is the local
development default). The review also flagged that an old API
executable can keep running on port 8080 after a rebuild — always
stop the old one and rebuild from the current source before
demoing, and check protected endpoints return 401 without a
token, not just that `/api/health` answers.

**Baseline fixes (9 Nov 2026):** a product handoff re-checked the
app against the audited revision and found four real baseline
faults, now fixed. A fresh database used to answer `/api/health`
while registration failed with 500 — the server now creates all
core tables on first start (and seeds the Lahore and Islamabad demo areas), and
`GET /api/ready` reports whether the database can actually serve
requests (200 ready, 503 not ready); `/api/health` stays a
process-only check. The admin "pending" count used to include
rejected complaints; pending now means active (not Resolved and
not Rejected), matching the work queue. Public tracking by code
now returns only tracking code, status and last update — no
citizen id, description, coordinates or photo path. And a photo
URL bug is fixed: on a deployed frontend whose API base ended in
`/api`, `/uploads/...` was mangled to `/apioads/...` and photos
never loaded; the URL helper now only strips `/api` from
endpoints that start with it. The admin Actions panel no longer
promises assignment events — the backend only logs status
changes there.

**Privacy and pilot gate (9 Nov 2026):** the permissions matrix
is now written down in `documentation/PERMISSIONS.md` and enforced
server-side — citizens see only their own complaints, staff see
cases but cannot change status or assign, admins run triage,
assignment, reopen and user management. An admin can reopen a
Resolved or Rejected complaint back to Under Review, disable a
user (their logins stop working at once), and reset a password
when someone is locked out — there is no self-service reset.
Demo-password seeding is opt-in only (`CIVICFIX_DEMO_SEED=1`,
local development) and stays off in deployments, and photo uploads are
checked against their real file type, not just the extension.
Backup and restore are documented in
`documentation/BACKUP.md` and were tested with a real photo.

**Operational lifecycle (11 Nov 2026):** the complaint lifecycle
is finished end to end. Rejecting a report now requires a reason,
which the citizen sees on their complaint; reopening a closed case
clears it. An admin can mark a report as a duplicate of another
(no chains, no self-duplicates) and the duplicate closes as
Resolved, linked to the original. Reassignment is recorded in the
timeline — who had the case before, and who has it now — and the
new assignee is notified. Escalation raises a case to priority 5
with a reason, and notifies the assigned staff member. Staff post
progress updates and citizens post follow-ups in a notes thread on
each complaint, and everyone gets in-app notifications for
assignments, status changes, notes and escalations (there is no
email or SMS provider configured, so nothing is sent outside the
app). Every one of these changes, including the notification that
goes with it, is written in a single database transaction, so a
failure leaves no half-applied change behind. The map also degrades
gracefully now: if its tiles cannot load on a slow connection, the
page says so and the report can still be submitted with the area
alone.

**Reliability + two-city demo (12 Dec 2026):** the "site crashed"
reports were the free host sleeping plus a flat 10-second frontend
timeout — the first visitor saw a failure while the server woke.
Safe requests now retry with a friendly "server is waking up"
state, writes get a long timeout, a stalled client connection can
no longer block the single-threaded server (15-second socket
timeouts), and a malformed request returns 500 instead of killing
the process. Tracking by code is now on the public login page.
The demo covers Lahore and Islamabad areas, and labelled demo
complaints are re-seeded on every fresh demo database so the demo
never looks empty after a restart.

**Civic Ledger frontend and live demo (11 Dec 2026):** the whole
frontend was rebuilt in the Civic Ledger design — Citizen, Staff,
Admin and login now share one identity, with night mode, Urdu
labels, an admin operations centre (KPI cards, area and category
charts, oldest open cases, team workload, recent activity) and a
citizen dashboard (category tiles, tracking timeline, searchable
complaints table). Everything shown comes from the real API:
where the backend has no data for something (for example SLA
deadlines), the interface shows the real figure instead — case
age in days — and says so. The app is also deployed as a public
demo on Render (see Live demo above for its free-tier limits).

Still to do before production use: a paid always-on deployment
with persistent storage and the ML service included — see
`documentation/DEPLOYMENT.md`. The photo
categorisation is a general-purpose image classifier used as a
routing hint, not a model trained on civic photos, so low-confidence
results are flagged for a human to check.


---

## 📜 License

This project is released under the **[MIT License](LICENSE)**.

You are welcome to use, copy, modify and share this project — **but credit is
required**: the copyright notice **"Copyright (c) 2026 Abdul Rafay Awan"** and the
license notice must be included in all copies or substantial portions of the
software. Please also link back to this repository when you build on it.
