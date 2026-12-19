"""录音转文字：大小和扩展名的本地拦截、成功时返回文本、接口出错时的中文提示。不真的调转写服务。"""

import asyncio
import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from qianle_app.audio_api import router as audio_router
from qianle_app.transcribe import AudioError, check_audio, transcribe

app = FastAPI()
app.include_router(audio_router)
client = TestClient(app)


@pytest.fixture(autouse=True)
def configure_mock_asr_key(monkeypatch):
    monkeypatch.setenv("ASR_API_KEY", "test-asr-key")


def run(coro):
    return asyncio.run(coro)


def fake_post(resp):
    """换掉 httpx.AsyncClient.post：不连网，直接返回造好的响应。"""

    async def post(self, url, **kwargs):
        return httpx.Response(resp[0], json=resp[1], request=httpx.Request("POST", url))

    return post


def test_check_audio_rejects_wrong_suffix():
    with pytest.raises(AudioError, match="只支持"):
        check_audio("录音.txt", 100)
    with pytest.raises(AudioError, match="只支持"):
        check_audio("没有扩展名", 100)


def test_check_audio_rejects_oversize():
    with pytest.raises(AudioError, match="50 MB"):
        check_audio("a.mp3", 51 * 1024 * 1024)


def test_check_audio_accepts_common_audio():
    check_audio("对话.mp3", 100)
    check_audio("录音.WAV", 100)
    check_audio("a.b.webm", 100)  # 只看最后一个扩展名


def test_transcribe_returns_text(monkeypatch):
    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post((200, {"text": "你好，今天聊聊合同的事。", "segments": []})))
    result = run(transcribe("a.mp3", b"fake"))
    assert result["text"] == "你好，今天聊聊合同的事。"
    assert result["segments"] == []


def test_transcribe_returns_speaker_segments(monkeypatch):
    body = {
        "text": "1: 你好\n1: 你好，押金什么时候退？",
        "segments": [
            {"id": "0", "start": 0.1, "end": 2.0, "text": "你好", "speaker": "1"},
            {"id": "1", "start": 2.0, "end": 5.5, "text": "你好，押金什么时候退？", "speaker": "2"},
            {"id": "2", "start": 5.5, "end": 6.0, "text": "  ", "speaker": "2"},  # 空句子去掉
        ],
    }
    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post((200, body)))
    result = run(transcribe("a.mp3", b"fake"))
    assert [s["speaker"] for s in result["segments"]] == ["1", "2"]
    assert result["segments"][1]["text"] == "你好，押金什么时候退？"


def test_transcribe_does_not_invent_missing_timestamps(monkeypatch):
    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post((200, {
        "text": "没有时间标记的原话",
        "segments": [{"text": "没有时间标记的原话", "speaker": "1"}],
    })))
    result = run(transcribe("a.mp3", b"fake"))
    assert result["segments"][0]["start"] is None
    assert result["segments"][0]["end"] is None


@pytest.mark.parametrize("status,keyword", [(401, "密钥"), (429, "频繁"), (503, "忙"), (500, "返回 500")])
def test_transcribe_maps_errors_to_chinese(monkeypatch, status, keyword):
    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post((status, {"code": status})))
    with pytest.raises(AudioError, match=keyword):
        run(transcribe("a.mp3", b"fake"))


def test_transcribe_reports_empty_text(monkeypatch):
    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post((200, {"text": "  "})))
    with pytest.raises(AudioError, match="没转出文字"):
        run(transcribe("a.mp3", b"fake"))


def test_transcribe_reports_missing_key(monkeypatch):
    from qianle_app import config
    from qianle_app import transcribe as mod

    fake = config.Settings(asr_api_key="")
    monkeypatch.setattr(mod, "settings", lambda: fake)
    with pytest.raises(AudioError, match="ASR_API_KEY"):
        run(mod.transcribe("a.mp3", b"fake"))


def test_transcribe_endpoint_rejects_non_audio():
    r = client.post("/audio/transcribe", files={"file": ("记事.txt", b"hello", "text/plain")})
    assert r.status_code == 422 and "只支持" in r.json()["detail"]


def test_workbench_exposes_the_same_transcription_endpoint(monkeypatch):
    from qianle_app import workbench

    workbench_app = workbench.app
    monkeypatch.setattr(workbench, "current_credentials", lambda: {"key": "test-key", "app_url": workbench.tokenpay_app_url()})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post((200, {
        "text": "押金七天内退。", "segments": [],
    })))
    response = TestClient(workbench_app).post(
        "/rental-review/local/audio/transcribe", files={"file": ("录音.wav", b"fake", "audio/wav")}
    )
    assert response.status_code == 200
    assert response.json()["text"] == "押金七天内退。"


def test_workbench_rejects_non_audio_without_calling_asr(monkeypatch):
    from qianle_app import workbench

    workbench_app = workbench.app
    monkeypatch.setattr(workbench, "current_credentials", lambda: {"key": "test-key", "app_url": workbench.tokenpay_app_url()})

    async def unexpected(*args, **kwargs):
        raise AssertionError("invalid files must not call ASR")

    monkeypatch.setattr(httpx.AsyncClient, "post", unexpected)
    response = TestClient(workbench_app).post(
        "/rental-review/local/audio/transcribe", files={"file": ("notes.txt", b"text", "text/plain")}
    )
    assert response.status_code == 422
