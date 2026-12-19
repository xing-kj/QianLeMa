from __future__ import annotations

import json
import urllib.error
import urllib.request
import webbrowser
from threading import Timer

from qianle_app import main
from qianle_app.config import DEFAULT_PORT


def start() -> None:
    health_url = f"http://127.0.0.1:{DEFAULT_PORT}/rental-review/health"
    page_url = f"http://127.0.0.1:{DEFAULT_PORT}/"
    try:
        with urllib.request.urlopen(health_url, timeout=2) as response:
            health = json.load(response)
        provider = health.get("white_v2_provider")
        if provider == "reauthorize_required":
            print("Token 钱包仍绑定旧 App URL；请在工作台里重新授权签了吗应用。")
        elif provider == "tokendance":
            print(f"签了吗正在使用 TokenDance：{health.get('model')}。")
        else:
            print("签了吗已运行；请在工作台打开 Token 钱包并连接 TokenDance。")
        print(f"工作台：{page_url}")
        webbrowser.open(page_url)
        return
    except (OSError, ValueError, urllib.error.URLError):
        pass

    print(f"签了吗正在启动。浏览器即将打开：{page_url}")
    Timer(1.0, webbrowser.open, args=(page_url,)).start()
    main()


if __name__ == "__main__":
    start()
