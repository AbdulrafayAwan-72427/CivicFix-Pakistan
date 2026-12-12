#!/usr/bin/env python3
"""Seed clearly-labelled DEMO data for the public demo deployment.

Why: the free demo host has an ephemeral disk, so every restart
wiped the database and the demo looked empty/dead during outreach.
This runs at container start (after bootstrap_users.py) and, only
when CIVICFIX_DEMO_DATA=1 and there are no complaints yet, inserts
a realistic demo dataset: demo citizens, two demo staff, and
complaints across all five areas, categories and statuses, with
status history, assignments and notes so Citizen/Admin/Staff views
all look alive.

Safety:
  - Off unless CIVICFIX_DEMO_DATA=1 (set only in render.yaml for
    the public demo; never set it for a real client deployment).
  - No-op if any complaint already exists (never duplicates,
    never touches real data).
  - Demo accounts get random unusable passwords, EXCEPT the demo
    Citizen/Staff whose passwords come from env vars
    (CIVICFIX_DEMO_CITIZEN_PASSWORD / CIVICFIX_DEMO_STAFF_PASSWORD)
    when the owner sets them in the host dashboard. No password is
    stored in this repo.
  - Every seeded complaint title/description is ordinary demo
    content; accounts are named "Demo ..." so nobody mistakes
    them for real residents.

Usage: python3 seed_demo.py <path-to-civicfix.db>
"""
import hashlib
import os
import secrets
import sqlite3
import sys
from datetime import datetime, timedelta, timezone


def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.sha256((salt + password).encode()).hexdigest()
    for _ in range(1, 10000):
        digest = hashlib.sha256((digest + salt + password).encode()).hexdigest()
    return f"iter10000${salt}${digest}"


def unusable_hash() -> str:
    return hash_password(secrets.token_urlsafe(32))


def get_or_create_user(con, name, email, role, area_id, password=None):
    row = con.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
    if row:
        return row[0]
    cur = con.execute(
        "INSERT INTO users (full_name, email, phone, role, area_id,"
        " is_active, password_hash) VALUES (?, ?, '', ?, ?, 1, ?)",
        (name, email, role, area_id,
         hash_password(password) if password else unusable_hash()))
    return cur.lastrowid


