@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动星光圣诞手势贺卡本地服务…
python serve.py
if errorlevel 1 (
  echo 未检测到 python，请确认已安装 Python 3，或使用 VS Code Live Server 打开 index.html
  pause
)
