#!/usr/bin/env python3
"""2026-12-26 16:40 회차 — 칼럼 16회차 로컬 캡처(390·1280).

재는 것: HTTP 200 · 콘솔 오류 0 · 가로 넘침 0 · 표 행/열 · 썸네일 로드 · h1 · 출처 링크 수
사용:  python3 scripts/capture_post_20261226_column16.py
결과:  /workspace/reports/buffetkimz-web/column-16-capture/{m390,d1280}-post.png · capture.json
"""
from __future__ import annotations

import http.server
import json
import mimetypes
import os
import pathlib
import socketserver
import sys
import threading

APP = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / "scripts"))
from browser_env import ensure_browser_libs  # noqa: E402

ensure_browser_libs()

from playwright.sync_api import sync_playwright  # noqa: E402

SLUG = "column-16-instagram-reels-45-percent-under-one-day-2026"
OUT = pathlib.Path("/workspace/reports/buffetkimz-web/column-16-capture")
OUT.mkdir(parents=True, exist_ok=True)
CHROME = os.environ.get("PW_CHROME") or (
    "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
)
PORT = int(os.environ.get("POST_PORT", "8378"))
BASE = f"http://127.0.0.1:{PORT}"

mimetypes.add_type("image/webp", ".webp")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(APP / "dist"), **kw)

    def log_message(self, *a):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


threading.Thread(target=Server(("127.0.0.1", PORT), Handler).serve_forever, daemon=True).start()

URL = f"{BASE}/posts/{SLUG}/"
report: dict = {"url": URL, "viewports": {}}

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, args=["--disable-dev-shm-usage"])
    for width, height in ((390, 844), (1280, 900)):
        page = browser.new_page(viewport={"width": width, "height": height})
        errors: list[str] = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        resp = page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(700)
        stats = page.evaluate(
            """(slug) => {
              const tables = Array.from(document.querySelectorAll('article table, table'));
              const t0 = tables[0];
              return {
                overflow: document.documentElement.scrollWidth - window.innerWidth,
                tableCount: tables.length,
                firstTableRows: t0 ? t0.querySelectorAll('tr').length : 0,
                firstTableCols: t0 ? t0.querySelectorAll('tr')[0].children.length : 0,
                h1: (document.querySelector('h1')?.innerText || '').trim(),
                thumb: Array.from(document.images).some(i => i.currentSrc.includes(slug) && i.naturalWidth > 0),
                marks: document.querySelectorAll('mark').length,
                blockquotes: document.querySelectorAll('blockquote').length,
                h2: document.querySelectorAll('article h2').length,
                extLinks: Array.from(document.querySelectorAll('a[href^="http"]')).filter(a => !a.href.includes('byhan2025') && !a.href.includes('buffetkimz.com')).length,
                bodyFontSize: getComputedStyle(document.querySelector('article p') || document.body).fontSize
              };
            }""",
            SLUG,
        )
        page.screenshot(path=str(OUT / f"{'m390' if width == 390 else 'd1280'}-post.png"), full_page=False)
        page.locator('article table').first.scroll_into_view_if_needed()
        page.wait_for_timeout(600)
        page.screenshot(path=str(OUT / f"{'m390' if width == 390 else 'd1280'}-table.png"), full_page=False)
        stats.update({"status": resp.status if resp else None, "consoleErrors": errors})
        report["viewports"][str(width)] = stats
        page.close()
    browser.close()

ok = all(
    v["status"] == 200
    and not v["consoleErrors"]
    and v["overflow"] <= 0
    and v["tableCount"] >= 3
    and v["thumb"]
    and v["marks"] == 3
    and v["blockquotes"] == 1
    for v in report["viewports"].values()
)
report["pass"] = ok
path = OUT / "capture.json"
path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(report, ensure_ascii=False, indent=2))
print(("PASS" if ok else "FAIL") + f" — {path}")
sys.exit(0 if ok else 1)
