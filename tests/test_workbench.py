"""工作台代理：模型路由、请求内容、错误和密钥隔离；不使用真实密钥。"""

import base64
import json
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from qianle_app import workbench

client = TestClient(workbench.app)


@pytest.fixture
def provider(monkeypatch):
    monkeypatch.setattr(workbench, "current_credentials", lambda: None)
    monkeypatch.setattr(workbench, "tokenpay_app_url", lambda: "https://tokendance.space/apps/01MA6J915H9HWM9YW4H4ZYY2F3")
    monkeypatch.setattr(workbench, "settings", lambda: SimpleNamespace(
        workbench_base_url="https://test.invalid/v1",
        workbench_api_key="private-test-key",
        workbench_model="review-model",
        workbench_vision_model="vision-model",
        tokenpay_gateway_url="https://tokendance.space/gateway/v1",
        tokenpay_model="deepseek-v4.1-flash-1214",
        tokenpay_vision_model="deepseek-v4.1-flash-1214",
    ))
    captured = []
    original_client = httpx.AsyncClient

    def install(handler):
        async def capture(request):
            captured.append(request)
            return handler(request)
        monkeypatch.setattr(workbench.httpx, "AsyncClient", lambda **kwargs:
            original_client(transport=httpx.MockTransport(capture), **kwargs))
        return captured
    return install


def response(text="真实模型内容", **kwargs):
    return httpx.Response(200, json={"choices": [{
        "message": {"content": text, "reasoning_content": "不向用户公开的推理"},
        "finish_reason": kwargs.get("finish_reason", "stop"),
    }]})


def test_review_sends_exact_saved_prompt_and_user_message(provider):
    requests = provider(lambda req: response())
    r = client.post("/rental-review/chat", json={
        "system": "完整主提示词：最新需求v3；养一只猫；不要把愿望当承诺。",
        "messages": [{"role": "user", "content": "根据合同逐项核对"}],
    })
    assert r.status_code == 200 and r.json()["text"] == "真实模型内容"
    sent = json.loads(requests[0].content)
    assert sent["model"] == "review-model"
    assert sent["messages"][0]["content"].startswith("完整主提示词：最新需求v3")
    assert sent["messages"][1]["content"] == "根据合同逐项核对"
    assert "private-test-key" not in r.text and "推理" not in r.text


def test_vision_routes_image_to_vision_model(provider):
    requests = provider(lambda req: response("合同图片原文"))
    image = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"test").decode()
    r = client.post("/rental-review/image", json={"image": image, "prompt": "逐字识别，不补全"})
    assert r.status_code == 200
    sent = json.loads(requests[0].content)
    assert sent["model"] == "vision-model"
    assert sent["messages"][0]["content"][1]["image_url"]["url"] == image


@pytest.mark.parametrize("route,body", [
    ("chat", {"system": "test", "messages": [{"role": "user", "content": "test"}]}),
    ("image", {"image": "data:image/png;base64,iVBORw0KGgo=", "prompt": "test"}),
])
def test_local_workbench_requires_wallet_and_uses_tokendance_app_attribution(provider, monkeypatch, route, body):
    requests = provider(lambda req: response())
    path = f"/rental-review/local/{route}"
    missing = client.post(path, json=body)
    assert missing.status_code == 401
    assert missing.json()["detail"]["action"] == "connect_wallet"
    assert not requests

    app_url = workbench.tokenpay_app_url()
    monkeypatch.setattr(workbench, "current_credentials", lambda: {"key": "wallet-test", "app_url": app_url})
    assert client.post(path, json=body).status_code == 200
    assert len(requests) == 1
    assert requests[0].url.host == "tokendance.space"
    assert requests[0].url.path == "/gateway/v1/chat/completions"
    assert requests[0].headers["Authorization"] == "Bearer wallet-test"
    assert requests[0].headers["X-App-URL"] == app_url
    assert json.loads(requests[0].content)["model"] == "deepseek-v4.1-flash-1214"


def test_local_workbench_requires_reauthorization_for_key_bound_to_old_app_url(provider, monkeypatch):
    requests = provider(lambda req: response())
    monkeypatch.setattr(workbench, "current_credentials", lambda: {
        "key": "wallet-test", "app_url": "app://qianle-rental-review",
    })

    result = client.post("/rental-review/local/chat", json={
        "system": "test", "messages": [{"role": "user", "content": "test"}],
    })

    assert result.status_code == 401
    assert result.json()["detail"]["action"] == "reauthorize_api_key"
    assert not requests


def test_local_audio_requires_wallet_then_uses_existing_transcription(monkeypatch):
    calls = []

    async def transcribe(file):
        calls.append(file.filename)
        return {"text": "原有转写服务"}

    monkeypatch.setattr(workbench, "transcribe_audio", transcribe, raising=False)
    monkeypatch.setattr(workbench, "current_credentials", lambda: None)
    path = "/rental-review/local/audio/transcribe"
    files = {"file": ("sample.wav", b"test", "audio/wav")}
    assert client.post(path, files=files).status_code == 401
    assert not calls
    monkeypatch.setattr(workbench, "current_credentials", lambda: {"key": "wallet-test", "app_url": workbench.tokenpay_app_url()})
    assert client.post(path, files=files).json() == {"text": "原有转写服务"}
    assert calls == ["sample.wav"]


