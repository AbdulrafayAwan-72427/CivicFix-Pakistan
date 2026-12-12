#!/usr/bin/env python3
"""Sync the uploads/ folder to free S3-compatible object storage.

Part of the free-persistence route (12 Dec 2026): Litestream
replicates the SQLite database; this script does the same job for
complaint photos, which live as plain files under uploads/.

Why not rclone: it is a ~70 MB binary and another pinned download
to maintain. Photos here are small, few, and named by tracking
code (immutable once written), so a stdlib-only SigV4 client is
enough and keeps the 512 MB container lean. No pip packages.

Modes (chosen by env vars, same gate as entrypoint.sh):
  - S3 mode: CIVICFIX_S3_ENDPOINT / _BUCKET / _ACCESS_KEY /
    _SECRET_KEY / _REGION all set. Path-style addressing, which
    Neon Object Storage requires. Keys live under "civicfix/uploads/".
  - File mode: CIVICFIX_REPLICA_DIR set (local testing only).
    Copies to/from <dir>/uploads/.

Commands:
  pull   download any remote photo missing locally (boot restore)
  push   upload any local photo missing/changed remotely
  loop   push every CIVICFIX_UPLOADS_SYNC_SECONDS (default 30)

Safety: push never deletes remote objects, pull never deletes
local files. Failures print loudly and exit non-zero; the caller
(entrypoint) treats that as "demo mode", never a crash loop.

Usage: python3 uploads_sync.py <pull|push|loop> [uploads_dir]
"""
import hashlib
import hmac
import os
import shutil
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

PREFIX = "civicfix/uploads/"


def log(msg):
    print(f"uploads_sync: {msg}", flush=True)


# ---------- file mode (local test replica) ----------

def file_pull(replica_dir, local_dir):
    src = os.path.join(replica_dir, "uploads")
    os.makedirs(local_dir, exist_ok=True)
    n = 0
    if os.path.isdir(src):
        for name in sorted(os.listdir(src)):
            dst = os.path.join(local_dir, name)
            if not os.path.exists(dst):
                shutil.copy2(os.path.join(src, name), dst)
                n += 1
    log(f"pull (file): restored {n} photo(s)")


def file_push(replica_dir, local_dir):
    dst_dir = os.path.join(replica_dir, "uploads")
    os.makedirs(dst_dir, exist_ok=True)
    n = 0
    if os.path.isdir(local_dir):
        for name in sorted(os.listdir(local_dir)):
            src = os.path.join(local_dir, name)
            dst = os.path.join(dst_dir, name)
            if os.path.isfile(src) and (
                    not os.path.exists(dst)
                    or os.path.getsize(src) != os.path.getsize(dst)):
                shutil.copy2(src, dst)
                n += 1
    log(f"push (file): uploaded {n} photo(s)")


# ---------- S3 mode (stdlib SigV4, path-style) ----------

