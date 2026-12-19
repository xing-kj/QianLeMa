"""TokenDance OAuth、账户余额和 Agent 支付接口。

凭据、OAuth state 与支付会话存入工作台本机 SQLite；API Key 和 verifier 由 Windows
DPAPI 加密。浏览器只收到连接状态、脱敏 Key 尾号和支付链接。
"""

from __future__ import annotations

import base64
import ctypes
import hashlib
import json
import logging
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from .config import ROOT, TOKENPAY_APPLICATION_URL, settings

router = APIRouter(prefix="/tokenpay", tags=["TokenDance 钱包"])
TOKENPAY_HOST = "tokendance.space"
TOKENPAY_APPLICATION_ID = "01MA6J915H9HWM9YW4H4ZYY2F3"
LOCAL_WORKBENCH_ORIGIN = r"^https?://(?:localhost|127\.0\.0\.1)(?::\d+)?$"
TIMEOUT = httpx.Timeout(30.0, connect=10.0)
BALANCE_TIMEOUT = httpx.Timeout(5.0, connect=4.0)
OAUTH_TTL_SECONDS = 10 * 60
SESSION_ID_RE = re.compile(r"^[A-Za-z0-9._~-]{1,256}$")

_lock = threading.RLock()
_test_sessions: dict[str, tuple[float, str]] = {}
TEST_SESSION_SECONDS = 600

TOKENPAY_SCHEMA = """
create table if not exists tokenpay_credentials (
    id integer primary key check (id = 1),
    api_key_ciphertext blob not null,
    app_url text not null,
    created_at real not null
);
create table if not exists tokenpay_oauth_states (
    state text primary key,
    code_verifier_ciphertext blob not null,
    app_url text not null,
    expires_at real not null
);
create table if not exists tokenpay_payment_sessions (
    id text primary key,
    status_url text not null,
    amount integer not null,
    expires_at real not null,
    payment_url text not null default '',
    alipay_url text not null default '',
    status text not null default 'pending',
    created_at real not null
);
"""