@pytest.mark.parametrize("image", ["https://example.com/a.png", "data:image/png;base64,broken!", "data:image/png;base64,dGVzdA=="])
def test_invalid_image_is_rejected_without_provider_call(provider, image):
    requests = provider(lambda req: response())
    assert client.post("/rental-review/image", json={"image": image, "prompt": "识别"}).status_code == 422
    assert not requests


@pytest.mark.parametrize("status", [401, 402, 429, 500])
def test_provider_failure_is_explicit_and_does_not_become_demo(provider, status):
    provider(lambda req: httpx.Response(status, text="private-test-key provider internal data"))
    r = client.post("/rental-review/chat", json={"system": "规则", "messages": [{"role": "user", "content": "审查"}]})
    assert r.status_code == 502 and "text" not in r.json()
    assert "private-test-key" not in r.text and "internal" not in r.text


def test_tokendance_rate_limit_does_not_prompt_recharge(provider, monkeypatch):
    monkeypatch.setattr(workbench, "current_credentials", lambda: {"key": "wallet-test", "app_url": workbench.tokenpay_app_url()})
    provider(lambda req: httpx.Response(429, json={"error": {"code": "rate_limit_exceeded", "message": "Request quota exceeded"}}))

    result = client.post("/rental-review/chat", json={"system": "test", "messages": [{"role": "user", "content": "test"}]})

    assert result.status_code == 502
    assert isinstance(result.json()["detail"], str)


def test_tokenpay_test_mode_returns_one_synthetic_balance_error_then_success(provider, monkeypatch):
    monkeypatch.setenv("TOKENPAY_TEST_MODE", "true")
    captured = provider(lambda req: response())
    start = client.post("/tokenpay/test/insufficient-balance")
    flow = "/tokenpay/test/sessions/" + start.json().get("id", "missing")
    request = {"system": "test", "messages": [{"role": "user", "content": "test"}]}
    result = client.post(flow + "/chat", json=request)

    assert result.status_code == 402
    assert result.json()["detail"]["action"] == "top_up_balance"
    assert client.post(flow + "/payment-status", json={"status": "pending"}).json() == {"status": "pending"}
    assert client.post(flow + "/chat", json=request).status_code == 402
    assert client.post(flow + "/payment-status", json={"status": "paid"}).json() == {"status": "paid"}
    assert client.post("/rental-review/chat", json=request).json()["text"] == "真实模型内容"
    retried = client.post(flow + "/chat", json=request)
    assert retried.status_code == 200
    assert retried.json()["text"].startswith("测试模式：模拟充值到账")
    assert client.post(flow + "/chat", json=request).status_code == 404
    assert len(captured) == 1


@pytest.mark.parametrize("text,finish", [("", "stop"), ("不完整JSON", "length")])
def test_empty_or_truncated_result_is_not_accepted(provider, text, finish):
    provider(lambda req: response(text, finish_reason=finish))
    r = client.post("/rental-review/chat", json={"system": "规则", "messages": [{"role": "user", "content": "审查"}]})
    assert r.status_code == 502 and "text" not in r.json()


def test_file_page_cors_and_health_do_not_expose_secret(provider):
    provider(lambda req: response())
    r = client.options("/rental-review/chat", headers={
        "Origin": "null", "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
        "Access-Control-Request-Private-Network": "true",
    })
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "null"
    assert r.headers["access-control-allow-private-network"] == "true"
    health = client.get("/rental-review/health")
    assert health.json()["white_v2_provider"] == "tokenpay_required"
    assert health.json()["model"] == "deepseek-v4.1-flash-1214" and "private-test-key" not in health.text


def test_root_redirects_to_the_unified_frontend_entry():
    r = client.get("/", follow_redirects=False)
    assert r.status_code == 307
    assert r.headers["location"] == "/app/sign-demo-white-v2.html"


def test_frontend_entry_is_served_by_fastapi():
    r = client.get("/app/sign-demo-white-v2.html")
    assert r.status_code == 200
    assert 'data-entry="sign"' in r.text
    assert "qian-service.js?v=tokenpay-unified" in r.text
    assert "qian-tokenpay.js?v=tokenpay-unified" in r.text


def test_unrelated_website_cannot_call_the_local_model_proxy():
    r = client.options("/rental-review/chat", headers={
        "Origin": "https://example.invalid",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
        "Access-Control-Request-Private-Network": "true",
    })
    assert r.status_code == 400
    assert "access-control-allow-origin" not in r.headers


def test_loopback_frontend_can_call_local_model_proxy():
    r = client.options("/rental-review/chat", headers={
        "Origin": "http://127.0.0.1:8317",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    })
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://127.0.0.1:8317"
