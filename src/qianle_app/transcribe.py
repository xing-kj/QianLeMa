"""录音转文字。调 SiliconFlow 的 /audio/transcriptions，直接用 httpx 发 multipart 请求。

默认模型 XingChenASR-Diarize 自带说话人分离：返回 text 之外还有 segments，
每句标了说话人和起止时间。换成不带分离的模型（如 SenseVoiceSmall）时
segments 为空，页面退回纯文本显示。
文件限制由接口决定：时长不超过 1 小时、大小不超过 50 MB（大小在本地先拦）。
"""

import httpx

from .config import settings

# 转写要等整段音频传完、识别完才返回；1 小时的录音给足时间
TIMEOUT = httpx.Timeout(600.0, connect=10.0)
MAX_AUDIO_BYTES = 50 * 1024 * 1024
# accept 属性挡不住改了扩展名的文件，这里也只看扩展名做第一道拦截
AUDIO_SUFFIXES = {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".webm"}


class AudioError(Exception):
    """给前端看的错误：消息直接展示，不用再包一层。"""


def check_audio(filename: str, size: int) -> None:
    """大小和扩展名不对时直接报错，不发请求。"""
    if size > MAX_AUDIO_BYTES:
        raise AudioError(f"文件超过 50 MB（当前约 {size / 1024 / 1024:.0f} MB），接口收不了")
    suffix = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if suffix not in AUDIO_SUFFIXES:
        raise AudioError("只支持 mp3、wav、m4a、aac、flac、ogg、opus、webm 音频")


async def transcribe(filename: str, data: bytes) -> dict:
    """把音频文件转成文字，返回 {"text": 整段文本, "segments": 说话人分段}。

    模型不支持分离时 segments 是空列表。失败的错误消息都是中文，可以直接给用户看。
    """
    s = settings()
    if not s.asr_api_key:
        raise AudioError("没有配置转写密钥：在项目根目录的 .env 里填上 ASR_API_KEY 再重启服务")
    files = {"file": (filename or "audio.mp3", data)}
    form = {"model": s.asr_model}  # (None, 值) 的写法只对 files 有效，data 里直接传字符串
    headers = {"Authorization": f"Bearer {s.asr_api_key}"}
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            resp = await client.post(f"{s.asr_base_url}/audio/transcriptions", files=files, data=form, headers=headers)
    except httpx.HTTPError as e:
        raise AudioError(f"连不上转写服务：{e.__class__.__name__}") from e

    if resp.status_code == 401:
        raise AudioError("转写密钥不对或已过期，检查 .env 里的 ASR_API_KEY")
    if resp.status_code == 429:
        raise AudioError("请求太频繁或用量到上限了，等一会儿再试")
    if resp.status_code in (503, 504):
        raise AudioError("转写服务正忙或超时，稍后再试")
    if resp.status_code != 200:
        raise AudioError(f"转写服务返回 {resp.status_code}：{resp.text[:200]}")
    body = resp.json()
    text = body.get("text", "")
    if not text.strip():
        raise AudioError("没转出文字：录音可能是空的、纯噪音，或者语言识别不出来")
    segments = [
        {"start": seg.get("start"), "end": seg.get("end"), "text": seg.get("text", ""), "speaker": seg.get("speaker", "")}
        for seg in body.get("segments") or []
        if seg.get("text", "").strip()
    ]
    return {"text": text, "segments": segments}
