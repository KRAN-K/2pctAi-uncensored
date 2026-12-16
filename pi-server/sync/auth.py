"""Who is calling: check the Google sign-in token and the approved list."""
import hashlib
import hmac
import os
import time
from typing import Optional

from fastapi import Header, HTTPException

from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from store import SESSION_PREFIX

_request = google_requests.Request()
_allow_cache: dict = {"mtime": None, "emails": set()}


def audiences() -> list[str]:
    """Google client IDs this server accepts tokens for (desktop, web, android)."""
    return [a.strip() for a in os.environ.get("GOOGLE_CLIENT_IDS", "").split(",") if a.strip()]


def allowed_emails() -> set[str]:
    """Approved accounts: ALLOWED_EMAILS (comma list) plus the lines of the
    file named by ALLOWED_EMAILS_FILE, re-read when the file changes, so adding
    a family member needs no restart."""
    emails = {e.strip().lower() for e in os.environ.get("ALLOWED_EMAILS", "").split(",") if e.strip()}
    path = os.environ.get("ALLOWED_EMAILS_FILE", "")
    if path and os.path.exists(path):
        mtime = os.path.getmtime(path)
        if _allow_cache["mtime"] != mtime:
            with open(path, encoding="utf-8") as fh:
                lines = [ln.split("#", 1)[0].strip().lower() for ln in fh]
            _allow_cache.update(mtime=mtime, emails={ln for ln in lines if ln})
        emails |= _allow_cache["emails"]
    return emails


class User:
    def __init__(self, sub: str, email: str):
        self.sub = sub
        self.email = email


_session_lookup = None


def set_session_lookup(fn) -> None:
    """app.py hands in `token -> (user id, email) or None` (kept in the sync DB)."""
    global _session_lookup
    _session_lookup = fn


def verify_session(token: str) -> User:
    found = _session_lookup(token) if _session_lookup else None
    if not found:
        raise HTTPException(401, "sign in again")
    sub, email = found
    # Taking someone off the approved list ends their sessions too.
    if email not in allowed_emails():
        raise HTTPException(403, "this account is not approved")
    return User(sub=sub, email=email)


def verify_token(authorization: Optional[str] = Header(default=None)) -> User:
    """FastAPI dependency. Tests replace it through dependency_overrides."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "sign in required")
    token = authorization[7:].strip()
    if token.startswith(SESSION_PREFIX):
        return verify_session(token)
    return verify_google_token(token)


def verify_google_token(token: str) -> User:
    """Check a Google ID token and the approved list."""
    aud = audiences()
    if not aud:
        raise HTTPException(503, "server has no GOOGLE_CLIENT_IDS set")
    try:
        claims = id_token.verify_oauth2_token(token, _request, audience=None)
    except Exception:
        raise HTTPException(401, "bad sign-in token")
    if claims.get("aud") not in aud:
        raise HTTPException(401, "token is for another app")
    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise HTTPException(401, "bad issuer")
    if int(claims.get("exp", 0)) < time.time():
        raise HTTPException(401, "token expired")
    email = str(claims.get("email", "")).lower()
    if not claims.get("email_verified") or not email:
        raise HTTPException(403, "Google account email is not verified")
    if email not in allowed_emails():
        raise HTTPException(403, "this account is not approved")
    return User(sub=str(claims["sub"]), email=email)


_codes_cache: dict = {"mtime": None, "codes": {}}


def access_codes() -> dict:
    """Home AI access codes, one per person: lines of `name:sha256-of-the-code`
    in the file named by ACCESS_CODES_FILE, re-read when the file changes. Only
    the hash is stored, so the file alone cannot be used to get in."""
    path = os.environ.get("ACCESS_CODES_FILE", "")
    if not path or not os.path.exists(path):
        return {}
    mtime = os.path.getmtime(path)
    if _codes_cache["mtime"] != mtime:
        codes = {}
        with open(path, encoding="utf-8") as fh:
            for ln in fh:
                ln = ln.split("#", 1)[0].strip()
                if ":" not in ln:
                    continue
                name, digest = ln.split(":", 1)
                name, digest = name.strip().lower(), digest.strip().lower()
                if name and len(digest) == 64:
                    codes[name] = digest
        _codes_cache.update(mtime=mtime, codes=codes)
    return _codes_cache["codes"]


def verify_access(authorization: Optional[str] = Header(default=None)) -> User:
    """For the Home AI routes: an access code (a hex string, no dots) or a
    Google sign-in token. Sync keeps using verify_token only."""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if token and "." not in token and not token.startswith(SESSION_PREFIX):
            digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
            for name, want in access_codes().items():
                if hmac.compare_digest(digest, want):
                    return User(sub=f"code:{name}", email=f"{name}@access-code")
            raise HTTPException(401, "bad access code")
    return verify_token(authorization)
