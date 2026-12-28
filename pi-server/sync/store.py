"""SQLite storage for the 2%Ai sync server.

One row per synced item (a chat, a project or a settings block), per user.
Every accepted change gets the next number from that user's own counter
(`server_seq`). A device asks "what changed after number N", so differing
clocks on the devices never decide what is missed. Which version of one item
wins is decided by the item's own `updated_at` (newest edit wins; on a tie
the version already on the server stays).
"""
import hashlib
import json
import re
import secrets
import sqlite3
import threading
import time
from typing import Any, Optional

SESSION_PREFIX = "2pct_s_"
KINDS = {"chat", "project", "settings", "prefs", "secrets"}
MAX_ITEM_BYTES = 5 * 1024 * 1024
MAX_ITEMS_PER_PUSH = 200
MAX_ID_LEN = 200

# Doug asked (2026-12-28) for provider API keys to sync across his own
# devices through his own Google account. "secrets" is the one kind built on
# purpose to carry them. Every other kind (chat, project, settings, prefs)
# keeps the guard below in full: a bug there still cannot upload a token.
SECRET_CARRYING_KIND = "secrets"

# Key NAMES that mean a secret. The app never syncs these in any OTHER kind;
# the server refuses them there as a second lock, so a bug in one app cannot
# upload a token outside the one kind meant to carry them.
_SECRET_KEY = re.compile(r"(token|secret|passw|passcode|api[_-]?key|private[_-]?key|authorization|credential)", re.I)


# Harmless names that contain "token" (a count of words, not a login token).
_SAFE_KEYS = {"maxtokens", "max_tokens", "num_predict", "numtokens", "num_tokens"}


def find_secret_key(value: Any) -> Optional[str]:
    """The first key name that looks like a secret, anywhere inside `value`."""
    if isinstance(value, dict):
        for k, v in value.items():
            if isinstance(k, str) and k.lower() not in _SAFE_KEYS and _SECRET_KEY.search(k):
                return k
            hit = find_secret_key(v)
            if hit:
                return hit
    elif isinstance(value, list):
        for v in value:
            hit = find_secret_key(v)
            if hit:
                return hit
    return None