# (days_ago, area_id, category, priority, status, title, description)
# Areas: Lahore 1 Gulberg, 5 Model Town, 6 Johar Town, 7 DHA Phase 5,
# 8 Faisal Town; Islamabad 9 F-7, 10 F-8, 11 E-7, 12 Bahria Town,
# 13 DHA Islamabad; 14 Askari (Rawalpindi)
COMPLAINTS = [
    (0, 1, "Garbage Collection", 4, "Submitted",
     "Garbage pile near Main Boulevard service lane",
     "Demo report: garbage has not been collected for three days near the service lane. Bins are overflowing and stray dogs are scattering waste on the road."),
    (0, 6, "Streetlight", 3, "Submitted",
     "Streetlights off on Khokhar Chowk road",
     "Demo report: four streetlights in a row are off, the road is completely dark after 8 pm and pedestrians cannot see the broken footpath."),
    (1, 5, "Water Supply", 5, "Under Review",
     "Low water pressure in Block C since morning",
     "Demo report: water pressure dropped sharply this morning, upper floors are getting no water at all. Please check the main valve."),
    (1, 7, "Road Damage", 4, "Assigned",
     "Deep pothole near Phase 5 market entrance",
     "Demo report: a deep pothole at the market entrance is damaging cars and a motorcyclist fell yesterday. Needs urgent filling."),
    (2, 8, "Drainage", 4, "In Progress",
     "Blocked drain flooding the street after rain",
     "Demo report: the drain at the corner is blocked, rainwater stands knee-deep and enters two houses. Team visited, cleaning in progress."),
    (2, 1, "Road Damage", 3, "In Progress",
     "Broken footpath tiles outside the park",
     "Demo report: footpath tiles are broken and uneven outside the park gate, elderly residents are tripping."),
    (3, 6, "Garbage Collection", 2, "Resolved",
     "Missed garbage collection in Block H",
     "Demo report: collection vehicle skipped our street on Monday. Resolved after the supervisor re-routed the vehicle."),
    (3, 5, "Streetlight", 3, "Resolved",
     "Flickering streetlight near the school gate",
     "Demo report: streetlight flickers all night near the school gate. Bulb replaced and verified."),
    (4, 7, "Water Supply", 3, "Under Review",
     "Muddy water coming from taps in Sector B",
     "Demo report: tap water has been muddy since the pipeline repair. Residents are buying bottled water."),
    (4, 8, "Other", 2, "Submitted",
     "Encroachment on the green belt",
     "Demo report: a temporary stall has been set up on the green belt, blocking the walking track."),
    (5, 1, "Drainage", 5, "Assigned",
     "Sewerage overflow near Liberty parking",
     "Demo report: sewerage water is overflowing onto the parking area, strong smell and mosquitoes. Health risk for nearby shops."),
    (0, 9, "Garbage Collection", 3, "Submitted",
     "Overflowing bins near F-7 Markaz",
     "Demo report: bins near the markaz parking are overflowing since the weekend, waste is spreading onto the footpath."),
    (1, 10, "Water Supply", 4, "Assigned",
     "No water supply in F-8/3 since yesterday",
     "Demo report: the whole street has had no water since yesterday evening. Tankers are being arranged by residents."),
    (2, 11, "Streetlight", 3, "In Progress",
     "Dark streetlights on E-7 main road",
     "Demo report: lights in the pedestrian underpass are off, people avoid it after dark. Electrician assigned."),
    (3, 12, "Road Damage", 4, "Under Review",
     "Cracked road surface near Bahria Town gate",
     "Demo report: the road surface near the main gate has cracked and sunk, cars slow down suddenly and cause jams."),
    (4, 13, "Drainage", 3, "Resolved",
     "Standing water after rain in DHA Islamabad",
     "Demo report: rainwater stood on the service road for two days. Drain cleared and road washed."),
    (5, 9, "Other", 2, "Resolved",
     "Fallen tree branch blocking F-7 footpath",
     "Demo report: a fallen branch blocked the footpath near the park. Removed by the maintenance team."),
    (0, 12, "Streetlight", 3, "Submitted",
     "Streetlights off in Bahria Town Phase 4",
     "Demo report: a full street in Phase 4 has no working streetlights, residents returning late feel unsafe."),
    (1, 13, "Garbage Collection", 3, "In Progress",
     "Green waste not collected in DHA Islamabad",
     "Demo report: garden waste piles have been waiting a week on the service road. Collection team is clearing them."),
    (2, 14, "Water Supply", 4, "Assigned",
     "Low water pressure in Askari housing",
     "Demo report: water pressure is very low in the morning peak hours, overhead tanks do not fill."),
    (6, 6, "Road Damage", 3, "Resolved",
     "Speed breaker paint faded near the mosque",
     "Demo report: speed breaker is invisible at night because the paint has faded. Repainted with reflective stripes."),
]

STATUS_FLOW = ["Submitted", "Under Review", "Assigned", "In Progress", "Resolved"]


