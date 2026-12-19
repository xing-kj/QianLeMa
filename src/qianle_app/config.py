"""配置：环境变量优先，没有就读项目根目录的 .env。密钥只放在 .env 里，.env 不进仓库。"""

import os
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel

ROOT = Path(__file__).resolve().parents[2]
TOKENPAY_APPLICATION_URL = "https://tokendance.space/apps/01MA6J915H9HWM9YW4H4ZYY2F3"
DEFAULT_PORT = 8310


class Settings(BaseModel):
    # 录音转文字走 SiliconFlow 的 /audio/transcriptions；密钥没填就只在用到的时报错
    asr_base_url: str = "https://api.siliconflow.cn/v1"
    asr_api_key: str = ""
    asr_model: str = "XingChenAGI/XingChenASR-Diarize-V3.0"
    workbench_base_url: str = "https://api.qnaigc.com/v1"
    workbench_api_key: str = ""
    workbench_model: str = "deepseek/deepseek-v4-flash-20260731"
    workbench_vision_model: str = "deepseek/deepseek-v4-flash-vision-exp"
    # TokenDance OAuth / Gateway：API Key 由 tokenpay.py 保存，不写入前端。
    tokenpay_base_url: str = "https://tokendance.space"
    tokenpay_gateway_url: str = "https://tokendance.space/gateway/v1"
    tokenpay_app_url: str = "https://tokendance.space/apps/01MA6J915H9HWM9YW4H4ZYY2F3"
    tokenpay_key_name: str = "签了吗"
    tokenpay_callback_url: str = f"http://127.0.0.1:{DEFAULT_PORT}/tokenpay/oauth/callback"
    tokenpay_frontend_path: str = "/app/sign-demo-white-v2.html"
    tokenpay_api_key: str = ""
    tokenpay_model: str = "deepseek-v4.1-flash-1214"
    tokenpay_vision_model: str = "deepseek-v4.1-flash-1214"
    tokenpay_test_mode: bool = False


def _read_env_file(path: Path) -> dict[str, str]:
    """读 KEY=VALUE 格式的 .env：跳过空行和 # 注释，去掉值两边的引号。"""
    if not path.exists():
        return {}
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip("\"'")
    return values


@lru_cache
def settings() -> Settings:
    """只读一次，之后直接用缓存。"""
    file = _read_env_file(ROOT / ".env")

    def get(key: str) -> str:
        return os.environ.get(key) or file.get(key, "")

    return Settings(
        asr_base_url=(get("ASR_BASE_URL") or "https://api.siliconflow.cn/v1").rstrip("/"),
        asr_api_key=get("ASR_API_KEY"),
        asr_model=get("ASR_MODEL") or "FunAudioLLM/SenseVoiceSmall",
        workbench_base_url=(get("WORKBENCH_BASE_URL") or "https://api.qnaigc.com/v1").rstrip("/"),
        workbench_api_key=get("WORKBENCH_API_KEY"),
        workbench_model=get("WORKBENCH_MODEL") or "deepseek/deepseek-v4-flash-20260731",
        workbench_vision_model=get("WORKBENCH_VISION_MODEL") or "deepseek/deepseek-v4-flash-vision-exp",
        tokenpay_base_url=(get("TOKENPAY_BASE_URL") or "https://tokendance.space").rstrip("/"),
        tokenpay_gateway_url=(get("TOKENPAY_GATEWAY_URL") or "https://tokendance.space/gateway/v1").rstrip("/"),
        tokenpay_app_url=TOKENPAY_APPLICATION_URL,
        tokenpay_key_name=get("TOKENPAY_KEY_NAME") or "签了吗",
        tokenpay_callback_url=get("TOKENPAY_CALLBACK_URL") or f"http://127.0.0.1:{DEFAULT_PORT}/tokenpay/oauth/callback",
        tokenpay_frontend_path=get("TOKENPAY_FRONTEND_PATH") or "/app/sign-demo-white-v2.html",
        tokenpay_api_key=get("TOKENPAY_API_KEY"),
        tokenpay_model=get("TOKENPAY_MODEL") or "deepseek-v4.1-flash-1214",
        tokenpay_vision_model=get("TOKENPAY_VISION_MODEL") or "deepseek-v4.1-flash-1214",
        tokenpay_test_mode=get("TOKENPAY_TEST_MODE").strip().lower() in {"1", "true", "yes", "on"},
    )
