"""Who is calling: check the Google sign-in token and the approved list."""
import os
import time
from typing import Optional

from fastapi import Header, HTTPException

from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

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


def verify_token(authorization: Optional[str] = Header(default=None)) -> User:
    """FastAPI dependency. Tests replace it through dependency_overrides."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "sign in required")
    token = authorization[7:].strip()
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