class Store:
    def __init__(self, path: str):
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        with self._lock:
            self._db.executescript(
                """
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS items (
                    user_id TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    item_id TEXT NOT NULL,
                    data TEXT NOT NULL,
                    updated_at INTEGER NOT NULL,
                    deleted INTEGER NOT NULL DEFAULT 0,
                    server_seq INTEGER NOT NULL,
                    PRIMARY KEY (user_id, kind, item_id)
                );
                CREATE INDEX IF NOT EXISTS items_seq ON items (user_id, server_seq);
                CREATE TABLE IF NOT EXISTS users (
                    user_id TEXT PRIMARY KEY,
                    email TEXT NOT NULL,
                    seq INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    email TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    expires_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS pairings (
                    state_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    email TEXT NOT NULL,
                    expires_at INTEGER NOT NULL
                );
                """
            )

    def usage_bytes(self, user_id: str) -> int:
        with self._lock:
            row = self._db.execute(
                "SELECT COALESCE(SUM(LENGTH(data)), 0) AS n FROM items WHERE user_id = ?", (user_id,)
            ).fetchone()
        return int(row["n"])

    def pull(self, user_id: str, since: int, limit: int) -> dict:
        with self._lock:
            rows = self._db.execute(
                "SELECT kind, item_id, data, updated_at, deleted, server_seq FROM items "
                "WHERE user_id = ? AND server_seq > ? ORDER BY server_seq LIMIT ?",
                (user_id, since, limit + 1),
            ).fetchall()
        more = len(rows) > limit
        rows = rows[:limit]
        items = [
            {
                "kind": r["kind"],
                "id": r["item_id"],
                "data": None if r["deleted"] else json.loads(r["data"]),
                "updated_at": r["updated_at"],
                "deleted": bool(r["deleted"]),
            }
            for r in rows
        ]
        cursor = rows[-1]["server_seq"] if rows else since
        return {"items": items, "cursor": cursor, "more": more}

    def push(self, user_id: str, email: str, items: list[dict], quota_bytes: int) -> dict:
        accepted: list[dict] = []
        conflicts: list[dict] = []
        rejected: list[dict] = []
        with self._lock:
            self._db.execute(
                "INSERT INTO users (user_id, email, seq) VALUES (?, ?, 0) "
                "ON CONFLICT(user_id) DO UPDATE SET email = excluded.email",
                (user_id, email),
            )
            seq = self._db.execute("SELECT seq FROM users WHERE user_id = ?", (user_id,)).fetchone()["seq"]
            used = self._db.execute(
                "SELECT COALESCE(SUM(LENGTH(data)), 0) AS n FROM items WHERE user_id = ?", (user_id,)
            ).fetchone()["n"]
            for it in items:
                ref = {"kind": it["kind"], "id": it["id"]}
                existing = self._db.execute(
                    "SELECT data, updated_at, deleted, LENGTH(data) AS n FROM items "
                    "WHERE user_id = ? AND kind = ? AND item_id = ?",
                    (user_id, it["kind"], it["id"]),
                ).fetchone()
                if existing and existing["updated_at"] >= it["updated_at"]:
                    conflicts.append(
                        {
                            **ref,
                            "data": None if existing["deleted"] else json.loads(existing["data"]),
                            "updated_at": existing["updated_at"],
                            "deleted": bool(existing["deleted"]),
                        }
                    )
                    continue
                payload = json.dumps(it["data"] if not it["deleted"] else None, separators=(",", ":"))
                old_n = existing["n"] if existing else 0
                if used - old_n + len(payload) > quota_bytes:
                    rejected.append({**ref, "reason": "quota"})
                    continue
                seq += 1
                used += len(payload) - old_n
                self._db.execute(
                    "INSERT INTO items (user_id, kind, item_id, data, updated_at, deleted, server_seq) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?) "
                    "ON CONFLICT(user_id, kind, item_id) DO UPDATE SET data = excluded.data, "
                    "updated_at = excluded.updated_at, deleted = excluded.deleted, server_seq = excluded.server_seq",
                    (user_id, it["kind"], it["id"], payload, it["updated_at"], 1 if it["deleted"] else 0, seq),
                )
                accepted.append(ref)
            self._db.execute("UPDATE users SET seq = ? WHERE user_id = ?", (seq, user_id))
            self._db.commit()
        return {"accepted": accepted, "conflicts": conflicts, "rejected": rejected, "cursor": seq}

    # ── sign-in sessions ─────────────────────────────────────
    @staticmethod
    def _h(value: str) -> str:
        return hashlib.sha256(value.encode("utf-8")).hexdigest()

    def create_session(self, user_id: str, email: str, now: int, ttl: int) -> str:
        """A long-lived token for one device. Only its hash is stored."""
        token = SESSION_PREFIX + secrets.token_urlsafe(32)
        with self._lock:
            self._db.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
            self._db.execute(
                "INSERT INTO sessions (token_hash, user_id, email, created_at, expires_at) VALUES (?,?,?,?,?)",
                (self._h(token), user_id, email, now, now + ttl),
            )
            self._db.commit()
        return token

    def session_user(self, token: str, now: Optional[int] = None) -> Optional[tuple]:
        now = int(time.time()) if now is None else now
        with self._lock:
            row = self._db.execute(
                "SELECT user_id, email, expires_at FROM sessions WHERE token_hash = ?", (self._h(token),)
            ).fetchone()
        if not row or row["expires_at"] < now:
            return None
        return row["user_id"], row["email"]

    def revoke_session(self, token: str) -> None:
        with self._lock:
            self._db.execute("DELETE FROM sessions WHERE token_hash = ?", (self._h(token),))
            self._db.commit()

    def put_pairing(self, state: str, user_id: str, email: str, now: int, ttl: int = 600) -> None:
        with self._lock:
            self._db.execute("DELETE FROM pairings WHERE expires_at < ?", (now,))
            n = self._db.execute("SELECT COUNT(*) AS n FROM pairings").fetchone()["n"]
            if n >= 500:
                raise ValueError("too many pending sign-ins")
            self._db.execute(
                "INSERT OR REPLACE INTO pairings (state_hash, user_id, email, expires_at) VALUES (?,?,?,?)",
                (self._h(state), user_id, email, now + ttl),
            )
            self._db.commit()

    def take_pairing(self, state: str, now: int) -> Optional[tuple]:
        """Who signed in for this device (user id, email), handed out once."""
        with self._lock:
            row = self._db.execute(
                "SELECT user_id, email, expires_at FROM pairings WHERE state_hash = ?", (self._h(state),)
            ).fetchone()
            if not row:
                return None
            self._db.execute("DELETE FROM pairings WHERE state_hash = ?", (self._h(state),))
            self._db.commit()
        if row["expires_at"] < now:
            return None
        return row["user_id"], row["email"]
