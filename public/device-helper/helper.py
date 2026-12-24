#!/usr/bin/env python3
"""2%Ai Device Helper: lets the 2%Ai chat in a browser on THIS computer read the computer's files
and, when the app has asked you first, create files and folders and run commands.

- Listens on 127.0.0.1 only. Nothing else on the network can reach it.
- Needs the secret token (a file only you can read) on every request.
- Only the website origins you list (default https://2pct.app) may call it from a browser.
- Runs as the user who started it, never as root: the computer's own file permissions still apply.
- Every change and every command is written to an audit log.
Standard library only.
"""
import argparse
import hmac
import json
import os
import re
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_PORT = 8799
DEFAULT_ORIGINS = ["https://2pct.app", "http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"]  # the website and the 2%Ai desktop app
MAX_READ = 400_000        # bytes returned for one read
MAX_LIST = 500            # entries returned for one listing
MAX_SEARCH_FILES = 5000
MAX_SEARCH_FILE_SIZE = 1_000_000
MAX_OUTPUT = 100_000      # bytes of command output returned
MAX_BODY = 5_000_000
MAX_TIMEOUT = 900

CONFIG = {"token": "", "origins": list(DEFAULT_ORIGINS), "port": DEFAULT_PORT, "audit": ""}


def audit(line: str) -> None:
    path = CONFIG.get("audit")
    if not path:
        return
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + line.replace("\n", "\\n")[:2000] + "\n")
    except OSError:
        pass


def resolve(p) -> str:
    if not isinstance(p, str) or not p.strip():
        raise ValueError("path is required")
    return os.path.abspath(os.path.expanduser(p.strip()))


def looks_binary(chunk: bytes) -> bool:
    return b"\x00" in chunk


def do_read(b: dict) -> dict:
    path = resolve(b.get("path"))
    if os.path.isdir(path):
        raise ValueError(f"{path} is a folder; list it instead")
    size = os.path.getsize(path)
    with open(path, "rb") as f:
        raw = f.read(MAX_READ + 1)
    if looks_binary(raw[:8192]):
        return {"path": path, "encoding": "binary", "bytes": size, "content": ""}
    truncated = len(raw) > MAX_READ
    text = raw[:MAX_READ].decode("utf-8", errors="replace")
    lines = text.split("\n")
    offset = max(1, int(b.get("offset") or 1))
    limit = int(b.get("limit") or 0)
    total = len(lines)
    if offset > 1 or limit:
        end = offset - 1 + limit if limit else total
        text = "\n".join(lines[offset - 1:end])
    return {"path": path, "encoding": "utf8", "bytes": size, "truncated": truncated, "totalLines": total, "content": text}


def do_list(b: dict) -> dict:
    root = resolve(b.get("path"))
    recursive = bool(b.get("recursive"))
    pattern = b.get("pattern") or None
    out, depth0 = [], root.rstrip(os.sep).count(os.sep)
    import fnmatch

    def entry(full: str, name: str) -> dict:
        try:
            st = os.lstat(full)
            return {"name": name, "isDir": os.path.isdir(full), "size": st.st_size, "path": full}
        except OSError:
            return {"name": name, "isDir": False, "size": 0, "path": full}

    if not recursive:
        for name in sorted(os.listdir(root)):
            if pattern and not fnmatch.fnmatch(name, pattern):
                continue
            out.append(entry(os.path.join(root, name), name))
            if len(out) >= MAX_LIST:
                break
    else:
        for dirpath, dirnames, files in os.walk(root):
            if dirpath.count(os.sep) - depth0 >= 6:
                dirnames[:] = []
            dirnames.sort()
            for name in sorted(dirnames) + sorted(files):
                if pattern and not fnmatch.fnmatch(name, pattern):
                    continue
                out.append(entry(os.path.join(dirpath, name), os.path.relpath(os.path.join(dirpath, name), root)))
                if len(out) >= MAX_LIST:
                    return {"path": root, "entries": out, "truncated": True}
    return {"path": root, "entries": out, "truncated": False}


def do_search(b: dict) -> dict:
    root = resolve(b.get("path"))
    rx = re.compile(str(b.get("pattern") or ""))
    max_results = int(b.get("max_results") or 50)
    results, seen = [], 0
    for dirpath, dirnames, files in os.walk(root):
        for name in files:
            seen += 1
            if seen > MAX_SEARCH_FILES or len(results) >= max_results:
                return {"results": results, "truncated": True}
            full = os.path.join(dirpath, name)
            try:
                if os.path.getsize(full) > MAX_SEARCH_FILE_SIZE:
                    continue
                with open(full, "rb") as f:
                    raw = f.read()
                if looks_binary(raw[:8192]):
                    continue
                hits = []
                for i, line in enumerate(raw.decode("utf-8", errors="replace").split("\n"), 1):
                    if rx.search(line):
                        hits.append({"line": i, "text": line[:300]})
                        if len(hits) >= 5:
                            break
                if hits:
                    results.append({"file": full, "matches": hits})
            except OSError:
                continue
    return {"results": results, "truncated": False}


def do_write(b: dict) -> dict:
    path = resolve(b.get("path"))
    content = b.get("content")
    if not isinstance(content, str):
        raise ValueError("content must be text")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    existed = os.path.exists(path)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)
    audit(f"WRITE {path} ({len(content)} chars, {'replaced' if existed else 'new'})")
    return {"path": path, "bytes": len(content.encode("utf-8")), "created": not existed}


