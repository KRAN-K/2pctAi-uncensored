"""Sign-in for the apps: Google proves who you are once, then this server hands
the device a long-lived 2%Ai session token (kept as a hash, revocable).

Pairing flow (works the same for the desktop app and the phone, no secrets in
the apps): the app makes a random `state`, opens /signin?state=... in the
browser, you sign in with Google there, and the app picks the token up with
/v1/pair/poll. The page and the app both show a short code made from the state
so you can tell the sign-in is the one YOU started.
"""
import hashlib
import json
import os
import re
import time
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

import auth
from store import SESSION_PREFIX, Store

router = APIRouter()

SESSION_TTL = 180 * 24 * 3600
_STATE = re.compile(r"^[0-9a-f]{32,128}$")


def _store() -> Store:
    import app  # the running app owns the store (and tests swap it)
    return app.store()


def pairing_code(state: str) -> str:
    """Six characters both the app and the sign-in page show."""
    return hashlib.sha256(state.encode("utf-8")).hexdigest()[:6].upper()


def web_client_id() -> str:
    explicit = os.environ.get("GOOGLE_WEB_CLIENT_ID", "").strip()
    ids = auth.audiences()
    return explicit or (ids[0] if ids else "")


class Credential(BaseModel):
    credential: str = Field(min_length=10, max_length=4096)


class PairBody(Credential):
    state: str


def _check_state(state: str) -> str:
    if not _STATE.match(state or ""):
        raise HTTPException(400, "bad sign-in code")
    return state


@router.get("/v1/signin-config")
def signin_config() -> dict:
    """The Google web client id (public by design) so a web page can show the Google button itself."""
    return {"google_client_id": web_client_id()}


@router.post("/v1/session")
def session(body: Credential) -> dict:
    """Trade a Google sign-in for a 2%Ai session token (used by the web chat)."""
    user = auth.verify_google_token(body.credential)
    token = _store().create_session(user.sub, user.email, int(time.time()), SESSION_TTL)
    return {"token": token, "email": user.email}


@router.post("/v1/pair")
def pair(body: PairBody) -> dict:
    """Called by the sign-in page: remember who signed in for the waiting app."""
    state = _check_state(body.state)
    user = auth.verify_google_token(body.credential)
    now = int(time.time())
    try:
        _store().put_pairing(state, user.sub, user.email, now)
    except ValueError:
        raise HTTPException(429, "too many sign-ins waiting, try again in a few minutes")
    return {"ok": True, "email": user.email}


@router.get("/v1/pair/poll")
def poll(state: str = Query(...)) -> dict:
    """The app asks until the sign-in page has finished. The token comes out once."""
    now = int(time.time())
    store = _store()
    got = store.take_pairing(_check_state(state), now)
    if not got:
        return {"pending": True}
    # The token is made only now, so it never sits in the database in the clear.
    return {"token": store.create_session(got[0], got[1], now, SESSION_TTL), "email": got[1]}


@router.post("/v1/logout")
def logout(authorization: Optional[str] = Header(default=None)) -> dict:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if token.startswith(SESSION_PREFIX):
            _store().revoke_session(token)
    return {"ok": True}


_PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in - 2%Ai</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:460px;margin:0 auto;padding:32px 18px;line-height:1.5;color:#1a1a1a;background:#fff;text-align:center}
.code{font-family:ui-monospace,Consolas,monospace;font-size:2rem;letter-spacing:.2em;font-weight:700;background:#f3f3f3;border-radius:10px;padding:10px 16px;display:inline-block;margin:8px 0 18px}
#msg{margin-top:18px;min-height:1.5em} a{color:#b3261e}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}.code{background:#222}}</style></head><body>
<h1>Sign in to 2%Ai</h1>
<p>Only continue if this code matches the one shown in your 2%Ai app:</p>
<div class="code">__CODE__</div>
<div id="btn" style="display:flex;justify-content:center"></div>
<p id="msg"></p>
<p style="font-size:.85rem;color:#777"><a href="/privacy">Privacy</a> &middot; <a href="/terms">Terms</a></p>
<script src="https://accounts.google.com/gsi/client" async defer></script>
<script>
const STATE = __STATE__, CLIENT = __CLIENT__;
const msg = document.getElementById('msg');
function say(t){ msg.textContent = t; }
async function onCred(r){
  say('Checking...');
  try {
    const res = await fetch('/v1/pair', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({state: STATE, credential: r.credential})});
    const j = await res.json().catch(()=>({}));
    if (res.ok) say('Signed in as ' + j.email + '. You can close this tab and go back to the app.');
    else say(res.status === 403 ? 'This Google account is not on the approved list. Ask Doug to add it.' : 'Could not sign in: ' + (j.detail || res.status));
  } catch(e){ say('Could not reach the server. Try again.'); }
}
window.onload = function(){
  if (!window.google || !CLIENT) { say('Google sign-in did not load. Reload the page.'); return; }
  google.accounts.id.initialize({client_id: CLIENT, callback: onCred});
  google.accounts.id.renderButton(document.getElementById('btn'), {theme:'outline', size:'large', text:'signin_with'});
};
</script></body></html>"""


@router.get("/signin", response_class=HTMLResponse)
def signin_page(state: str = Query(...)) -> HTMLResponse:
    _check_state(state)
    html = (
        _PAGE.replace("__CODE__", pairing_code(state))
        .replace("__STATE__", json.dumps(state))
        .replace("__CLIENT__", json.dumps(web_client_id()))
    )
    return HTMLResponse(html, headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