class OAuthAccessLogFilter(logging.Filter):
    """Keep one-time OAuth codes out of Uvicorn access logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            return "/tokenpay/oauth/callback" not in record.getMessage()
        except Exception:
            return False


logging.getLogger("uvicorn.access").addFilter(OAuthAccessLogFilter())


class PaymentRequest(BaseModel):
    amount: int = Field(strict=True, ge=1, le=100_000)


class RedemptionRequest(BaseModel):
    code: str = Field(min_length=1, max_length=256)


class TestPaymentStatusRequest(BaseModel):
    status: str = Field(pattern="^(pending|paid|failed|expired)$")


def database_path() -> Path:
    configured = str(getattr(settings(), "database_path", "") or "").strip()
    if configured:
        return Path(configured).expanduser()
    return ROOT / "data" / "jobs.sqlite"


@contextmanager
def _database():
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.executescript(TOKENPAY_SCHEMA)
    columns = {row["name"] for row in db.execute("pragma table_info(tokenpay_payment_sessions)")}
    if "payment_url" not in columns:
        db.execute("alter table tokenpay_payment_sessions add column payment_url text not null default ''")
    if "alipay_url" not in columns:
        db.execute("alter table tokenpay_payment_sessions add column alipay_url text not null default ''")
    if "status" not in columns:
        db.execute("alter table tokenpay_payment_sessions add column status text not null default 'pending'")
    try:
        with db:
            yield db
    finally:
        db.close()


def legacy_credential_path() -> Path:
    configured = str(getattr(settings(), "tokenpay_credential_file", ".tokenpay.json") or ".tokenpay.json")
    path = Path(configured).expanduser()
    return path if path.is_absolute() else ROOT / path


def _protect_secret(value: str) -> bytes:
    """Encrypt a UTF-8 secret for the current Windows user with DPAPI."""
    if os.name != "nt":
        raise RuntimeError("Windows DPAPI is required to persist TokenDance API keys")

    class DataBlob(ctypes.Structure):
        _fields_ = [("cbData", ctypes.c_uint32), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]

    raw = value.encode("utf-8")
    source_buffer = (ctypes.c_ubyte * len(raw)).from_buffer_copy(raw)
    source = DataBlob(len(raw), source_buffer)
    output = DataBlob()
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    crypt32.CryptProtectData.argtypes = [
        ctypes.POINTER(DataBlob), ctypes.c_wchar_p, ctypes.POINTER(DataBlob), ctypes.c_void_p,
        ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(DataBlob),
    ]
    crypt32.CryptProtectData.restype = ctypes.c_int
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    if not crypt32.CryptProtectData(ctypes.byref(source), "Qianle TokenDance API Key", None, None, None, 0, ctypes.byref(output)):
        raise OSError(ctypes.get_last_error(), "DPAPI encryption failed")
    try:
        return ctypes.string_at(output.pbData, output.cbData)
    finally:
        kernel32.LocalFree(output.pbData)


def _unprotect_secret(value: bytes) -> str:
    if os.name != "nt":
        raise RuntimeError("Windows DPAPI is required to read TokenDance API keys")

    class DataBlob(ctypes.Structure):
        _fields_ = [("cbData", ctypes.c_uint32), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]

    source_buffer = (ctypes.c_ubyte * len(value)).from_buffer_copy(value)
    source = DataBlob(len(value), source_buffer)
    output = DataBlob()
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    crypt32.CryptUnprotectData.argtypes = [
        ctypes.POINTER(DataBlob), ctypes.POINTER(ctypes.c_wchar_p), ctypes.POINTER(DataBlob), ctypes.c_void_p,
        ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(DataBlob),
    ]
    crypt32.CryptUnprotectData.restype = ctypes.c_int
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    if not crypt32.CryptUnprotectData(ctypes.byref(source), None, None, None, None, 0, ctypes.byref(output)):
        raise OSError(ctypes.get_last_error(), "DPAPI decryption failed")
    try:
        return ctypes.string_at(output.pbData, output.cbData).decode("utf-8")
    finally:
        kernel32.LocalFree(output.pbData)


def _wallet_record(db: sqlite3.Connection) -> sqlite3.Row | None:
    return db.execute("select api_key_ciphertext, app_url, created_at from tokenpay_credentials where id = 1").fetchone()


def current_credentials() -> dict[str, str] | None:
    """Use the saved wallet; an explicitly disconnected wallet blocks configured fallbacks."""
    with _lock:
        with _database() as db:
            row = _wallet_record(db)
        if row:
            if not row["api_key_ciphertext"]:
                return None
            try:
                key = _unprotect_secret(bytes(row["api_key_ciphertext"]))
            except (OSError, RuntimeError, ValueError) as exc:
                raise HTTPException(503, "本机 Token 钱包凭据无法解密，请在当前 Windows 用户下重新授权") from exc
            return {"key": key, "app_url": row["app_url"], "key_hint": _key_hint(key)}
        saved = _migrate_legacy_credential()
        if saved:
            return saved
        s = settings()
        key = str(getattr(s, "tokenpay_api_key", "") or "").strip()
        if not key:
            return None
        return {"key": key, "app_url": tokenpay_app_url(), "key_hint": _key_hint(key)}


def _migrate_legacy_credential() -> dict[str, str] | None:
    path = legacy_credential_path()
    try:
        body = json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, OSError, ValueError, TypeError):
        return None
    if not isinstance(body, dict):
        return None
    key = body.get("key")
    app_url = body.get("app_url")
    if not isinstance(key, str) or not key.strip() or not isinstance(app_url, str) or not app_url.strip():
        return None
    try:
        _save_credential(key.strip(), app_url.strip())
        path.unlink()
    except (OSError, RuntimeError, sqlite3.Error):
        return None
    return {"key": key.strip(), "app_url": app_url.strip(), "key_hint": _key_hint(key)}


def _key_hint(key: str) -> str:
    return "••••" + key[-4:] if len(key) >= 4 else "••••"


def tokenpay_key() -> str:
    credential = current_credentials()
    return credential["key"] if credential else ""


def tokenpay_app_url() -> str:
    return TOKENPAY_APPLICATION_URL


def _save_credential(key: str, app_url: str, *, allow_app_url_change: bool = False) -> None:
    cipher = _protect_secret(key)
    with _database() as db:
        row = db.execute("select app_url from tokenpay_credentials where id = 1").fetchone()
        if row and row["app_url"] != app_url and not allow_app_url_change:
            raise ValueError("已绑定的 APP URL 不可变更")
        db.execute(
            "insert into tokenpay_credentials (id, api_key_ciphertext, app_url, created_at) values (1, ?, ?, ?) "
            "on conflict(id) do update set api_key_ciphertext = excluded.api_key_ciphertext, "
            "app_url = excluded.app_url, created_at = excluded.created_at",
            (cipher, app_url, time.time()),
        )
        if row and row["app_url"] != app_url:
            db.execute("update tokenpay_payment_sessions set status = 'disconnected' where status = 'pending'")


def _save_oauth_state(state: str, verifier: str, app_url: str, expires_at: float) -> None:
    encrypted_verifier = _protect_secret(verifier)
    with _database() as db:
        db.execute(
            "insert or replace into tokenpay_oauth_states (state, code_verifier_ciphertext, app_url, expires_at) values (?, ?, ?, ?)",
            (state, encrypted_verifier, app_url, expires_at),
        )


def _load_oauth_state(state: str) -> dict[str, str | float] | None:
    with _database() as db:
        row = db.execute("select code_verifier_ciphertext, app_url, expires_at from tokenpay_oauth_states where state = ?", (state,)).fetchone()
        if row:
            db.execute("delete from tokenpay_oauth_states where state = ?", (state,))
    if not row:
        return None
    try:
        verifier = _unprotect_secret(bytes(row["code_verifier_ciphertext"]))
    except (OSError, RuntimeError, ValueError):
        return None
    return {"verifier": verifier, "app_url": row["app_url"], "expires_at": row["expires_at"]}


def _save_payment_session(session_id: str, status_url: str, amount: int, expires_at: float, payment_url: str = "", alipay_url: str = "", status: str = "pending") -> None:
    with _database() as db:
        db.execute(
            "insert or replace into tokenpay_payment_sessions (id, status_url, amount, expires_at, payment_url, alipay_url, status, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)",
            (session_id, status_url, amount, expires_at, payment_url, alipay_url, status, time.time()),
        )


def _load_payment_session(session_id: str) -> dict[str, str | int | float] | None:
    with _database() as db:
        row = db.execute("select status_url, amount, expires_at, status from tokenpay_payment_sessions where id = ?", (session_id,)).fetchone()
    if not row:
        return None
    return {"status_url": row["status_url"], "amount": row["amount"], "expires_at": row["expires_at"], "status": row["status"]}


def _set_payment_status(session_id: str, status: str) -> None:
    with _database() as db:
        db.execute("update tokenpay_payment_sessions set status = ? where id = ? and status != 'disconnected'", (status, session_id))


def _cleanup_oauth() -> None:
    now = time.time()
    with _database() as db:
        db.execute("delete from tokenpay_oauth_states where expires_at <= ?", (now,))


def _pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")


def _callback_with_state(callback_url: str, state: str) -> str:
    parts = urlsplit(callback_url)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query["state"] = state
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), ""))


def _frontend_redirect(status: str) -> str:
    path = str(getattr(settings(), "tokenpay_frontend_path", "/app/sign-demo-white-v2.html") or "/app/sign-demo-white-v2.html")
    separator = "&" if "?" in path else "?"
    return f"{path}{separator}tokenpay={status}#chat"


def _oauth_popup_response(status: str) -> HTMLResponse:
    message = json.dumps({"type": "tokenpay-oauth", "status": status})
    html = (
        "<!doctype html><html lang=\"zh-CN\"><meta charset=\"utf-8\">"
        "<meta name=\"referrer\" content=\"no-referrer\"><title>Token 钱包授权</title>"
        "<body><p>Token 钱包授权处理中，此窗口即将关闭。</p><script>"
        # Send only the outcome. The workbench checks the sender origin and popup reference.
        f"if(window.opener)window.opener.postMessage({message},'*');"
        "window.close();</script></body></html>"
    )
    return HTMLResponse(html, headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


def _error_message(response: httpx.Response, fallback: str) -> str:
    """只取平台公开错误码，避免把响应正文中的内部信息回传给浏览器。"""
    try:
        body = response.json()
        error = body.get("error") if isinstance(body, dict) else None
        code = error.get("code") if isinstance(error, dict) else None
        if isinstance(code, str) and code in {"invalid_request", "unauthorized", "forbidden", "rate_limit_exceeded"}:
            return f"{fallback}（{code}）"
    except (ValueError, TypeError):
        pass
    return fallback


def _raise_official_error(response: httpx.Response, fallback: str) -> None:
    if response.status_code == 401:
        raise HTTPException(401, "Token 钱包授权已失效，请重新连接")
    if response.status_code == 403:
        raise HTTPException(403, "Token 钱包账户暂时无法使用")
    if response.status_code == 429:
        raise HTTPException(429, "Token 钱包请求过于频繁，请稍后再试")
    raise HTTPException(response.status_code if 400 <= response.status_code < 500 else 502, _error_message(response, fallback))


async def _official_request(method: str, url: str, key: str, *, retry_balance_read: bool = False, **kwargs) -> httpx.Response:
    headers = dict(kwargs.pop("headers", {}) or {})
    headers["Authorization"] = f"Bearer {key}"
    try:
        async with httpx.AsyncClient(timeout=BALANCE_TIMEOUT if retry_balance_read else TIMEOUT) as client:
            if retry_balance_read:
                try:
                    return await client.request(method, url, headers=headers, **kwargs)
                except (httpx.TimeoutException, httpx.NetworkError):
                    pass
            return await client.request(method, url, headers=headers, **kwargs)
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "Token 钱包服务响应超时，请稍后再试") from exc
    except httpx.RequestError as exc:
        raise HTTPException(502, "暂时无法连接 Token 钱包服务，请稍后再试") from exc


@router.get("/status")
async def wallet_status() -> dict:
    credential = current_credentials()
    s = settings()
    with _database() as db:
        saved = _wallet_record(db)
    configured_app_url = TOKENPAY_APPLICATION_URL
    bound_app_url = saved["app_url"] if saved else ""
    return {
        "connected": bool(credential),
        "key_hint": credential.get("key_hint", "") if credential else "",
        "app_url": configured_app_url,
        "bound_app_url": bound_app_url,
        "app_url_locked": bool(saved or credential),
        "needs_reauthorization": bool(credential and credential["app_url"] != configured_app_url),
        "provider": "tokendance" if credential else ("legacy" if getattr(s, "workbench_api_key", "") else "none"),
        "model": getattr(s, "tokenpay_model", "deepseek-v4.1-flash-1214"),
        "vision_model": getattr(s, "tokenpay_vision_model", "deepseek-v4.1-flash-1214"),
    }


@router.post("/disconnect")
async def disconnect_wallet(request: Request) -> dict:
    origin = request.headers.get("origin")
    if origin and origin != str(request.base_url).rstrip("/") and not re.fullmatch(LOCAL_WORKBENCH_ORIGIN, origin):
        raise HTTPException(403, "当前页面无法直接断开钱包，请在本机确认窗口中操作。")
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "请使用钱包里的断开连接按钮。")
    with _lock, _database() as db:
        db.execute(
            "insert into tokenpay_credentials (id, api_key_ciphertext, app_url, created_at) values (1, ?, ?, ?) "
            "on conflict(id) do update set api_key_ciphertext = excluded.api_key_ciphertext, "
            "app_url = excluded.app_url, created_at = excluded.created_at",
            (b"", TOKENPAY_APPLICATION_URL, time.time()),
        )
        db.execute("delete from tokenpay_oauth_states")
        db.execute("update tokenpay_payment_sessions set status = 'disconnected' where status = 'pending'")
    return {"connected": False}


@router.get("/disconnect/confirm", include_in_schema=False)
async def confirm_wallet_disconnect() -> HTMLResponse:
    """Keep file:// pages usable without accepting state changes from opaque origins."""
    nonce = secrets.token_urlsafe(18)
    return HTMLResponse(f"""<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>签了吗 · 断开钱包连接</title>
<style>body{{font:16px system-ui;margin:32px;color:#262626}}button{{padding:8px 14px;margin-right:8px}}</style>
<main><h1>断开钱包连接？</h1><p>之后使用 AI 需要重新授权。已发起的支付不会自动取消。</p>
<button id="disconnect">确认断开</button><button id="cancel">取消</button><p id="status" role="status"></p></main>
<script nonce="{nonce}">
const button = document.getElementById('disconnect');
const status = document.getElementById('status');
document.getElementById('cancel').onclick = () => window.close();
button.onclick = async () => {{
  button.disabled = true;
  try {{
    const response = await fetch('../disconnect', {{ method: 'POST', headers: {{ 'Content-Type': 'application/json' }}, body: '{{}}', redirect: 'error' }});
    if (!response.ok) throw new Error();
    status.textContent = '已断开钱包连接。';
    window.opener?.postMessage({{type: 'tokenpay-disconnected'}}, '*');
    window.close();
  }} catch (_) {{
    status.textContent = '暂时无法断开，请重试。';
    button.disabled = false;
  }}
}};
</script></html>""", headers={
        "Cache-Control": "no-store",
        "Content-Security-Policy": f"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
    })


