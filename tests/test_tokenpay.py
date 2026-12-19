"""TokenDance 凭据、OAuth 和支付状态写入本机 SQLite；DPAPI 通过可替换边界隔离。"""

import asyncio
import base64
import json
import sqlite3
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from qianle_app import tokenpay
from qianle_app.workbench import app


client = TestClient(app)


@pytest.fixture
def local_db(tmp_path, monkeypatch):
    db_path = tmp_path / "jobs.sqlite"
    monkeypatch.setattr(tokenpay, "database_path", lambda: db_path)
    monkeypatch.setattr(tokenpay, "_protect_secret", lambda value: b"protected:" + base64.b64encode(value.encode()))
    monkeypatch.setattr(tokenpay, "_unprotect_secret", lambda value: base64.b64decode(value.removeprefix(b"protected:")).decode())
    monkeypatch.setattr(tokenpay, "settings", lambda: SimpleNamespace(
        tokenpay_test_mode=False,
    tokenpay_app_url="https://tokendance.space/apps/01MA6J915H9HWM9YW4H4ZYY2F3",
        tokenpay_base_url="https://tokendance.space",
        tokenpay_gateway_url="https://tokendance.space/gateway/v1",
        tokenpay_key_name="签了吗",
        tokenpay_callback_url="http://127.0.0.1:8310/tokenpay/oauth/callback",
        tokenpay_frontend_path="/app/sign-demo-white-v2.html",
        tokenpay_api_key="",
        tokenpay_model="deepseek-v4.1-flash-1214",
        tokenpay_vision_model="deepseek-v4.1-flash-1214",
        workbench_api_key="",
    ))
    return db_path


def test_oauth_credential_is_encrypted_and_app_url_cannot_be_changed(local_db):
    tokenpay._save_credential("sk-sensitive-value", "app://qianle-rental-review")

    with sqlite3.connect(local_db) as db:
        row = db.execute("select api_key_ciphertext, app_url from tokenpay_credentials where id = 1").fetchone()

    assert row[0] == b"protected:" + base64.b64encode(b"sk-sensitive-value")
    assert b"sk-sensitive-value" not in row[0]
    assert row[1] == "app://qianle-rental-review"
    assert tokenpay.current_credentials() == {
        "key": "sk-sensitive-value",
        "app_url": "app://qianle-rental-review",
        "key_hint": "••••alue",
    }


def test_oauth_state_and_payment_session_survive_store_reopen(local_db):
    tokenpay._save_oauth_state("state-one", "verifier-one", "app://qianle-rental-review", 4_000_000_000)
    tokenpay._save_payment_session("session-one", "https://tokendance.space/portal/api/v1/payment/sessions/session-one", 10, 4_000_000_000)

    assert tokenpay._load_oauth_state("state-one")["verifier"] == "verifier-one"
    assert tokenpay._load_payment_session("session-one")["status_url"].endswith("/session-one")
    assert tokenpay._load_oauth_state("state-one") is None


def test_bound_app_url_cannot_change_on_reauthorization(local_db):
    tokenpay._save_credential("sk-first-key", "app://qianle-rental-review")

    with pytest.raises(ValueError, match="不可变更"):
        tokenpay._save_credential("sk-next-key", "app://other-application")


def test_disconnect_forgets_old_key_and_next_oauth_uses_current_app_url(local_db, monkeypatch):
    app_url = "app://already-bound"
    tokenpay._save_credential("sk-first-key", app_url)
    # A configured fallback must not silently reconnect after explicit disconnect.
    config = tokenpay.settings()
    config.tokenpay_api_key = "sk-configured-fallback"
    monkeypatch.setattr(tokenpay, "settings", lambda: config)
    tokenpay._save_oauth_state("old-state", "verifier", app_url, 4_000_000_000)
    tokenpay._save_payment_session("old-payment", "https://tokendance.space/portal/api/v1/payment/sessions/old-payment", 10, 4_000_000_000)

    assert client.post("/tokenpay/disconnect", headers={"Origin": "https://other.invalid"}, json={}).status_code == 403
    assert client.post("/tokenpay/disconnect", headers={"Origin": "http://testserver"}, json={}).status_code == 200
    status = client.get("/tokenpay/status").json()
    assert not status["connected"] and not status["key_hint"]
    configured_app_url = tokenpay.tokenpay_app_url()
    assert status["app_url"] == configured_app_url
    assert status["bound_app_url"] == configured_app_url
    assert status["needs_reauthorization"] is False
    assert client.get("/tokenpay/balance").status_code == 401
    assert tokenpay._load_oauth_state("old-state") is None
    oauth = client.get("/tokenpay/oauth/start").json()
    assert oauth["app_url"] == configured_app_url
    tokenpay._save_credential("sk-new-key", configured_app_url)
    status = client.get("/tokenpay/status").json()
    assert status["connected"] and status["bound_app_url"] == configured_app_url
    assert client.get("/tokenpay/payment/sessions").json()["sessions"] == []


