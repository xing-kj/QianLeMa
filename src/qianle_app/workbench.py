"""签了吗工作台的模型代理。浏览器不持有服务商密钥。"""

import base64
import binascii
import os
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .config import ROOT, settings
from .audio_api import router as audio_router, transcribe_audio
from .tokenpay import LOCAL_WORKBENCH_ORIGIN, current_credentials, router as tokenpay_router, tokenpay_app_url

router = APIRouter(prefix="/rental-review", tags=["签了吗"])
TIMEOUT = httpx.Timeout(180.0, connect=15.0)


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=20_000)


class ReviewRequest(BaseModel):
    system: str = Field(min_length=1, max_length=500_000)
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)


class ImageRequest(BaseModel):
    image: str = Field(min_length=1, max_length=16_000_000)
    prompt: str = Field(min_length=1, max_length=8_000)


def validate_image(value: str) -> None:
    """只接受本轮上传的图片，禁止让代理读取任意 URL。"""
    header, sep, encoded = value.partition(",")
    signatures = {
        "data:image/jpeg;base64": lambda b: b.startswith(b"\xff\xd8\xff"),
        "data:image/png;base64": lambda b: b.startswith(b"\x89PNG\r\n\x1a\n"),
        "data:image/webp;base64": lambda b: b.startswith(b"RIFF") and b[8:12] == b"WEBP",
    }
    if not sep or header not in signatures:
        raise HTTPException(422, "请选择 JPEG、PNG 或 WebP 图片")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise HTTPException(422, "图片数据损坏，请重新选择图片") from exc
    if not signatures[header](data):
        raise HTTPException(422, "图片内容与格式不符，请重新选择图片")


def require_workbench_wallet() -> dict[str, str]:
    credential = current_credentials()
    if not credential:
        raise HTTPException(401, detail={
            "code": "tokenpay_recovery",
            "action": "connect_wallet",
            "message": "请先登录 TokenDance 并连接 Token 钱包，签签会在连接后继续。",
        })
    if credential["app_url"] != tokenpay_app_url():
        raise HTTPException(401, detail={
            "code": "tokenpay_recovery",
            "action": "reauthorize_api_key",
            "message": "Token 钱包 Key 仍绑定旧应用地址，请重新连接以归因到签了吗正式应用。",
        })
    return credential


async def completion(messages: list[dict], *, vision: bool = False, wallet: dict[str, str] | None = None) -> dict[str, str]:
    s = settings()
    credential = wallet or current_credentials()
    if credential:
        app_url = tokenpay_app_url()
        if credential["app_url"] != app_url:
            raise HTTPException(401, detail={
                "code": "tokenpay_recovery",
                "action": "reauthorize_api_key",
                "message": "Token 钱包 Key 仍绑定旧应用地址，请重新连接以归因到签了吗正式应用。",
            })
        provider = "tokendance"
        api_key = credential["key"]
        base_url = getattr(s, "tokenpay_gateway_url", "https://tokendance.space/gateway/v1")
        model = getattr(s, "tokenpay_vision_model", "deepseek-v4.1-flash-1214") if vision else getattr(s, "tokenpay_model", "deepseek-v4.1-flash-1214")
    else:
        provider = "legacy"
        api_key = s.workbench_api_key
        base_url = s.workbench_base_url
        model = s.workbench_vision_model if vision else s.workbench_model
    if not api_key:
        hint = "请先连接 Token 钱包" if wallet is not None else "请先连接 Token 钱包，或配置旧版工作台 AI 密钥"
        raise HTTPException(503, hint)
    headers = {"Authorization": f"Bearer {api_key}"}
    if provider == "tokendance":
        headers["X-App-URL"] = app_url
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            resp = await client.post(
                f"{base_url}/chat/completions",
                headers=headers,
                json={"model": model, "messages": messages, "temperature": 0},
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "AI 处理超时，资料已保留，请重试") from exc
    except httpx.RequestError as exc:
        raise HTTPException(502, "暂时无法连接 AI 服务，资料已保留，请稍后重试") from exc
    if not resp.is_success:
        recovery_action = resp.headers.get("TokenDance-Recovery-Action", "").strip().lower()
        if provider == "tokendance":
            if not recovery_action and resp.status_code == 402:
                recovery_action = "top_up_balance"
            if recovery_action in {"top_up_balance", "reauthorize_api_key", "api_key_quota"}:
                messages_by_action = {
                    "top_up_balance": "Token 钱包余额不足，请充值后继续。",
                    "reauthorize_api_key": "Token 钱包授权已失效，请重新连接。",
                    "api_key_quota": "Token 钱包的本周期额度已用完，请重新授权或等待额度重置。",
                }
                status_by_action = {"top_up_balance": 402, "reauthorize_api_key": 401, "api_key_quota": 429}
                raise HTTPException(
                    status_by_action[recovery_action],
                    detail={
                        "code": "tokenpay_recovery",
                        "action": recovery_action,
                        "message": messages_by_action[recovery_action],
                    },
                )
        hint = {
            401: "AI 密钥验证失败，请检查服务端配置",
            402: "AI 账户额度不足，请检查服务商账户",
            403: "AI 账户无权使用当前模型，请检查服务端配置",
            429: "AI 请求过于频繁或额度不足，请稍后重试",
        }.get(resp.status_code, f"AI 服务返回错误（HTTP {resp.status_code}），资料已保留，请重试")
        # 不回传供应商响应正文，避免泄漏密钥、内部信息或推理过程。
        raise HTTPException(502, hint)
    try:
        body = resp.json()
        choice = body["choices"][0]
        content = choice["message"]["content"]
        if isinstance(content, list):
            content = "".join(part.get("text", "") for part in content if isinstance(part, dict))
        if choice.get("finish_reason") == "length":
            raise HTTPException(502, "AI 返回内容不完整，请重试")
        if not isinstance(content, str) or not content.strip():
            raise HTTPException(502, "AI 没有返回有效内容，请重试")
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise HTTPException(502, "AI 返回格式异常，请重试") from exc
    return {"text": content.strip(), "model": model}