@router.get("/test-mode")
async def test_mode_status() -> dict:
    if not test_mode_enabled():
        return {"enabled": False}
    return {"enabled": True, "scenario": "insufficient_balance", "session_based": True}


def test_mode_enabled() -> bool:
    env_enabled = os.environ.get("TOKENPAY_TEST_MODE", "").strip().lower() in {"1", "true", "yes", "on"}
    return env_enabled or bool(getattr(settings(), "tokenpay_test_mode", False))


@router.post("/test/insufficient-balance")
async def trigger_test_balance_error() -> dict:
    if not test_mode_enabled():
        raise HTTPException(404, "余额不足模拟测试未启用")
    now = time.monotonic()
    with _lock:
        for session_id, (expires, _) in list(_test_sessions.items()):
            if expires <= now:
                del _test_sessions[session_id]
        session_id = secrets.token_urlsafe(18)
        _test_sessions[session_id] = (now + TEST_SESSION_SECONDS, "pending")
    return {"id": session_id}


def _test_session(session_id: str) -> tuple[float, str]:
    session = _test_sessions.get(session_id)
    if not test_mode_enabled() or session is None or session[0] <= time.monotonic():
        raise HTTPException(404, "模拟会话不可用，请重新开始测试")
    return session


@router.post("/test/sessions/{session_id}/payment-status")
async def set_test_payment_status(session_id: str, request: TestPaymentStatusRequest) -> dict:
    with _lock:
        expires, status = _test_session(session_id)
        if status != "pending":
            raise HTTPException(409, "模拟会话已经结束")
        _test_sessions[session_id] = (expires, request.status)
    return {"status": request.status}