@pytest.mark.parametrize("origin", ["http://localhost:8317", "http://127.0.0.1:8317"])
def test_disconnect_accepts_local_workbench_on_another_port(local_db, origin):
    tokenpay._save_credential("sk-test", "app://qianle-rental-review")
    response = client.post("/tokenpay/disconnect", headers={"Origin": origin}, json={})
    assert response.status_code == 200
    assert client.get("/tokenpay/status").json()["connected"] is False


def test_disconnect_requires_local_confirmation_for_opaque_pages(local_db):
    tokenpay._save_credential("sk-test", "app://qianle-rental-review")
    assert client.post("/tokenpay/disconnect", headers={"Origin": "null"}, json={}).status_code == 403
    page = client.get("/tokenpay/disconnect/confirm")
    assert page.status_code == 200
    assert "frame-ancestors 'none'" in page.headers["Content-Security-Policy"]
    assert client.get("/tokenpay/status").json()["connected"] is True


def test_disconnect_rejects_cross_origin_form_posts(local_db):
    tokenpay._save_credential("sk-test", "app://qianle-rental-review")
    response = client.post("/tokenpay/disconnect", headers={"Origin": "http://localhost:8317"}, data={"confirm": "yes"})
    assert response.status_code == 415
    assert client.get("/tokenpay/status").json()["connected"] is True


@pytest.mark.parametrize("recovers", [True, False])
def test_balance_retries_one_transient_timeout(local_db, monkeypatch, recovers):
    tokenpay._save_credential("sk-test", "app://qianle-rental-review")
    calls = []

    def request(req):
        calls.append(req.method)
        if len(calls) == 1 or not recovers:
            raise httpx.ReadTimeout("temporary timeout")
        return httpx.Response(200, json={"balance": {"balance": 940000}})

    transport = httpx.MockTransport(request)
    client_type = httpx.AsyncClient
    monkeypatch.setattr(tokenpay.httpx, "AsyncClient", lambda **kwargs: client_type(transport=transport, **kwargs))
    response = client.get("/tokenpay/balance")
    assert calls == ["GET", "GET"]
    assert response.status_code == (200 if recovers else 504)
    if recovers:
        assert response.json()["balance"] == 940000


def test_oauth_popup_callback_notifies_opener_and_closes(local_db, monkeypatch):
    tokenpay._save_credential("sk-test", "app://qianle-rental-review")
    tokenpay._save_oauth_state("state-value", "v" * 48, "app://qianle-rental-review", 4_000_000_000)

    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, **kwargs):
            return httpx.Response(200, json={"key": "sk-oauth-result"}, request=httpx.Request("POST", url))

    monkeypatch.setattr(tokenpay.httpx, "AsyncClient", lambda **kwargs: Client())
    response = client.get("/tokenpay/oauth/callback", params={"code": "authorization-code", "state": "state-value"}, follow_redirects=False)

    assert response.status_code == 200
    assert "window.opener" in response.text
    assert "postMessage" in response.text
    assert "window.close()" in response.text
    assert "authorization-code" not in response.text
    assert "sk-oauth-result" not in response.text


def test_oauth_callback_replaces_a_key_bound_to_the_previous_app_url(local_db, monkeypatch):
    previous_app_url = "app://qianle-rental-review"
    app_url = tokenpay.settings().tokenpay_app_url
    tokenpay._save_credential("sk-old-key", previous_app_url)
    tokenpay._save_oauth_state("state-migrate", "v" * 48, app_url, 4_000_000_000)
    tokenpay._save_payment_session("old-pending-payment", "https://tokendance.space/portal/api/v1/payment/sessions/old-pending-payment", 10, 4_000_000_000)

    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, **kwargs):
            return httpx.Response(200, json={"key": "sk-new-key"}, request=httpx.Request("POST", url))

    monkeypatch.setattr(tokenpay.httpx, "AsyncClient", lambda **kwargs: Client())
    response = client.get("/tokenpay/oauth/callback", params={"code": "new-code", "state": "state-migrate"})

    assert response.status_code == 200
    assert tokenpay.current_credentials()["key"] == "sk-new-key"
    assert tokenpay.current_credentials()["app_url"] == app_url
    status = client.get("/tokenpay/status").json()
    assert status["needs_reauthorization"] is False
    assert client.get("/tokenpay/payment/sessions/old-pending-payment").status_code == 404


