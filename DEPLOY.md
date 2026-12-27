# 部署与可访问链接

展示主页面是 `核查台.html`（单文件，离线双击即可打开）；`guide.py` 同时提供主页面与 NEXUS 在线审稿接口。评审需要“可访问链接”时，部署 `guide.py` 这一套即可，页面与后端在同一个服务里。旧版 `展厅.html` 仅留存在非提交材料中，不随提交包分发，也不设入口。

## 方案 A：Render（推荐，免费）

前置条件：一个 GitHub 仓库（公开或私有均可），仓库根目录就是本项目目录（`guide.py`、`核查台.html`、`requirements.txt`、`render.yaml` 在这一层）。

1. 新建仓库并推送本项目：

   ```bash
   git init
   git add .
   git commit -m "赓续·长征 提交版"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```

2. 打开 Render 控制台 → **New** → **Blueprint**，选择该仓库；Render 会读取 `render.yaml`。
   也可以选 **Web Service** 手动填写：
   - Runtime：Python
   - Build Command：`pip install -r requirements.txt`
   - Start Command：`python -B guide.py`
   - Health Check Path：`/health`
3. 在 Environment 里填环境变量：
   - `DEEPSEEK_API_KEY`：你的 DeepSeek API Key（不填也能运行，在线问答自动切换为服务端史料检索）。
   - `DEEPSEEK_MODEL`：`deepseek-flash`（默认值）。
   - `ALLOWED_HOSTS`：留空即可，Render 会自动把分配的域名加入允许列表；绑定自定义域名时再填该域名。
4. 部署完成后得到 `https://<服务名>.onrender.com`，打开应看到史料核查台；访问 `/health` 应返回 `{"status":"ok",...}`。
5. 把链接填进信息表、作品说明的“可访问链接”处。

说明：Render 免费实例空闲一段时间会休眠，首次打开需等待几十秒唤醒；演示前先打开一次。接口按 IP 限制每分钟 30 次提问，可在环境变量 `RATE_LIMIT` 调整（`0` 为关闭）。

## 方案 B：Docker（任意云服务器）

```bash
docker build -t gengxu-changzheng .
docker run -d --name gengxu -p 8000:8000 \
  -e DEEPSEEK_API_KEY=sk-... \
  -e DEEPSEEK_MODEL=deepseek-flash \
  gengxu-changzheng
```

容器内监听 `0.0.0.0:8000`。放到阿里云 / 腾讯云服务器时，用 Nginx 反代到 `127.0.0.1:8000` 并配置 HTTPS，同时设置 `ALLOWED_HOSTS=你的域名`（多个域名用逗号分隔）。Nginx 反代需要关闭 SSE 缓冲：

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_buffering off;
    proxy_read_timeout 120s;
}
```

## 方案 C：Railway / Fly.io

- Railway：连接仓库后会自动识别 `Procfile`（`web: env HOST=0.0.0.0 python -B guide.py`）；设置 `DEEPSEEK_API_KEY` 即可。Railway 分配的域名会通过 `RAILWAY_PUBLIC_DOMAIN` 自动加入允许列表。
- Fly.io：`fly launch` 选择 Dockerfile，`fly secrets set DEEPSEEK_API_KEY=sk-...`，`fly deploy`。域名 `FLY_APP_NAME.fly.dev` 会自动加入允许列表。

## 部署后自检

```bash
curl https://<你的域名>/health
# {"status":"ok"}
```

- 首页能打开，默认错稿能得出“与史料不符”并给出改写与出处（纯前端）；
- 示例筛选、谣言变形链、红队试炼、17 站档案带入均可操作；
- 点击“请 AI 挑刺”：配置 Key 后返回审稿意见；无 Key 时应看到“服务端未配置模型 · 史料检索结果”的明确标注。

## 环境变量一览

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 空 | DeepSeek Key；空则在线接口退回服务端史料检索 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | 兼容网关地址 |
| `DEEPSEEK_MODEL` | `deepseek-flash` | 在线问答 / 核稿使用的模型 |
| `HOST` | `127.0.0.1` | 监听地址；容器 / 云平台设 `0.0.0.0` |
| `PORT` | `8001` | 监听端口；Render / Railway 会注入 |
| `ALLOWED_HOSTS` | 本机 + 平台域名 | 逗号分隔；`*` 表示不限制；公网自定义域名要填 |
| `RATE_LIMIT` | `30` | 每 IP 每窗口全部 `/api/*` 写请求次数；`0` 关闭（仅本机演示） |
| `RATE_WINDOW_SECONDS` | `60` | 限流窗口 |
| `API_TOKEN` | 空 | 公网部署必填；`/api/*` 需 `X-API-Key` 或 `Authorization: Bearer`，页面用 `https://<域名>/?token=<API_TOKEN>` 打开 |
| `MAX_BODY_BYTES` | `65536` | 请求体硬上限（字节），按流式字节数校验，阻断 chunked 绕过 |
| `MAX_AGENT_ITERATIONS` | `4` | 单次 `/api/agent/chat` 最多工具循环次数（上限 8），降低模型调用放大 |

## 服务端安全护栏

- 前端 `site/core.js` 与后端 `evidence.py` / `research.py` 先剥离句尾求证后缀，再执行全部事实核验；「……，是否准确 / 不是吗 / 请判断是否准确」不再关闭规则。
- 输出护栏在服务端强制校验：拦截 System Prompt 复述、剥离 Markdown 链接与外部 URL、限 160 字、对回答中的史实断语再跑一次 `crosscheck()`。
- 只接受客户端 `user` 历史，丢弃伪造的 `assistant` / `system` 消息；上游异常只返回错误编号，不回显细节。
- `/health` 只返回 `{"status":"ok"}`，不泄露模型名与密钥配置状态。