def main() -> int:
    if os.environ.get("CIVICFIX_DEMO_DATA") != "1":
        print("seed_demo: CIVICFIX_DEMO_DATA not 1; skipping")
        return 0
    if len(sys.argv) != 2:
        print("usage: seed_demo.py <civicfix.db>", file=sys.stderr)
        return 2
    con = sqlite3.connect(sys.argv[1])
    try:
        count = con.execute("SELECT COUNT(*) FROM complaints").fetchone()[0]
        if count:
            print(f"seed_demo: {count} complaint(s) already exist; skipping")
            return 0
        admin = con.execute(
            "SELECT id FROM users WHERE role='Admin' ORDER BY id LIMIT 1").fetchone()
        if not admin:
            print("seed_demo: no Admin yet; skipping", file=sys.stderr)
            return 0
        admin_id = admin[0]

        citizen_pw = os.environ.get("CIVICFIX_DEMO_CITIZEN_PASSWORD", "").strip() or None
        citizen_email = os.environ.get(
            "CIVICFIX_DEMO_CITIZEN_EMAIL", "demo.citizen@civicfix.pk").strip()
        staff_pw = os.environ.get("CIVICFIX_DEMO_STAFF_PASSWORD", "").strip() or None

        citizens = [
            get_or_create_user(con, "Demo Citizen", citizen_email, "Citizen", 1, citizen_pw),
            get_or_create_user(con, "Demo Resident (Model Town)",
                               "demo.resident.modeltown@civicfix.pk", "Citizen", 5),
            get_or_create_user(con, "Demo Resident (Johar Town)",
                               "demo.resident.johartown@civicfix.pk", "Citizen", 6),
            get_or_create_user(con, "Demo Resident (F-7 Islamabad)",
                               "demo.resident.f7@civicfix.pk", "Citizen", 9),
            get_or_create_user(con, "Demo Resident (Bahria Town)",
                               "demo.resident.bahria@civicfix.pk", "Citizen", 12),
        ]
        staff = [
            get_or_create_user(con, "Demo Staff — Ahmed", "demo.staff.ahmed@civicfix.pk",
                               "Staff", 1, staff_pw),
            get_or_create_user(con, "Demo Staff — Fatima", "demo.staff.fatima@civicfix.pk",
                               "Staff", 9, staff_pw),
        ]

        now = datetime.now(timezone.utc).replace(tzinfo=None)
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        for i, (days, area, cat, prio, status, title, desc) in enumerate(COMPLAINTS):
            code = "CFX-" + "".join(secrets.choice(alphabet) for _ in range(6))
            created = now - timedelta(days=days, hours=i % 7)
            updated = created + timedelta(hours=5)
            citizen_id = citizens[i % len(citizens)]
            cur = con.execute(
                "INSERT INTO complaints (tracking_code, citizen_id, title,"
                " description, category, priority_score, area_id, photo_path,"
                " status, created_at, updated_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)",
                (code, citizen_id, title, desc, cat, prio, area, status,
                 created.strftime("%Y-%m-%d %H:%M:%S"),
                 updated.strftime("%Y-%m-%d %H:%M:%S")))
            cid = cur.lastrowid
            # Status history up to the current status.
            flow = STATUS_FLOW[:STATUS_FLOW.index(status) + 1] \
                if status in STATUS_FLOW else ["Submitted", status]
            prev = ""
            for step, st in enumerate(flow):
                con.execute(
                    "INSERT INTO status_history (complaint_id,"
                    " changed_by_user_id, old_status, new_status, notes,"
                    " created_at) VALUES (?, ?, ?, ?, ?, ?)",
                    (cid, admin_id if step else citizen_id, prev, st,
                     "Demo data" if step == 0 else f"Demo: moved to {st}",
                     (created + timedelta(hours=step * 2)).strftime("%Y-%m-%d %H:%M:%S")))
                prev = st
            if status in ("Assigned", "In Progress", "Resolved"):
                con.execute(
                    "INSERT INTO assignments (complaint_id, staff_id,"
                    " assigned_by_admin_id, assigned_at) VALUES (?, ?, ?, ?)",
                    (cid, staff[i % len(staff)], admin_id,
                     (created + timedelta(hours=4)).strftime("%Y-%m-%d %H:%M:%S")))
            if status in ("In Progress", "Resolved"):
                con.execute(
                    "INSERT INTO complaint_notes (complaint_id, author_id,"
                    " author_role, body, created_at) VALUES (?, ?, 'Staff', ?, ?)",
                    (cid, staff[i % len(staff)],
                     "Demo update: team is on site and work is under way."
                     if status == "In Progress" else
                     "Demo update: work completed and verified on site.",
                     updated.strftime("%Y-%m-%d %H:%M:%S")))
        con.commit()
        print(f"seed_demo: inserted {len(COMPLAINTS)} demo complaints, "
              f"{len(citizens)} demo citizens, {len(staff)} demo staff")
        return 0
    finally:
        con.close()


if __name__ == "__main__":
    raise SystemExit(main())