@router.post("/test/sessions/{session_id}/chat")
async def test_chat(session_id: str) -> dict:
    with _lock:
        _, status = _test_session(session_id)
        if status == "pending":
            raise HTTPException(402, detail={
                "code": "tokenpay_test_recovery",
                "action": "top_up_balance",
                "message": "测试模式：模拟 Token 钱包余额不足。",
            })
        del _test_sessions[session_id]
    if status != "paid":
        raise HTTPException(409, "模拟支付未到账")
    return {"text": "测试模式：模拟充值到账后，原请求已自动重试成功。", "model": "tokenpay-test"}


@router.get("/oauth/start")
async def oauth_start() -> dict[str, str]:
    s = settings()
    callback_url = str(getattr(s, "tokenpay_callback_url", "") or "").strip()
    verifier = secrets.token_urlsafe(64)
    state = secrets.token_urlsafe(24)
    callback_with_state = _callback_with_state(callback_url, state)
    with _lock:
        app_url = tokenpay_app_url()
        if not app_url or not callback_url:
            raise HTTPException(503, "Token 钱包授权配置不完整")
        _cleanup_oauth()
        _save_oauth_state(state, verifier, app_url, time.time() + OAUTH_TTL_SECONDS)
    params = {
        "callback_url": callback_with_state,
        "code_challenge": _pkce_challenge(verifier),
        "code_challenge_method": "S256",
        "app_url": app_url,
        "key_name": str(getattr(s, "tokenpay_key_name", "签了吗") or "签了吗"),
    }
    base = str(getattr(s, "tokenpay_base_url", "https://tokendance.space") or "https://tokendance.space").rstrip("/")
    return {"auth_url": f"{base}/auth?{urlencode(params)}", "app_url": app_url}


