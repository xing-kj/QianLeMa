# 签了吗

签之前，先看清。签了吗把租住要求、合同条款和沟通记录放在一起，帮助你逐项核对并整理需要确认的问题。它提供信息整理和风险提示，不替代法律意见。

## 当前功能

- 租住要求卡片与本机租约档案
- 合同照片与聊天截图文字识别
- 合同审查、检查结果归档和继续追问
- 可选录音上传与转写
- TokenDance OAuth 钱包、余额、充值、兑换与应用分润价目查询
- 两个演示页：产品介绍、签签动效展示

## 运行环境

- Windows 10/11
- [uv](https://docs.astral.sh/uv/getting-started/installation/)
- Python 3.12 或更新版本；若本机没有合适的 Python，uv 会下载到本项目 `.cache/python/`
- TokenDance 账号用于正式模型调用
- SiliconFlow API Key 为可选项，仅录音转写需要

前端静态页面、Vue 浏览器运行库、后端与演示素材均已包含在仓库中。无需 Node.js、npm 或前端构建。

## 快速启动

1. 安装 uv。
2. 克隆你发布到 GitHub 后的仓库并进入目录，将 `<GitHub 仓库地址>` 替换为自己的仓库地址：

   ```powershell
   git clone <GitHub 仓库地址>
   cd qianle-app
   ```

3. 双击根目录的 `启动签了吗.cmd`。脚本会把 uv 下载的 Python、依赖缓存、虚拟环境与临时文件放在项目的 `.cache/`、`.venv312/` 和 `.tmp/`，安装依赖、启动本机服务并打开工作台。
4. 首次使用时，在工作台的 Token 钱包中连接 TokenDance 并确认授权。

默认访问地址为 <http://127.0.0.1:8310/>。本项目使用 `8310` 端口，与原工作台的 `8300` 端口分开。

## 可选录音转写配置

复制 `.env.example` 为 `.env`，填写自己的 SiliconFlow Key：

```dotenv
ASR_API_KEY=你的_SiliconFlow_API_Key
```

保存后重新启动程序。未填写时，合同图片、合同审查和聊天功能仍可通过 TokenDance 使用；录音转写会提示需要配置 ASR Key。

## 页面

| 页面 | 地址 |
| --- | --- |
| 签了吗工作台 | <http://127.0.0.1:8310/> |
| 页面展示索引 | <http://127.0.0.1:8310/app/demos/> |
| 产品介绍 | <http://127.0.0.1:8310/app/demos/product-intro.html> |
| 签签动效展示 | <http://127.0.0.1:8310/app/demos/mascot-gallery.html> |

演示页使用的动画脚本、CSS、吉祥物组件和视频均已随仓库提供。

## 项目结构

```text
frontend/                   Vue 工作台页面、组件、样式与素材
frontend/demos/              产品介绍与签签动效展示
frontend/assets/             工作台吉祥物图片与视频
src/qianle_app/              FastAPI、TokenDance 与录音转写后端
scripts/start.py             健康检查与启动入口
tests/                       后端、钱包和独立部署测试
data/                        本机 SQLite 凭据、支付会话和用户档案
.env                         可选的本机 ASR 配置
```

## 本机资料与安全

- `.env`、`.venv/`、`.tmp/`、`.cache/` 和 `data/` 都由 `.gitignore` 排除，不会随 Git 发布。
- TokenDance OAuth Key 由后端在当前 Windows 用户下通过 DPAPI 加密，保存在 `data/jobs.sqlite`。
- 用户上传的合同、录音、聊天截图及归档保留在当前浏览器的 IndexedDB，不会放入仓库。
- 新项目使用独立的 IndexedDB 名称，与旧工作台浏览器档案分开。
- 新仓库不包含任何人的 TokenDance 或 ASR API Key。每位使用者都应使用自己的账号和 Key。
- TokenDance 模型、OAuth 与请求归因使用签了吗应用地址：<https://tokendance.space/apps/01MA6J915H9HWM9YW4H4ZYY2F3>。

## 开发与测试

在 PowerShell 中：

```powershell
New-Item -ItemType Directory -Force .tmp, .cache\uv, .cache\python | Out-Null
$env:TEMP = "$PWD\.tmp"
$env:TMP = "$PWD\.tmp"
$env:UV_CACHE_DIR = "$PWD\.cache\uv"
$env:UV_PYTHON_INSTALL_DIR = "$PWD\.cache\python"
$env:UV_PROJECT_ENVIRONMENT = "$PWD\.venv312"
$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD = "1"
uv sync --locked --python 3.12 --group dev
uv run --locked --python 3.12 python -m pytest -q tests
node --check frontend\qian-service.js
node --check frontend\qian-tokenpay.js
```

详细的第三方组件与素材说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 常见问题

### 8310 端口已被占用

关闭正在使用该端口的进程后再启动。当前版本固定使用本机 8310 端口，TokenDance OAuth 回调地址也固定指向此端口。

### Token 钱包提示需要重新授权

当前 Key 的 App URL 必须和签了吗正式应用一致。点击钱包中的重新授权按钮，并在 TokenDance 页面确认新授权。

### 图片可以识别，但录音不能转写

图片与文本请求使用 TokenDance；录音转写使用可选配置的 SiliconFlow ASR。按上方说明设置 `ASR_API_KEY` 后重新启动即可。
