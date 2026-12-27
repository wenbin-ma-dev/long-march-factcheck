@echo off
cd /d "%~dp0"
if not exist ".env" if exist ".env.example" echo [提示] 未找到 .env，将以服务端史料检索模式运行。
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -B guide.py
) else (
  python -B guide.py
)
pause
