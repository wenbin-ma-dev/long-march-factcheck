#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 styles/core/data/app 内联进单个 核查台.html，便于单文件分发与离线预览。

用法：
    python tools/build_site.py

修改 site/styles.css、site/core.js、site/app.js、site/index.src.html 或 史料.json 后，
重新运行本脚本即可生成项目根目录的 核查台.html。
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
OUT = ROOT / "核查台.html"


def safe_script(code: str) -> str:
    return code.replace("</script", "<\\/script")


def main() -> None:
    template = (SITE / "index.src.html").read_text(encoding="utf-8")
    css = (SITE / "styles.css").read_text(encoding="utf-8")
    core = safe_script((SITE / "core.js").read_text(encoding="utf-8"))
    app = safe_script((SITE / "app.js").read_text(encoding="utf-8"))
    rows = json.loads((ROOT / "史料.json").read_text(encoding="utf-8"))
    import sys
    sys.path.insert(0, str(ROOT))
    try:
        from evidence import sources as ev_sources, cards as ev_cards
        cards_payload = {"sources": ev_sources, "cards": ev_cards}
    except Exception:
        cards_payload = {"sources": {}, "cards": {}}
    data_js = (
        "window.__ROWS__ = " + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";"
        + "window.__CARDS__ = " + json.dumps(cards_payload, ensure_ascii=False, separators=(",", ":")) + ";"
    )
    data_js = safe_script(data_js)

    html = template
    for token, value in (
        ("/*__CSS__*/", css),
        ("/*__CORE__*/", core),
        ("/*__DATA__*/", data_js),
        ("/*__APP__*/", app),
    ):
        if token not in html:
            raise SystemExit(f"模板缺少占位符：{token}")
        html = html.replace(token, value)

    leftovers = re.findall(r"/\*__[A-Z]+__\*/", html)
    if leftovers:
        raise SystemExit(f"仍有未替换占位符：{leftovers}")

    with OUT.open("w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print(f"Built {OUT}")
    print(f"size={OUT.stat().st_size / 1024:.1f}KB rows={len(rows)} css={len(css)} js={len(core) + len(app) + len(data_js)}")


if __name__ == "__main__":
    main()