class S3:
    def __init__(self):
        self.endpoint = os.environ["CIVICFIX_S3_ENDPOINT"].rstrip("/")
        self.bucket = os.environ["CIVICFIX_S3_BUCKET"]
        self.access = os.environ["CIVICFIX_S3_ACCESS_KEY"]
        self.secret = os.environ["CIVICFIX_S3_SECRET_KEY"]
        self.region = os.environ.get("CIVICFIX_S3_REGION", "us-east-1")

    def _request(self, method, key="", query="", body=b""):
        now = datetime.now(timezone.utc)
        amz_date = now.strftime("%Y%m%dT%H%M%SZ")
        date_stamp = now.strftime("%Y%m%d")
        host = urllib.parse.urlparse(self.endpoint).netloc
        path = "/" + self.bucket + ("/" + key if key else "")
        payload_hash = hashlib.sha256(body).hexdigest()
        headers = {
            "host": host,
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
        }
        signed = ";".join(sorted(headers))
        canonical = "\n".join([
            method,
            urllib.parse.quote(path, safe="/"),
            query,
            "".join(f"{k}:{headers[k]}\n" for k in sorted(headers)),
            signed,
            payload_hash,
        ])
        scope = f"{date_stamp}/{self.region}/s3/aws4_request"
        to_sign = "\n".join([
            "AWS4-HMAC-SHA256", amz_date, scope,
            hashlib.sha256(canonical.encode()).hexdigest(),
        ])

        def sign(key_bytes, msg):
            return hmac.new(key_bytes, msg.encode(), hashlib.sha256).digest()

        k = sign(("AWS4" + self.secret).encode(), date_stamp)
        k = sign(k, self.region)
        k = sign(k, "s3")
        k = sign(k, "aws4_request")
        signature = hmac.new(k, to_sign.encode(), hashlib.sha256).hexdigest()
        headers["Authorization"] = (
            f"AWS4-HMAC-SHA256 Credential={self.access}/{scope}, "
            f"SignedHeaders={signed}, Signature={signature}")
        url = self.endpoint + urllib.parse.quote(path, safe="/")
        if query:
            url += "?" + query
        req = urllib.request.Request(url, data=body or None,
                                     method=method, headers=headers)
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.read()

    def list_keys(self):
        """Return {key: size} for everything under PREFIX."""
        out = {}
        token = ""
        while True:
            q = {"list-type": "2", "prefix": PREFIX}
            if token:
                q["continuation-token"] = token
            query = urllib.parse.urlencode(sorted(q.items()))
            root = ET.fromstring(self._request("GET", query=query))
            ns = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}
            for item in root.findall("s:Contents", ns):
                out[item.findtext("s:Key", "", ns)] = int(
                    item.findtext("s:Size", "0", ns))
            if root.findtext("s:IsTruncated", "false", ns) != "true":
                return out
            token = root.findtext("s:NextContinuationToken", "", ns)

    def pull(self, local_dir):
        os.makedirs(local_dir, exist_ok=True)
        n = 0
        for key in sorted(self.list_keys()):
            name = key[len(PREFIX):]
            if not name or "/" in name:
                continue
            dst = os.path.join(local_dir, name)
            if not os.path.exists(dst):
                data = self._request("GET", key=key)
                with open(dst, "wb") as f:
                    f.write(data)
                n += 1
        log(f"pull (s3): restored {n} photo(s)")

    def push(self, local_dir):
        remote = self.list_keys()
        n = 0
        if os.path.isdir(local_dir):
            for name in sorted(os.listdir(local_dir)):
                src = os.path.join(local_dir, name)
                if not os.path.isfile(src):
                    continue
                if remote.get(PREFIX + name) == os.path.getsize(src):
                    continue
                with open(src, "rb") as f:
                    self._request("PUT", key=PREFIX + name, body=f.read())
                n += 1
        log(f"push (s3): uploaded {n} photo(s)")


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] not in ("pull", "push", "loop"):
        print("usage: uploads_sync.py <pull|push|loop> [uploads_dir]",
              file=sys.stderr)
        return 2
    cmd = sys.argv[1]
    local_dir = sys.argv[2] if len(sys.argv) > 2 else "uploads"
    replica_dir = os.environ.get("CIVICFIX_REPLICA_DIR", "").strip()

    def once(action):
        if replica_dir:
            (file_pull if action == "pull" else file_push)(
                replica_dir, local_dir)
        else:
            s3 = S3()
            (s3.pull if action == "pull" else s3.push)(local_dir)

    if cmd in ("pull", "push"):
        once(cmd)
        return 0
    interval = int(os.environ.get("CIVICFIX_UPLOADS_SYNC_SECONDS", "30"))
    while True:
        try:
            once("push")
        except Exception as exc:  # keep looping; storage may recover
            print(f"uploads_sync: push failed ({exc}); retrying in "
                  f"{interval}s", file=sys.stderr, flush=True)
        time.sleep(interval)


if __name__ == "__main__":
    raise SystemExit(main())