@router.get("/oauth/callback", include_in_schema=False)
async def oauth_callback(code: str | None = None, error: str | None = None, state: str | None = None) -> HTMLResponse:
    if error:
        if state:
            _load_oauth_state(state)
        return _oauth_popup_response("error")
    if not code or not state:
        return _oauth_popup_response("error")
    with _lock:
        _cleanup_oauth()
        pending = _load_oauth_state(state)
        with _database() as db:
            wallet_before_exchange = _wallet_record(db)
    if not pending or float(pending.get("expires_at", 0)) <= time.time():
        return _oauth_popup_response("error")
    s = settings()
    base = str(getattr(s, "tokenpay_base_url", "https://tokendance.space") or "https://tokendance.space").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(
                f"{base}/portal/api/v1/auth/keys",
                headers={"Content-Type": "application/json"},
                json={
                    "code": code,
                    "code_verifier": pending["verifier"],
                    "code_challenge_method": "S256",
                },
            )
    except (httpx.TimeoutException, httpx.RequestError):
        return _oauth_popup_response("error")
    if not response.is_success:
        return _oauth_popup_response("error")
    try:
        body = response.json()
        key = body.get("key") if isinstance(body, dict) else None
    except (ValueError, TypeError):
        key = None
    if not isinstance(key, str) or not key.strip():
        return _oauth_popup_response("error")
    try:
        with _lock:
            with _database() as db:
                current = _wallet_record(db)
                if current != wallet_before_exchange:
                    return _oauth_popup_response("error")
            _save_credential(key.strip(), str(pending["app_url"]), allow_app_url_change=True)
    except (OSError, RuntimeError, sqlite3.Error, ValueError):
        return _oauth_popup_response("error")
    return _oauth_popup_response("connected")


