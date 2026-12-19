"""Your GitHub repos, pulled to the Pi and searchable, so the chat AI knows them.

  POST /v1/repos/sync    -> start pulling every repo of GITHUB_OWNER (private ones too) in the background
  GET  /v1/repos/status  -> {"configured", "allowed", "running", "repos": [...], "last_sync", "error"}
  POST /v1/repos/search  -> {"query": "...", "k": 6} -> best matching pieces of your code and docs

The same token file as the GitHub helper (github.py) is used, only on the Pi, never sent to an app, never
logged. Each repo comes as a GitHub tarball (no git needed in the container); text files are cut into pieces
and put in a SQLite full text index under REPOS_DIR. The chat gateway adds the best matching pieces to a
question (context_for) so the AI answers from your real code.

Your private code is only for the accounts in REPOS_ALLOWED_EMAILS (comma list); without that setting only the
first address in the approved-emails file. Other approved accounts never see it.
"""
import io
import os
import re
import sqlite3
import tarfile
import threading
import time
from typing import Any, Callable, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import User, verify_token

router = APIRouter()

API = "https://api.github.com"
OWNER = os.environ.get("GITHUB_OWNER", "KRAN-K")
TOKEN_FILE = os.environ.get("GITHUB_TOKEN_FILE", "/config/github_token.txt")
DATA_DIR = os.environ.get("REPOS_DIR", "/data/repos")
MAX_FILE_BYTES = 200_000
MAX_REPO_BYTES = 80 * 1024 * 1024
MAX_FILES_PER_REPO = 4000
CHUNK_CHARS = 1400
CONTEXT_PIECES = 5
CONTEXT_CHARS = 6000
SKIP_DIRS = {".git", "node_modules", "dist", "build", "target", "vendor", "__pycache__", ".gradle", ".idea", ".next", "venv", ".venv", "coverage", "Pods"}
SKIP_NAMES = {"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "Cargo.lock", "poetry.lock"}
SKIP_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip", ".gz", ".jar", ".apk", ".aab", ".so", ".dll", ".exe", ".bin", ".woff", ".woff2", ".ttf", ".mp3", ".mp4", ".wav", ".onnx", ".gguf", ".keystore", ".jks", ".p12", ".pem", ".key"}
SECRET_NAMES = re.compile(r"(^|/)(\.env(\..*)?|.*secret.*|.*credential.*|id_rsa.*|.*\.keystore|.*token.*\.txt)$", re.I)
STOP = set("the a an and or of to in on for is are was were be been it this that with as at by from how what why when where which who do does did can could should would my me i you your we our not no yes if then than so but about into out up down over under please tell show give make find look".split())

# Tests replace these.
_client_factory: Callable[[], httpx.Client] = lambda: httpx.Client(timeout=httpx.Timeout(120, connect=15), follow_redirects=True)
_run_in_thread = True

_lock = threading.Lock()
_state: dict[str, Any] = {"running": False, "error": "", "last_sync": 0, "progress": ""}


def _token() -> Optional[str]:
    try:
        with open(TOKEN_FILE, "r", encoding="utf-8") as f:
            return f.read().strip() or None
    except OSError:
        return None


def allowed_emails() -> list[str]:
    env = [e.strip().lower() for e in os.environ.get("REPOS_ALLOWED_EMAILS", "").split(",") if e.strip()]
    if env:
        return env
    path = os.environ.get("ALLOWED_EMAILS_FILE", "")
    try:
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#"):
                    return [line.lower()]
    except OSError:
        pass
    return []


def is_allowed(user: User) -> bool:
    return bool(user.email) and user.email.lower() in allowed_emails()


def _db() -> sqlite3.Connection:
    os.makedirs(DATA_DIR, exist_ok=True)
    c = sqlite3.connect(os.path.join(DATA_DIR, "index.db"), timeout=30)
    c.execute("CREATE VIRTUAL TABLE IF NOT EXISTS chunks USING fts5(repo UNINDEXED, path, body, tokenize='porter unicode61')")
    c.execute("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)")
    c.execute("CREATE TABLE IF NOT EXISTS repos(name TEXT PRIMARY KEY, description TEXT, private INTEGER, pushed_at TEXT, files INTEGER, synced_at INTEGER)")
    return c


def _chunks(text: str) -> list[str]:
    out: list[str] = []
    cur: list[str] = []
    size = 0
    for line in text.splitlines():
        if size + len(line) > CHUNK_CHARS and cur:
            out.append("\n".join(cur))
            cur, size = [], 0
        cur.append(line[:600])
        size += len(line) + 1
    if cur:
        out.append("\n".join(cur))
    return out


def _wanted(path: str, size: int) -> bool:
    parts = path.split("/")
    if size > MAX_FILE_BYTES or size == 0:
        return False
    if any(p in SKIP_DIRS for p in parts[:-1]) or parts[-1] in SKIP_NAMES:
        return False
    if os.path.splitext(parts[-1])[1].lower() in SKIP_EXT:
        return False
    return not SECRET_NAMES.search(path)


def index_tarball(c: sqlite3.Connection, repo: str, data: bytes) -> int:
    """Replace this repo's pieces with those of the tarball. Returns the number of files indexed."""
    rows: list[tuple[str, str, str]] = []
    files = 0
    total = 0
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:*") as tf:
        for m in tf:
            if not m.isreg():
                continue
            path = m.name.split("/", 1)[1] if "/" in m.name else m.name
            if not path or ".." in path.split("/") or not _wanted(path, m.size):
                continue
            f = tf.extractfile(m)
            raw = f.read() if f else b""
            if b"\x00" in raw[:2000]:
                continue
            total += len(raw)
            if total > MAX_REPO_BYTES or files >= MAX_FILES_PER_REPO:
                break
            text = raw.decode("utf-8", errors="replace")
            files += 1
            for piece in _chunks(text):
                rows.append((repo, path, piece))
    with c:
        c.execute("DELETE FROM chunks WHERE repo = ?", (repo,))
        c.executemany("INSERT INTO chunks(repo, path, body) VALUES (?,?,?)", rows)
    return files


def _remember_last_sync(t: int) -> None:
    c = _db()
    try:
        with c:
            c.execute("INSERT OR REPLACE INTO meta(k, v) VALUES ('last_sync', ?)", (str(t),))
    finally:
        c.close()


def last_sync_time() -> int:
    """When the last complete pull finished (kept in the index file, so a restart does not forget it)."""
    if not os.path.exists(os.path.join(DATA_DIR, "index.db")):
        return int(_state["last_sync"])
    c = _db()
    try:
        row = c.execute("SELECT v FROM meta WHERE k = 'last_sync'").fetchone()
    finally:
        c.close()
    return max(int(row[0]) if row else 0, int(_state["last_sync"]))


DAY = 24 * 3600


def daily_due(now: Optional[float] = None) -> bool:
    return _token() is not None and (now or time.time()) - last_sync_time() >= DAY


def start_scheduler(check_every: int = 3600) -> None:
    """Once a day pull every repo again, on its own. Checks hourly; a pull that failed is tried again the next hour."""
    def loop() -> None:
        time.sleep(60)
        while True:
            try:
                if daily_due():
                    start_sync()
            except Exception:
                pass
            time.sleep(check_every)

    threading.Thread(target=loop, daemon=True).start()


def _sync_all(only: Optional[set] = None) -> None:
    tok = _token()
    headers = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "2pctai-pi"}
    try:
        with _client_factory() as http:
            repos: list[dict] = []
            page = 1
            while page < 20:
                r = http.get(f"{API}/user/repos", headers=headers, params={"per_page": 100, "page": page, "affiliation": "owner", "sort": "pushed"})
                if r.status_code >= 400:
                    raise RuntimeError(f"GitHub answered {r.status_code} when listing repos")
                batch = r.json()
                repos += [x for x in batch if x.get("owner", {}).get("login", "").lower() == OWNER.lower()]
                if len(batch) < 100:
                    break
                page += 1
            c = _db()
            try:
                known = {row[0]: (row[1], row[2]) for row in c.execute("SELECT name, pushed_at, files FROM repos")}
                names = {x["full_name"] for x in repos}
                if only is not None:
                    # Just the ones asked for: the others are left as they are, nothing is removed.
                    repos = [x for x in repos if x["full_name"] in only]
                for gone in (set(known) - names if only is None else set()):
                    with c:
                        c.execute("DELETE FROM chunks WHERE repo = ?", (gone,))
                        c.execute("DELETE FROM repos WHERE name = ?", (gone,))
                for i, x in enumerate(repos, 1):
                    name = x["full_name"]
                    _state["progress"] = f"{i}/{len(repos)} {name}"
                    if known.get(name, (None, 0))[0] == x.get("pushed_at") and known[name][1]:
                        continue
                    ref = x.get("default_branch") or "HEAD"
                    t = http.get(f"{API}/repos/{name}/tarball/{ref}", headers=headers)
                    if t.status_code >= 400:
                        # An empty repo has no tarball; keep going with the others.
                        files = 0
                    else:
                        files = index_tarball(c, name, t.content)
                    with c:
                        c.execute("INSERT OR REPLACE INTO repos(name, description, private, pushed_at, files, synced_at) VALUES (?,?,?,?,?,?)",
                                  (name, (x.get("description") or "")[:300], 1 if x.get("private") else 0, x.get("pushed_at"), files, int(time.time())))
            finally:
                c.close()
        _state["error"] = ""
        _state["last_sync"] = int(time.time())
        _remember_last_sync(_state["last_sync"])
    except Exception as e:  # never the token: only our own words and GitHub status codes are in messages
        _state["error"] = str(e)[:200] if isinstance(e, RuntimeError) else "The pull stopped: " + type(e).__name__
    finally:
        _state["running"] = False
        _state["progress"] = ""


