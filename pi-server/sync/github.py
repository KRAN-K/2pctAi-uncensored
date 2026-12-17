"""GitHub helper for the 2%Ai chat: read, change and build in Doug's own repos, from the Pi.

  GET  /v1/github/status   -> {"configured": true|false}
  POST /v1/github/run      -> {"action": ..., "repo": "KRAN-K/name", ...}

The GitHub token lives ONLY in a file on the Pi (GITHUB_TOKEN_FILE, mounted read-only into the
container). It is never sent to an app, never put in a reply and never logged. Only signed-in,
approved accounts (the same sign-in as sync) can call this.

What it can do is deliberately narrow: only repos of GITHUB_OWNER, no repo create or delete, no
force push, no releases. Writing a file is a normal commit on a branch. Starting a workflow only
runs a workflow the repo already has.
"""
import base64
import os
import re
from typing import Any, Callable, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import User, verify_token

router = APIRouter()

API = "https://api.github.com"
OWNER = os.environ.get("GITHUB_OWNER", "KRAN-K")
TOKEN_FILE = os.environ.get("GITHUB_TOKEN_FILE", "/config/github_token.txt")
MAX_FILE_CHARS = 200_000
MAX_WRITE_CHARS = 400_000
NAME = re.compile(r"^[A-Za-z0-9._-]{1,100}$")

# Tests replace this.
_client_factory: Callable[[], httpx.AsyncClient] = lambda: httpx.AsyncClient(timeout=httpx.Timeout(30, connect=10))


def _token() -> Optional[str]:
    try:
        with open(TOKEN_FILE, "r", encoding="utf-8") as f:
            t = f.read().strip()
        return t or None
    except OSError:
        return None


class Run(BaseModel):
    action: str
    repo: str = ""
    path: str = ""
    ref: str = ""
    branch: str = ""
    content: str = Field(default="", max_length=MAX_WRITE_CHARS)
    message: str = Field(default="", max_length=300)
    workflow: str = ""
    run_id: int = 0


def _repo(repo: str) -> str:
    owner, _, name = repo.partition("/")
    if owner.lower() != OWNER.lower() or not NAME.match(name or ""):
        raise HTTPException(403, f"only repos of {OWNER} are allowed")
    return f"{OWNER}/{name}"


def _path(p: str) -> str:
    p = p.strip("/")
    if ".." in p.split("/") or p.startswith(".git/") or p == ".git":
        raise HTTPException(400, "bad path")
    return p


@router.get("/v1/github/status")
def status(user: User = Depends(verify_token)) -> dict:
    return {"configured": _token() is not None, "owner": OWNER}


@router.post("/v1/github/run")
async def run(body: Run, user: User = Depends(verify_token)) -> Any:
    tok = _token()
    if not tok:
        raise HTTPException(503, "GitHub is not set up on the Pi yet")
    headers = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "2pctai-pi"}
    a = body.action

    async with _client_factory() as c:
        async def gh(method: str, url: str, **kw):
            try:
                r = await c.request(method, f"{API}{url}", headers=headers, **kw)
            except httpx.HTTPError:
                raise HTTPException(502, "GitHub did not answer")
            if r.status_code >= 400:
                # GitHub's own message is safe to show; the token is never in it.
                msg = ""
                try:
                    msg = r.json().get("message", "")
                except Exception:
                    pass
                raise HTTPException(r.status_code if r.status_code in (401, 403, 404, 409, 422) else 502, f"GitHub: {msg or r.status_code}")
            return r

        if a == "list_repos":
            r = await gh("GET", f"/users/{OWNER}/repos?per_page=100&sort=pushed")
            return {"repos": [{"name": x["full_name"], "default_branch": x["default_branch"], "private": x["private"]} for x in r.json()]}

        repo = _repo(body.repo)

        if a == "list_dir":
            q = f"?ref={body.ref}" if body.ref else ""
            r = await gh("GET", f"/repos/{repo}/contents/{_path(body.path)}{q}")
            j = r.json()
            if isinstance(j, dict):
                raise HTTPException(400, "that is a file, use read_file")
            return {"entries": [{"name": x["name"], "type": x["type"], "size": x.get("size", 0)} for x in j]}

        if a == "read_file":
            q = f"?ref={body.ref}" if body.ref else ""
            r = await gh("GET", f"/repos/{repo}/contents/{_path(body.path)}{q}")
            j = r.json()
            if isinstance(j, list) or j.get("type") != "file":
                raise HTTPException(400, "that is a folder, use list_dir")
            text = base64.b64decode(j.get("content", "")).decode("utf-8", errors="replace")
            return {"path": j["path"], "sha": j["sha"], "truncated": len(text) > MAX_FILE_CHARS, "content": text[:MAX_FILE_CHARS]}

        if a == "write_file":
            if not body.branch or not body.message.strip() or not body.path:
                raise HTTPException(400, "write_file needs path, branch and message")
            path = _path(body.path)
            sha = None
            r0 = None
            try:
                r0 = await c.get(f"{API}/repos/{repo}/contents/{path}?ref={body.branch}", headers=headers)
            except httpx.HTTPError:
                raise HTTPException(502, "GitHub did not answer")
            if r0.status_code == 200 and isinstance(r0.json(), dict):
                sha = r0.json().get("sha")
            elif r0.status_code != 404:
                raise HTTPException(502, "GitHub: could not check the file")
            payload = {"message": body.message, "content": base64.b64encode(body.content.encode("utf-8")).decode(), "branch": body.branch}
            if sha:
                payload["sha"] = sha
            r = await gh("PUT", f"/repos/{repo}/contents/{path}", json=payload)
            j = r.json()
            return {"ok": True, "commit": j.get("commit", {}).get("sha", ""), "created": sha is None}

        if a == "list_runs":
            wf = f"/workflows/{body.workflow}" if body.workflow else ""
            r = await gh("GET", f"/repos/{repo}/actions{wf}/runs?per_page=5")
            return {"runs": [{"id": x["id"], "name": x.get("name"), "status": x["status"], "conclusion": x["conclusion"], "sha": x["head_sha"][:7], "branch": x["head_branch"], "url": x["html_url"]} for x in r.json().get("workflow_runs", [])]}

        if a == "start_workflow":
            if not body.workflow or not body.ref:
                raise HTTPException(400, "start_workflow needs workflow (a file name) and ref (a branch)")
            await gh("POST", f"/repos/{repo}/actions/workflows/{body.workflow}/dispatches", json={"ref": body.ref})
            return {"ok": True, "started": body.workflow, "ref": body.ref}

        if a == "run_status":
            r = await gh("GET", f"/repos/{repo}/actions/runs/{int(body.run_id)}")
            x = r.json()
            return {"id": x["id"], "status": x["status"], "conclusion": x["conclusion"], "sha": x["head_sha"][:7], "url": x["html_url"]}

        if a == "run_failure":
            r = await gh("GET", f"/repos/{repo}/actions/runs/{int(body.run_id)}/jobs")
            out = []
            for job in r.json().get("jobs", []):
                steps = [s["name"] for s in job.get("steps", []) if s.get("conclusion") == "failure"]
                if job.get("conclusion") == "failure":
                    out.append({"job": job["name"], "failed_steps": steps})
            return {"failed": out}

    raise HTTPException(400, "unknown action")