def _require_key() -> str:
    key = tokenpay_key()
    if not key:
        raise HTTPException(401, "请先连接 Token 钱包")
    return key


@router.get("/balance")
async def balance() -> dict:
    s = settings()
    key = _require_key()
    base = str(getattr(s, "tokenpay_base_url", "https://tokendance.space") or "https://tokendance.space").rstrip("/")
    response = await _official_request("GET", f"{base}/portal/api/v1/user/balance", key, retry_balance_read=True)
    if not response.is_success:
        _raise_official_error(response, "余额查询失败")
    try:
        body = response.json()
        value = body.get("balance") if isinstance(body, dict) else None
        if not isinstance(value, dict):
            raise ValueError
        credits = int(value.get("credits", 0))
        used = int(value.get("credits_used", 0))
        available = int(value.get("balance", 0))
    except (ValueError, TypeError, KeyError):
        raise HTTPException(502, "余额接口返回格式异常") from None
    return {"credits": credits, "credits_used": used, "balance": available, "unit": "micro_yuan"}


@router.get("/profit-share/pricing")
async def profit_share_pricing() -> dict[str, str]:
    credential = current_credentials()
    if not credential:
        raise HTTPException(401, "请先连接 Token 钱包")
    configured_app_url = TOKENPAY_APPLICATION_URL
    if credential["app_url"] != configured_app_url:
        raise HTTPException(401, "Token 钱包 Key 仍绑定旧应用地址，请重新连接")
    base = str(getattr(settings(), "tokenpay_base_url", "https://tokendance.space") or "https://tokendance.space").rstrip("/")
    url = f"{base}/portal/api/v1/applications/{TOKENPAY_APPLICATION_ID}/profit-share/pricing"
    response = await _official_request("GET", url, credential["key"])
    if not response.is_success:
        _raise_official_error(response, "应用分润价目查询失败")
    markdown = response.text
    if not markdown.strip() or len(markdown) > 256_000:
        raise HTTPException(502, "应用分润价目返回为空或内容过长")
    return {"markdown": markdown}


