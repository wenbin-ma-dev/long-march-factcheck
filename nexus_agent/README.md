# NEXUS Agent 底座（固定副本）

来源：https://github.com/wenbin-ma-dev/nexus-agent ，提交 `9e277cc2dce84eaf1fb86a4d74b144556f866667`（2026-12-25）。

本目录只保留运行《赓续·长征》所需的后端 `agent_server.py` 与上游说明 `README.upstream.md`。
上游仓库另含通用前端 `index.html`、Dify DSL、Playwright 演示录制脚本，作品链路不使用，未拷入。

作品对底座的改造全部集中在项目根目录 `guide.py`：覆盖 `SYSTEM_PROMPT`、`TOOLS`、`run_tool`，
并收紧 `TrustedHostMiddleware`；`execute_python` 等通用工具不在作品链路内。
