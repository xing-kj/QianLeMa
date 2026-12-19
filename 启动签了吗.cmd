@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".tmp" mkdir ".tmp"
if not exist ".cache\uv" mkdir ".cache\uv"
if not exist ".cache\python" mkdir ".cache\python"
set "TEMP=%CD%\.tmp"
set "TMP=%CD%\.tmp"
set "UV_CACHE_DIR=%CD%\.cache\uv"
set "UV_PYTHON_INSTALL_DIR=%CD%\.cache\python"
set "UV_PROJECT_ENVIRONMENT=%CD%\.venv312"
where uv >nul 2>nul
if errorlevel 1 (
  echo 未找到 uv。请先安装：https://docs.astral.sh/uv/getting-started/installation/
  pause
  exit /b 1
)
uv sync --locked --python 3.12 --no-dev
if errorlevel 1 goto error
uv run --no-sync python scripts\start.py
if errorlevel 1 pause
goto end
:error
echo 安装签了吗运行依赖失败，请检查网络后重试。
pause
:end
