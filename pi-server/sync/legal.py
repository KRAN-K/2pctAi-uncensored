"""Public Privacy Policy and Terms pages (no login). Google needs these links
to publish the sign-in screen. Served at /privacy and /terms."""
import html
import os

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

router = APIRouter()

UPDATED = "December 16, 2026"


def contact_html() -> str:
    """The contact address comes from the CONTACT_EMAIL setting on the server,
    so the public repository does not carry a personal address."""
    addr = os.environ.get("CONTACT_EMAIL", "").strip()
    if not addr or "@" not in addr:
        return "the contact address on the 2%Ai home page"
    safe = html.escape(addr, quote=True)
    return f'<a href="mailto:{safe}">{safe}</a>'

_STYLE = """
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:720px;margin:0 auto;padding:24px 18px 60px;line-height:1.6;color:#1a1a1a;background:#fff}
h1{font-size:1.7rem;margin-bottom:.2em} h2{font-size:1.15rem;margin-top:1.8em}
a{color:#b3261e} .small{color:#555;font-size:.9rem}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}.small{color:#aaa}a{color:#ff8a80}}
"""


def _page(title: str, body: str) -> str:
    return (
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
        f"<title>{title} - 2%Ai</title><style>{_STYLE}</style></head><body>"
        f"<h1>{title}</h1><p class=\"small\">2%Ai &middot; Last updated {UPDATED} &middot; "
        "<a href=\"/privacy\">Privacy</a> &middot; <a href=\"/terms\">Terms</a> &middot; "
        "<a href=\"https://2pct.app/\">Home</a></p>"
        f"{body}</body></html>"
    )


def build_privacy() -> str:
    return _page("Privacy Policy", f"""
<p>2%Ai is a small personal and family project run by Doug White. It is not a company.
This page says what information 2%Ai keeps and what it does with it.</p>

<h2>What we collect</h2>
<ul>
<li><b>When you sign in with Google:</b> your Google account email address and your Google account ID. We
use them only to check that you are on the approved list and to keep your own data separate from other people's.
We do not receive your Google password.</li>
<li><b>When sync is on:</b> the chats, projects and a short list of settings that you choose to sync across your
devices. Passwords, API keys and access tokens are never synced.</li>
<li><b>When you use a Home AI access code:</b> only a one-way scrambled version (a hash) of the code and a
name for it. No personal details are needed.</li>
</ul>

<h2>How your messages are handled</h2>
<p>Messages you send to the Home AI are answered by an AI model running on a computer in the operator's home.
They are not sent to OpenAI, Google, Anthropic or any other AI company. The server does not save the text of
those messages. If you turn on sync, your chats are saved so they can appear on your other devices.</p>
<p>If you use the free web search feature, the words you search for are sent to the DuckDuckGo search
engine to get results.</p>

<h2>Where it is stored</h2>
<p>On a hard drive at the operator's home. It is not sold, not rented and not used for advertising.
It is shared with no one, except when the law requires it.</p>

<h2>Google user data</h2>
<p>2%Ai asks Google only for your basic profile and email address, to sign you in. Our use of that
information follows the
<a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data
Policy</a>, including its Limited Use requirements. We do not use it for advertising and we do not transfer it to others.</p>

<h2>Keeping and deleting your data</h2>
<p>You can ask to see or delete your account and everything synced to it at any time by emailing
{contact_html()}. Deletion is done within 30 days. Removing the app from your device does
not delete what is stored on the server.</p>

<h2>Children</h2>
<p>2%Ai is not meant for children under 13.</p>

<h2>Changes</h2>
<p>If this policy changes, the date at the top changes too.</p>

<h2>Contact</h2>
<p>{contact_html()}</p>
""")


def build_terms() -> str:
    return _page("Terms of Service", f"""
<p>2%Ai is a small personal and family project run by Doug White. By signing in or using it you agree to these terms.</p>

<h2>Who can use it</h2>
<p>2%Ai is by invitation. Access is limited to people on the approved list or holding an access code that
the operator gave them. Access can be paused or removed at any time.</p>

<h2>Your responsibility</h2>
<p>The AI models in 2%Ai are not filtered. What you ask and what you do with the answers is your responsibility. You
agree to use it lawfully, and not to use it to harm, harass or deceive other people, to make malware, or to attack
this server or anyone else's. Do not share your access code.</p>

<h2>AI answers can be wrong</h2>
<p>AI answers may be incorrect, out of date or unsuitable. Check anything important yourself. 2%Ai gives no legal,
medical, financial or other professional advice.</p>

<h2>Your content</h2>
<p>Your chats and projects stay yours. You allow 2%Ai to store and process them only so the service can work
for you, as described in the <a href="/privacy">Privacy Policy</a>.</p>

<h2>Availability</h2>
<p>2%Ai runs on a home computer. It can be slow, go offline, change or be shut down at any time without notice.
Keep your own copies of anything that matters.</p>

<h2>No warranty</h2>
<p>2%Ai is provided "as is", without promises of any kind. To the extent the law allows, the operator is not
responsible for losses that come from using it.</p>

<h2>Open source</h2>
<p>The 2%Ai app is built on the open source project Locally Uncensored (AGPL-3.0). Its own license applies to that code.</p>

<h2>Changes</h2>
<p>These terms may change. The date at the top shows the latest version. Using 2%Ai after a change means you accept it.</p>

<h2>Contact</h2>
<p>{contact_html()}</p>
""")


@router.get("/privacy", response_class=HTMLResponse, include_in_schema=False)
def privacy() -> HTMLResponse:
    return HTMLResponse(build_privacy())


@router.get("/terms", response_class=HTMLResponse, include_in_schema=False)
def terms() -> HTMLResponse:
    return HTMLResponse(build_terms())