def start_sync(only: Optional[set] = None) -> bool:
    with _lock:
        if _state["running"]:
            return False
        _state["running"] = True
    if _run_in_thread:
        threading.Thread(target=_sync_all, args=(only,), daemon=True).start()
    else:
        _sync_all(only)
    return True


def _query(q: str) -> str:
    toks: list[str] = []
    for t in re.findall(r"[A-Za-z0-9_]{3,}", q.lower()):
        if t not in STOP and t not in toks:
            toks.append(t)
    return " OR ".join(f'"{t}"' for t in toks[:12])


def search(q: str, k: int = 6) -> list[dict]:
    fts = _query(q)
    if not fts or not os.path.exists(os.path.join(DATA_DIR, "index.db")):
        return []
    c = _db()
    try:
        rows = c.execute("SELECT repo, path, body FROM chunks WHERE chunks MATCH ? ORDER BY bm25(chunks, 0.0, 4.0, 1.0) LIMIT ?", (fts, max(1, min(k, 12)))).fetchall()
    except sqlite3.Error:
        return []
    finally:
        c.close()
    return [{"repo": r[0], "path": r[1], "text": r[2]} for r in rows]


def repo_list() -> list[dict]:
    if not os.path.exists(os.path.join(DATA_DIR, "index.db")):
        return []
    c = _db()
    try:
        return [{"name": r[0], "description": r[1], "private": bool(r[2]), "files": r[3], "synced_at": r[4]}
                for r in c.execute("SELECT name, description, private, files, synced_at FROM repos ORDER BY name")]
    finally:
        c.close()


