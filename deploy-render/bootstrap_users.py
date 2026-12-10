#!/usr/bin/env python3
"""Bootstrap the first CivicFix users from environment variables.

Why this exists: a fresh database seeds only the five Lahore
areas, public registration creates Citizens only, and the Render
demo runs with CIVICFIX_DEMO_SEED=0 so the well-known demo
passwords (admin123 etc.) never work on the public URL. Render's
free tier has no shell, so the first Admin (and an optional demo
Citizen for portfolio visitors) are created here at container
start, from env vars set in the Render dashboard. Passwords are
never stored in the repo or the image.

Env vars:
  CIVICFIX_ADMIN_EMAIL / CIVICFIX_ADMIN_PASSWORD   (required pair)
  CIVICFIX_ADMIN_NAME                              (optional)
  CIVICFIX_DEMO_CITIZEN_EMAIL / _PASSWORD / _NAME  (optional trio)

Behaviour:
  - If the users table already has any row, do nothing (exit 0).
    On Render's ephemeral disk that means: runs once per deploy /
    wake-from-sleep, then no-ops for the life of that instance.
  - If the admin env pair is missing, warn and exit 0 — the app
    still serves; only public Citizen registration works.

The password hash replicates server.cpp exactly (same as
deploy/create_admin.py):
  salt = 16 random hex chars
  digest = sha256(salt + password)
  repeat 9999 times: digest = sha256(digest + salt + password)
  stored = "iter10000$<salt>$<digest>"

Usage: python3 bootstrap_users.py <path-to-civicfix.db>
"""
import hashlib
import os
import secrets
import sqlite3
import sys


def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)  # 16 hex chars, like randomHex(16)
    digest = hashlib.sha256((salt + password).encode()).hexdigest()
    for _ in range(1, 10000):
        digest = hashlib.sha256((digest + salt + password).encode()).hexdigest()
    return f"iter10000${salt}${digest}"


def insert_user(con, name, email, role, area_id, password):
    cur = con.execute(
        "INSERT INTO users (full_name, email, phone, role, area_id,"
        " is_active, password_hash) VALUES (?, ?, '', ?, ?, 1, ?)",
        (name, email, role, area_id, hash_password(password)))
    print(f"bootstrap: created {role} id={cur.lastrowid} email={email}")


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: bootstrap_users.py <civicfix.db>", file=sys.stderr)
        return 2
    con = sqlite3.connect(sys.argv[1])
    try:
        count = con.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if count:
            print(f"bootstrap: users table already has {count} row(s); skipping")
            return 0

        admin_email = os.environ.get("CIVICFIX_ADMIN_EMAIL", "").strip()
        admin_password = os.environ.get("CIVICFIX_ADMIN_PASSWORD", "")
        if not admin_email or not admin_password:
            print("bootstrap: CIVICFIX_ADMIN_EMAIL/PASSWORD not set; "
                  "no Admin created (set them in the Render dashboard)",
                  file=sys.stderr)
            return 0
        if len(admin_password) < 6:
            print("bootstrap: admin password too short (<6); refusing",
                  file=sys.stderr)
            return 1

        insert_user(con,
                    os.environ.get("CIVICFIX_ADMIN_NAME", "CivicFix Admin"),
                    admin_email, "Admin", None, admin_password)

        citizen_email = os.environ.get("CIVICFIX_DEMO_CITIZEN_EMAIL", "").strip()
        citizen_password = os.environ.get("CIVICFIX_DEMO_CITIZEN_PASSWORD", "")
        if citizen_email and citizen_password:
            if len(citizen_password) < 6:
                print("bootstrap: demo citizen password too short; skipping citizen",
                      file=sys.stderr)
            else:
                area = con.execute(
                    "SELECT id FROM areas ORDER BY id LIMIT 1").fetchone()
                insert_user(con,
                            os.environ.get("CIVICFIX_DEMO_CITIZEN_NAME",
                                           "Demo Citizen"),
                            citizen_email, "Citizen",
                            area[0] if area else None, citizen_password)

        con.commit()
        return 0
    finally:
        con.close()


if __name__ == "__main__":
    raise SystemExit(main())