def test_profit_share_pricing_uses_wallet_key_without_app_pricing_headers(local_db, monkeypatch):
    app_url = tokenpay.settings().tokenpay_app_url
    tokenpay._save_credential("sk-pricing-key", app_url)
    captured = []
    original_client = httpx.AsyncClient

    def request(req):
        captured.append(req)
        return httpx.Response(200, text="# 签了吗实时分润价目\n\n平台价格。", headers={"content-type": "text/markdown"})

    monkeypatch.setattr(tokenpay.httpx, "AsyncClient", lambda **kwargs: original_client(transport=httpx.MockTransport(request), **kwargs))

    response = client.get("/tokenpay/profit-share/pricing")

    assert response.status_code == 200
    assert response.json()["markdown"] == "# 签了吗实时分润价目\n\n平台价格。"
    assert captured[0].url.path == "/portal/api/v1/applications/01MA6J915H9HWM9YW4H4ZYY2F3/profit-share/pricing"
    assert captured[0].headers["Authorization"] == "Bearer sk-pricing-key"
    assert "X-App-URL" not in captured[0].headers
    assert not any("pricing" in name.lower() for name in captured[0].headers)


def test_test_mode_disabled_by_default(local_db, monkeypatch):
    monkeypatch.delenv("TOKENPAY_TEST_MODE", raising=False)

    response = client.get("/tokenpay/test-mode")

    assert response.status_code == 200
    assert response.json() == {"enabled": False}


def test_test_mode_enabled_only_with_explicit_local_configuration(local_db, monkeypatch):
    monkeypatch.setenv("TOKENPAY_TEST_MODE", "true")
    from qianle_app.config import settings as app_settings
    app_settings.cache_clear()

    response = client.get("/tokenpay/test-mode")

    assert response.status_code == 200
    assert response.json()["enabled"] is True
    app_settings.cache_clear()


@pytest.mark.parametrize("status", ["failed", "expired"])
def test_unsuccessful_simulated_payment_never_releases_the_request(local_db, monkeypatch, status):
    monkeypatch.setenv("TOKENPAY_TEST_MODE", "true")
    session_id = client.post("/tokenpay/test/insufficient-balance").json()["id"]
    flow = f"/tokenpay/test/sessions/{session_id}"

    assert client.post(flow + "/chat", json={}).status_code == 402
    assert client.post(flow + "/payment-status", json={"status": status}).json() == {"status": status}
    assert client.post(flow + "/payment-status", json={"status": "paid"}).status_code == 409
    assert client.post(flow + "/chat", json={}).status_code == 409



def test_oauth_start_writes_verifier_to_sqlite_not_process_memory(local_db):
    response = client.get("/tokenpay/oauth/start")

    assert response.status_code == 200
    callback_url = parse_qs(urlparse(response.json()["auth_url"]).query)["callback_url"][0]
    state = parse_qs(urlparse(callback_url).query)["state"][0]
    with sqlite3.connect(local_db) as db:
        stored = db.execute("select code_verifier_ciphertext, app_url from tokenpay_oauth_states where state = ?", (state,)).fetchone()

    auth_query = parse_qs(urlparse(response.json()["auth_url"]).query)
    assert auth_query["app_url"] == [tokenpay.TOKENPAY_APPLICATION_URL]
    assert auth_query["key_name"] == ["签了吗"]
    assert stored and len(tokenpay._unprotect_secret(stored[0])) >= 43
    assert stored[1] == tokenpay.settings().tokenpay_app_url
    assert tokenpay._unprotect_secret(stored[0]) not in response.json()["auth_url"]


