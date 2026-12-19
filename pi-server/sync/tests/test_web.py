import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import web
from auth import User, verify_access
from store import Store

PAGE = "<html><head><title>Hello</title><style>x{}</style></head><body><nav>menu</nav><h1>Door codes</h1><p>Use the <b>red</b> key.</p><script>evil()</script></body></html>"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    app_module.app.dependency_overrides[verify_access] = lambda: User("u1", "doug@example.com")
    monkeypatch.setattr(web, "_resolve", lambda host: ["10.0.0.5"] if host == "intranet.local" else ["93.184.216.34"])
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()


def use(monkeypatch, handler):
    monkeypatch.setattr(web, "_client_factory", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def test_reads_a_page_as_text(client, monkeypatch):
    use(monkeypatch, lambda r: httpx.Response(200, text=PAGE, headers={"content-type": "text/html"}))
    j = client.get("/v1/web/fetch", params={"url": "https://example.com/a"}).json()
    assert j["title"] == "Hello" and "Door codes" in j["text"] and "red key" in j["text"]
    assert "evil" not in j["text"] and "menu" not in j["text"]


@pytest.mark.parametrize("url", ["http://localhost/x", "http://127.0.0.1/", "http://intranet.local/a", "file:///etc/passwd", "ftp://example.com/a", "https://user:pw@example.com/a", "https://example.com:22/a"])
def test_closed_addresses(client, monkeypatch, url):
    use(monkeypatch, lambda r: httpx.Response(200, text="no"))
    monkeypatch.setattr(web, "_resolve", lambda host: ["127.0.0.1"] if host in ("localhost", "127.0.0.1") else (["10.0.0.5"] if host == "intranet.local" else ["93.184.216.34"]))
    assert client.get("/v1/web/fetch", params={"url": url + ("" if len(url) >= 8 else "xxxx")}).status_code in (400, 403)


def test_redirect_into_the_home_network_is_refused(client, monkeypatch):
    def h(r):
        if r.url.host == "example.com":
            return httpx.Response(302, headers={"location": "http://intranet.local/secret"})
        return httpx.Response(200, text="SECRET")

    use(monkeypatch, h)
    r = client.get("/v1/web/fetch", params={"url": "https://example.com/a"})
    assert r.status_code == 403 and "SECRET" not in r.text


def test_files_are_not_pages(client, monkeypatch):
    use(monkeypatch, lambda r: httpx.Response(200, content=b"\x00\x01", headers={"content-type": "application/zip"}))
    assert client.get("/v1/web/fetch", params={"url": "https://example.com/a.zip"}).status_code == 415