@router.get("/health")
async def health() -> dict:
    s = settings()
    credential = current_credentials()
    using_tokenpay = bool(credential)
    return {
        "status": "ok" if (credential or s.workbench_api_key) else "unconfigured",
        "provider": "tokendance" if using_tokenpay else ("legacy" if s.workbench_api_key else "none"),
        "white_v2_provider": "reauthorize_required" if credential and credential["app_url"] != tokenpay_app_url() else "tokendance" if credential else "tokenpay_required",
        "tokenpay_connected": using_tokenpay,
        "model": getattr(s, "tokenpay_model", "deepseek-v4.1-flash-1214"),
        "vision_model": getattr(s, "tokenpay_vision_model", "deepseek-v4.1-flash-1214"),
    }


@router.post("/chat")
async def review(req: ReviewRequest) -> dict[str, str]:
    return await completion(review_messages(req))


def review_messages(req: ReviewRequest) -> list[dict]:
    return [
        {"role": "system", "content": req.system},
        *[message.model_dump() for message in req.messages],
    ]


@router.post("/image")
async def read_image(req: ImageRequest) -> dict[str, str]:
    return await completion(image_messages(req), vision=True)


def image_messages(req: ImageRequest) -> list[dict]:
    validate_image(req.image)
    return [{"role": "user", "content": [
        {"type": "text", "text": req.prompt},
        {"type": "image_url", "image_url": {"url": req.image}},
    ]}]


@router.post("/local/chat")
async def local_review(req: ReviewRequest, wallet: dict = Depends(require_workbench_wallet)) -> dict[str, str]:
    return await completion(review_messages(req), wallet=wallet)


@router.post("/local/image")
async def local_image(req: ImageRequest, wallet: dict = Depends(require_workbench_wallet)) -> dict[str, str]:
    return await completion(image_messages(req), vision=True, wallet=wallet)


@router.post("/local/audio/transcribe", dependencies=[Depends(require_workbench_wallet)])
async def local_audio(file: UploadFile) -> dict:
    return await transcribe_audio(file)


# This standalone application contains the signed-rental workbench only.
app = FastAPI(title="签了吗")
app.add_middleware(
    CORSMiddleware,
    # 本工作台由 file:// 页面调用；放行 opaque origin `null`，拒绝任意网站
    # 跨站消耗本机配置的模型额度。
    allow_origins=["null"],
    allow_origin_regex=LOCAL_WORKBENCH_ORIGIN,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
    allow_private_network=True,
)
app.include_router(router)
app.include_router(audio_router)
app.include_router(tokenpay_router)


def _frontend_root() -> Path:
    """Serve the frontend bundled beside this Python package."""
    configured = os.environ.get("QIANLE_FRONTEND_DIR", "").strip()
    if configured:
        return Path(configured).expanduser()
    return ROOT / "frontend"


FRONTEND_ROOT = _frontend_root()
app.state.frontend_root = FRONTEND_ROOT
if FRONTEND_ROOT.is_dir():
    app.mount("/app", StaticFiles(directory=str(FRONTEND_ROOT), html=True), name="qian-frontend")


@app.get("/", include_in_schema=False)
async def home() -> RedirectResponse:
    if not FRONTEND_ROOT.is_dir():
        raise HTTPException(503, "签了吗前端文件不存在，请检查 frontend 目录是否完整")
    return RedirectResponse("/app/sign-demo-white-v2.html")