def do_mkdir(b: dict) -> dict:
    path = resolve(b.get("path"))
    os.makedirs(path, exist_ok=True)
    audit(f"MKDIR {path}")
    return {"path": path}


IS_WINDOWS = os.name == "nt"
# Commands run in the shell people use on this system: PowerShell on Windows, bash elsewhere.
SHELL = ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command"] if IS_WINDOWS else ["/bin/bash", "-c"]


def running_as_admin() -> bool:
    if IS_WINDOWS:
        try:
            import ctypes
            return bool(ctypes.windll.shell32.IsUserAnAdmin())
        except Exception:
            return False
    return os.geteuid() == 0


def do_run(b: dict) -> dict:
    command = b.get("command")
    if not isinstance(command, str) or not command.strip():
        raise ValueError("command is required")
    cwd = resolve(b["cwd"]) if b.get("cwd") else os.path.expanduser("~")
    timeout = max(1, min(int(b.get("timeout") or 60), MAX_TIMEOUT))
    audit(f"RUN in {cwd}: {command}")
    try:
        p = subprocess.run(SHELL + [command], cwd=cwd, input=b.get("stdin") or None, text=True,
                           capture_output=True, timeout=timeout, env={**os.environ, "TERM": "dumb"})
        code, out, err, timed_out = p.returncode, p.stdout, p.stderr, False
    except subprocess.TimeoutExpired as e:
        code, out, err, timed_out = -1, (e.stdout or ""), (e.stderr or ""), True
        out = out.decode("utf-8", "replace") if isinstance(out, bytes) else out
        err = err.decode("utf-8", "replace") if isinstance(err, bytes) else err
    return {"exitCode": code, "stdout": out[-MAX_OUTPUT:], "stderr": err[-MAX_OUTPUT:], "timedOut": timed_out, "cwd": cwd}


def do_info(_b: dict) -> dict:
    import platform
    import socket
    return {"ok": True, "host": socket.gethostname(), "user": os.environ.get("USER", ""), "home": os.path.expanduser("~"),
            "os": platform.system(), "machine": platform.machine(), "cwd": os.getcwd()}


ROUTES = {
    "/v1/info": do_info, "/v1/read": do_read, "/v1/list": do_list, "/v1/search": do_search,
    "/v1/write": do_write, "/v1/mkdir": do_mkdir, "/v1/run": do_run,
}


class Handler(BaseHTTPRequestHandler):
    server_version = "2pct-device-helper"

    def log_message(self, fmt, *args):  # quiet; the audit log covers changes
        pass

    def _origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        return origin is None or origin in CONFIG["origins"]

    def _host_ok(self) -> bool:
        host = (self.headers.get("Host") or "").lower()
        return host in (f"127.0.0.1:{CONFIG['port']}", f"localhost:{CONFIG['port']}")

    def _cors(self) -> None:
        origin = self.headers.get("Origin")
        if origin and origin in CONFIG["origins"]:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")

    def _send(self, code: int, body: dict) -> None:
        raw = json.dumps(body).encode()
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        if not (self._origin_ok() and self._host_ok()):
            return self._send(403, {"error": "not allowed"})
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _handle(self, method: str):
        if not (self._origin_ok() and self._host_ok()):
            return self._send(403, {"error": "not allowed"})
        auth = self.headers.get("Authorization", "")
        want = "Bearer " + CONFIG["token"]
        if not CONFIG["token"] or not hmac.compare_digest(auth.encode(), want.encode()):
            return self._send(401, {"error": "wrong or missing token"})
        fn = ROUTES.get(self.path.split("?")[0])
        if not fn:
            return self._send(404, {"error": "unknown request"})
        body = {}
        if method == "POST":
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY:
                return self._send(413, {"error": "too big"})
            try:
                body = json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                return self._send(400, {"error": "bad JSON"})
        try:
            self._send(200, fn(body))
        except FileNotFoundError as e:
            self._send(404, {"error": f"not found: {e.filename or ''}".strip()})
        except PermissionError as e:
            self._send(403, {"error": f"permission denied: {e.filename or ''}".strip()})
        except (ValueError, re.error, OSError) as e:
            self._send(400, {"error": str(e)})

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")


def make_server(token: str, port: int = DEFAULT_PORT, origins=None, audit_path: str = "") -> ThreadingHTTPServer:
    CONFIG.update(token=token, port=port, origins=list(origins or DEFAULT_ORIGINS), audit=audit_path)
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    CONFIG["port"] = srv.server_address[1]
    return srv


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--token-file", default=os.path.expanduser("~/.config/2pct-device/token"))
    ap.add_argument("--origin", action="append", help="website allowed to call the helper (default https://2pct.app)")
    ap.add_argument("--audit-log", default=os.path.expanduser("~/.local/share/2pct-device/audit.log"))
    a = ap.parse_args()
    if running_as_admin():
        print("Refusing to run as root or administrator. Start it as your normal user.", file=sys.stderr)
        return 2
    with open(a.token_file) as f:
        token = f.read().strip()
    if len(token) < 24:
        print("The token file is empty or too short.", file=sys.stderr)
        return 2
    srv = make_server(token, a.port, a.origin, a.audit_log)
    print(f"2%Ai Device Helper listening on 127.0.0.1:{a.port}", flush=True)
    srv.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