def test_payment_creation_persists_session_status_url(local_db, monkeypatch):
    tokenpay._save_credential("sk-test", "app://qianle-rental-review")

    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def request(self, method, url, **kwargs):
            return httpx.Response(201, json={"session": {
                "id": "session-persisted", "amount": 10, "status": "pending",
                "payment_url": "https://pay.example/session", "status_url": "https://tokendance.space/portal/api/v1/payment/sessions/session-persisted",
                "expired_at": 4_000_000_000, "created_at": 1,
            }}, request=httpx.Request(method, url))

    monkeypatch.setattr(tokenpay.httpx, "AsyncClient", lambda **kwargs: Client())
    response = client.post("/tokenpay/payment/sessions", json={"amount": 10})

    assert response.status_code == 200, response.text
    with sqlite3.connect(local_db) as db:
        saved = db.execute("select status_url, amount from tokenpay_payment_sessions where id = ?", ("session-persisted",)).fetchone()
    assert saved == ("https://tokendance.space/portal/api/v1/payment/sessions/session-persisted", 10)


def test_payment_status_uses_persisted_session_after_process_restart(local_db, monkeypatch):
    tokenpay._save_credential("sk-test", "app://qianle-rental-review")
    tokenpay._save_payment_session(
        "session-after-restart",
        "https://tokendance.space/portal/api/v1/payment/sessions/session-after-restart",
        10,
        4_000_000_000,
    )
    monkeypatch.setattr(tokenpay, "_payment_sessions", {}, raising=False)

    async def request(method, url, key, **kwargs):
        assert url.endswith("/session-after-restart")
        assert key == "sk-test"
        return httpx.Response(200, json={"status": "paid", "paid_at": "2026-12-19T09:00:00Z"})

    monkeypatch.setattr(tokenpay, "_official_request", request)
    response = client.get("/tokenpay/payment/sessions/session-after-restart")

    assert response.status_code == 200, response.text
    assert response.json()["status"] == "paid"


def test_pending_payment_session_list_is_restored_from_database(local_db):
    tokenpay._save_payment_session("session-pending", "https://tokendance.space/portal/api/v1/payment/sessions/session-pending", 30, 4_000_000_000, "https://pay.example/session", "alipays://example")

    response = client.get("/tokenpay/payment/sessions")

    assert response.status_code == 200
    assert response.json()["sessions"] == [{
        "id": "session-pending", "amount": 30, "expired_at": 4_000_000_000,
        "payment_url": "https://pay.example/session", "alipay_url": "alipays://example",
    }]


def test_old_plaintext_credential_is_migrated_to_encrypted_database(local_db, tmp_path, monkeypatch):
    old_path = tmp_path / ".tokenpay.json"
    old_path.write_text(json.dumps({"key": "sk-legacy-file", "app_url": "app://qianle-rental-review"}), encoding="utf-8")
    monkeypatch.setattr(tokenpay, "legacy_credential_path", lambda: old_path)

    credential = tokenpay.current_credentials()

    assert credential["key"] == "sk-legacy-file"
    assert not old_path.exists()
    with sqlite3.connect(local_db) as db:
        encrypted = db.execute("select api_key_ciphertext from tokenpay_credentials where id = 1").fetchone()[0]
    assert encrypted == b"protected:" + base64.b64encode(b"sk-legacy-file")


def test_legacy_credential_file_is_kept_if_encryption_fails(local_db, tmp_path, monkeypatch):
    old_path = tmp_path / ".tokenpay.json"
    old_path.write_text(json.dumps({"key": "sk-legacy-file", "app_url": "app://qianle-rental-review"}), encoding="utf-8")
    monkeypatch.setattr(tokenpay, "legacy_credential_path", lambda: old_path)
    monkeypatch.setattr(tokenpay, "_protect_secret", lambda value: (_ for _ in ()).throw(RuntimeError("DPAPI unavailable")))

    assert tokenpay.current_credentials() is None
    assert old_path.exists()


def test_legacy_credential_file_is_kept_if_database_encryption_fails(local_db, tmp_path, monkeypatch):
    old_path = tmp_path / ".tokenpay.json"
    old_path.write_text(json.dumps({"key": "sk-legacy-file", "app_url": "app://qianle-rental-review"}), encoding="utf-8")
    monkeypatch.setattr(tokenpay, "legacy_credential_path", lambda: old_path)
    monkeypatch.setattr(tokenpay, "_protect_secret", lambda value: (_ for _ in ()).throw(RuntimeError("DPAPI unavailable")))

    credential = tokenpay.current_credentials()

    assert credential is None
    assert old_path.exists()
