import json
import os
import sys
import threading
import urllib.error
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "..", "public", "device-helper"))
import helper  # noqa: E402

TOKEN = "t" * 40


def start(tmp_path):
    srv = helper.make_server(TOKEN, 0, ["https://2pct.app"], str(tmp_path / "audit.log"))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def call(port, path, body=None, token=TOKEN, origin="https://2pct.app", host=None, method="POST"):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method,
                                 data=json.dumps(body or {}).encode() if method == "POST" else None)
    if token is not None:
        req.add_header("Authorization", f"Bearer {token}")
    if origin:
        req.add_header("Origin", origin)
    if host:
        req.add_header("Host", host)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read()), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read()), dict(e.headers)


def test_token_origin_and_host_are_checked(tmp_path):
    srv, port = start(tmp_path)
    try:
        assert call(port, "/v1/info")[0] == 200
        assert call(port, "/v1/info", token="wrong")[0] == 401
        assert call(port, "/v1/info", token=None)[0] == 401
        assert call(port, "/v1/info", origin="https://evil.example")[0] == 403
        assert call(port, "/v1/info", host="evil.example")[0] == 403
        assert call(port, "/v1/nope")[0] == 404
    finally:
        srv.shutdown()


def test_preflight_allows_private_network_for_the_site(tmp_path):
    srv, port = start(tmp_path)
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{port}/v1/read", method="OPTIONS")
        req.add_header("Origin", "https://2pct.app")
        with urllib.request.urlopen(req) as r:
            assert r.status == 204
            assert r.headers["Access-Control-Allow-Origin"] == "https://2pct.app"
            assert r.headers["Access-Control-Allow-Private-Network"] == "true"
    finally:
        srv.shutdown()


def test_read_list_search_write_mkdir_run_and_audit(tmp_path):
    srv, port = start(tmp_path)
    try:
        d = tmp_path / "work"
        s, j, _ = call(port, "/v1/mkdir", {"path": str(d / "sub")})
        assert s == 200 and (d / "sub").is_dir()
        s, j, _ = call(port, "/v1/write", {"path": str(d / "sub" / "a.txt"), "content": "one\ntwo\nthree\n"})
        assert s == 200 and j["created"] is True
        s, j, _ = call(port, "/v1/read", {"path": str(d / "sub" / "a.txt"), "offset": 2, "limit": 1})
        assert j["content"] == "two"
        s, j, _ = call(port, "/v1/list", {"path": str(d), "recursive": True})
        assert [e["name"] for e in j["entries"]] == ["sub", os.path.join("sub", "a.txt")]
        s, j, _ = call(port, "/v1/search", {"path": str(d), "pattern": "thr.e"})
        assert j["results"][0]["matches"][0]["line"] == 3
        s, j, _ = call(port, "/v1/run", {"command": "echo hi; echo oops >&2; exit 3", "cwd": str(d)})
        assert j["exitCode"] == 3 and j["stdout"].strip() == "hi" and "oops" in j["stderr"]
        log = (tmp_path / "audit.log").read_text()
        assert "MKDIR" in log and "WRITE" in log and "RUN" in log
    finally:
        srv.shutdown()


def test_binary_missing_and_denied_files(tmp_path):
    srv, port = start(tmp_path)
    try:
        b = tmp_path / "bin.dat"
        b.write_bytes(b"\x00\x01\x02")
        assert call(port, "/v1/read", {"path": str(b)})[1]["encoding"] == "binary"
        assert call(port, "/v1/read", {"path": str(tmp_path / "missing")})[0] == 404
        assert call(port, "/v1/read", {})[0] == 400
        assert call(port, "/v1/read", {"path": str(tmp_path)})[0] == 400
    finally:
        srv.shutdown()


def test_timeout_is_reported(tmp_path):
    srv, port = start(tmp_path)
    try:
        s, j, _ = call(port, "/v1/run", {"command": "sleep 5", "timeout": 1})
        assert j["timedOut"] is True
    finally:
        srv.shutdown()