def context_for(user: User, messages: list) -> Optional[str]:
    """The system text to put before a chat: your repo list and the best matching pieces. None for other accounts or no index."""
    if not is_allowed(user):
        return None
    repos = repo_list()
    if not repos:
        return None
    last = ""
    for m in reversed(messages):
        if isinstance(m, dict) and m.get("role") == "user":
            content = m.get("content")
            if isinstance(content, list):
                content = " ".join(p.get("text", "") for p in content if isinstance(p, dict))
            last = str(content or "")
            break
    head = f"You know the GitHub repos of {OWNER}, pulled to this Pi: " + "; ".join(
        f"{r['name'].split('/', 1)[-1]}" + (f" ({r['description']})" if r["description"] else "") for r in repos[:60]
    ) + "."
    pieces = search(last, CONTEXT_PIECES) if last else []
    body = ""
    for p in pieces:
        add = f"\n\n[{p['repo']}/{p['path']}]\n{p['text']}"
        if len(body) + len(add) > CONTEXT_CHARS:
            break
        body += add
    if body:
        head += "\nParts of those repos that match the question (answer from them when they apply; say so when they do not):" + body
    return head


class SearchBody(BaseModel):
    query: str = Field(min_length=1, max_length=300)
    k: int = Field(default=6, ge=1, le=12)


def _need_allowed(user: User) -> None:
    if not is_allowed(user):
        raise HTTPException(403, "this account is not set up for your repos")


@router.get("/v1/repos/status")
def status(user: User = Depends(verify_token)) -> dict:
    allowed = is_allowed(user)
    return {
        "configured": _token() is not None,
        "allowed": allowed,
        "owner": OWNER,
        "running": bool(_state["running"]),
        "progress": _state["progress"],
        "error": _state["error"],
        "last_sync": last_sync_time(),
        "daily": True,
        "repos": repo_list() if allowed else [],
    }


class SyncBody(BaseModel):
    repos: Optional[list[str]] = None  # full names (owner/name) to check; none = all


@router.post("/v1/repos/sync")
def sync(body: Optional[SyncBody] = None, user: User = Depends(verify_token)) -> dict:
    """Check GitHub and pull what changed: every repo, or just the ones named in {"repos": [...]}."""
    _need_allowed(user)
    if _token() is None:
        raise HTTPException(503, "GitHub is not set up on the Pi yet")
    only = {n for n in body.repos if isinstance(n, str)} if body and body.repos is not None else None
    if only is not None and not only:
        return {"started": False, "running": False}
    started = start_sync(only)
    return {"started": started, "running": True}


@router.post("/v1/repos/search")
def search_route(body: SearchBody, user: User = Depends(verify_token)) -> dict:
    _need_allowed(user)
    return {"results": search(body.query, body.k)}