@router.post("/payment/sessions")
async def create_payment(request: PaymentRequest) -> dict:
    s = settings()
    key = _require_key()
    base = str(getattr(s, "tokenpay_base_url", "https://tokendance.space") or "https://tokendance.space").rstrip("/")
    response = await _official_request(
        "POST",
        f"{base}/portal/api/v1/payment/sessions",
        key,
        headers={"Content-Type": "application/json"},
        json={"amount": request.amount},
    )
    if response.status_code != 201 and not response.is_success:
        _raise_official_error(response, "充值会话创建失败")
    try:
        body = response.json()
        session = body.get("session") if isinstance(body, dict) else None
        session_id = session.get("id") if isinstance(session, dict) else None
        status_url = session.get("status_url") if isinstance(session, dict) else None
        if not isinstance(session_id, str) or not SESSION_ID_RE.fullmatch(session_id) or not isinstance(status_url, str):
            raise ValueError
        parsed = urlsplit(status_url)
        base_host = urlsplit(str(getattr(s, "tokenpay_base_url", "https://tokendance.space"))).hostname
        if parsed.scheme != "https" or parsed.hostname != base_host:
            raise ValueError
    except (ValueError, TypeError, KeyError):
        raise HTTPException(502, "充值服务返回格式异常") from None
    try:
        with _lock:
            if tokenpay_key() != key:
                raise HTTPException(409, "钱包连接已变更，请重新创建充值会话")
            _save_payment_session(
                session_id,
                status_url,
                request.amount,
                session.get("expired_at", 0),
                session.get("payment_url") if isinstance(session.get("payment_url"), str) else "",
                session.get("alipay_url") if isinstance(session.get("alipay_url"), str) else "",
            )
    except sqlite3.Error as exc:
        raise HTTPException(500, "无法在本机保存充值会话，请重试") from exc
    return {
        "id": session_id,
        "amount": int(session.get("amount", request.amount)),
        "status": str(session.get("status", "pending")),
        "payment_url": session.get("payment_url") if isinstance(session.get("payment_url"), str) else "",
        "alipay_url": session.get("alipay_url") if isinstance(session.get("alipay_url"), str) else "",
        "expired_at": session.get("expired_at"),
        "created_at": session.get("created_at"),
    }


@router.get("/payment/sessions/{session_id}")
async def payment_status(session_id: str) -> dict:
    if not SESSION_ID_RE.fullmatch(session_id):
        raise HTTPException(404, "充值会话不存在")
    try:
        session = _load_payment_session(session_id)
    except sqlite3.Error as exc:
        raise HTTPException(500, "本机充值会话读取失败") from exc
    if not session or session["status"] == "disconnected":
        raise HTTPException(404, "充值会话已失效，请重新创建")
    expires_at = session.get("expires_at")
    if isinstance(expires_at, (int, float)) and expires_at and expires_at <= int(time.time()):
        return {"id": session_id, "status": "expired", "expired_at": expires_at}
    key = _require_key()
    response = await _official_request("GET", str(session["status_url"]), key)
    if not response.is_success:
        _raise_official_error(response, "充值状态查询失败")
    try:
        body = response.json()
        remote = body.get("session") if isinstance(body, dict) and isinstance(body.get("session"), dict) else body
        status = str(remote.get("status", "pending")) if isinstance(remote, dict) else "pending"
        paid_at = remote.get("paid_at") if isinstance(remote, dict) else None
        remote_expired = remote.get("expired_at") if isinstance(remote, dict) else expires_at
    except (ValueError, TypeError):
        raise HTTPException(502, "充值状态返回格式异常") from None
    _set_payment_status(session_id, status)
    return {"id": session_id, "status": status, "paid_at": paid_at, "expired_at": remote_expired}


@router.get("/payment/sessions")
async def pending_payment_sessions() -> dict:
    try:
        with _database() as db:
            rows = db.execute(
                "select id, amount, expires_at, payment_url, alipay_url from tokenpay_payment_sessions where status = 'pending' and expires_at > ? order by created_at desc limit 10",
                (time.time(),),
            ).fetchall()
    except sqlite3.Error as exc:
        raise HTTPException(500, "本机充值会话读取失败") from exc
    return {"sessions": [
        {"id": row["id"], "amount": row["amount"], "expired_at": row["expires_at"],
         "payment_url": row["payment_url"], "alipay_url": row["alipay_url"]}
        for row in rows
    ]}


@router.post("/redeem")
async def redeem(request: RedemptionRequest) -> dict:
    s = settings()
    key = _require_key()
    base = str(getattr(s, "tokenpay_base_url", "https://tokendance.space") or "https://tokendance.space").rstrip("/")
    response = await _official_request(
        "POST",
        f"{base}/portal/api/v1/redemption/redeem",
        key,
        headers={"Content-Type": "application/json"},
        json={"code": request.code.strip()},
    )
    if not response.is_success:
        _raise_official_error(response, "兑换码不可用")
    try:
        body = response.json()
        credits = int(body.get("credits", 0)) if isinstance(body, dict) else 0
    except (ValueError, TypeError):
        raise HTTPException(502, "兑换接口返回格式异常") from None
    return {"credits": credits, "unit": "micro_yuan"}
