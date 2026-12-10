#!/usr/bin/env python3
"""2026-12-10 19:15 회차 — 새 글 로컬 캡처 (390·1280).

재는 것: HTTP 200 · 콘솔 오류 0 · 가로 넘침 0 · 표 개수 · 비교 카드 · 출처 링크 수 · 썸네일 로드 · FAQ · 금지어
사용:  python3 scripts/capture_post_20261210_1915.py
결과:  /workspace/reports/buffetkimz-web/post-20261210-1915/{m390,d1280}-post.png · capture.json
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

SLUG = "inheritance-deduction-and-prior-gift-10yr-2026"
OUT = pathlib.Path("/workspace/reports/buffetkimz-web/post-20261210-1915")
OUT.mkdir(parents=True, exist_ok=True)
CHROME = os.environ.get("PW_CHROME") or (
    "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
)
PREFIX = "/buffetkimz-web"
PORT = int(os.environ.get("POST_PORT", "8384"))
BASE = f"http://127.0.0.1:{PORT}{PREFIX}"

mimetypes.add_type("image/webp", ".webp")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(APP / "dist"), **kw)

    def translate_path(self, path):
        q = path.split("?", 1)[0].split("#", 1)[0]
        if q == PREFIX:
            q = "/"
        elif q.startswith(PREFIX + "/"):
            q = q[len(PREFIX):]
        return super().translate_path(q)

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
            """() => {
              const tables = Array.from(document.querySelectorAll('article table, table'));
              const t0 = tables[0];
              const cs = t0 ? getComputedStyle(t0) : null;
              const text = document.body.innerText;
              return {
                overflow: document.documentElement.scrollWidth - window.innerWidth,
                tableCount: tables.length,
                firstTableRows: t0 ? t0.querySelectorAll('tr').length : 0,
                firstTableDisplay: cs ? cs.display : null,
                h1: (document.querySelector('h1')?.innerText || '').trim(),
                cmp: !!document.querySelector('[class*=compare], [data-compare]'),
                thumb: Array.from(document.images).some(i => i.currentSrc.includes('inheritance-deduction') && i.naturalWidth > 0),
                extLinks: Array.from(document.querySelectorAll('a[href^=http]')).filter(a => !a.href.includes('byhan2025') && !a.href.includes('buffetkimz.com')).length,
                faq: !!document.querySelector('script[type="application/ld+json"]') && text.length > 0,
                banned: ['실시간','속보','긴급'].filter(w => text.includes(w)),
                marks: (text.match(/\\*\\*/g) || []).length,
                keyNumbers: ['8억 5,714만','3억 4,286만','4,166만','970만','4억 5,000만','2억 5,000만'].filter(k => text.includes(k)),
                disclaimer: !!document.querySelector('[data-post-disclaimer]')
              };
            }"""
        )
        name = "m390" if width == 390 else "d1280"
        page.screenshot(path=str(OUT / f"{name}-post.png"), full_page=False)
        page.evaluate("() => { const t = document.querySelector('table'); if (t) t.scrollIntoView({block:'center'}); }")
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / f"{name}-table.png"), full_page=False)
        page.evaluate("() => { const c = document.querySelector('[class*=compare], [data-compare]'); if (c) c.scrollIntoView({block:'center'}); }")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"{name}-compare.png"), full_page=False)
        page.evaluate("() => window.scrollTo(0, 620)")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"{name}-intro.png"), full_page=False)
        stats.update({"status": resp.status if resp else None, "consoleErrors": errors})
        report["viewports"][str(width)] = stats
        page.close()
    browser.close()

ok = all(
    v["status"] == 200
    and not v["consoleErrors"]
    and v["overflow"] <= 0
    and v["tableCount"] >= 4
    and v["thumb"]
    and v["cmp"]
    and not v["banned"]
    and v["marks"] == 0
    and len(v["keyNumbers"]) >= 4
    and v["disclaimer"]
    for v in report["viewports"].values()
)
report["pass"] = ok
path = OUT / "capture.json"
path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(report, ensure_ascii=False, indent=2))
print(("PASS" if ok else "FAIL") + f" — {path}")
sys.exit(0 if ok else 1)
