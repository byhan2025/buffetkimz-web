#!/usr/bin/env python3
"""320px 한 폭만 재는 빠른 점검 — 새 글 가로 넘침·터치 타깃."""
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

SLUG = sys.argv[1] if len(sys.argv) > 1 else "inheritance-deduction-and-prior-gift-10yr-2026"
PREFIX = "/buffetkimz-web"
PORT = int(os.environ.get("POST_PORT", "8389"))
CHROME = os.environ.get("PW_CHROME") or (
    "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
)
mimetypes.add_type("image/webp", ".webp")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(APP / "dist"), **kw)

    def translate_path(self, path):
        q = path.split("?", 1)[0].split("#", 1)[0]
        if q.startswith(PREFIX):
            q = q[len(PREFIX):] or "/"
        return super().translate_path(q)

    def log_message(self, *a):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


threading.Thread(target=Server(("127.0.0.1", PORT), Handler).serve_forever, daemon=True).start()

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, args=["--disable-dev-shm-usage"])
    pg = b.new_page(viewport={"width": 320, "height": 720})
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    r = pg.goto(f"http://127.0.0.1:{PORT}{PREFIX}/posts/{SLUG}/", wait_until="networkidle")
    pg.wait_for_timeout(600)
    out = pg.evaluate(
        """() => {
          const doc = document.documentElement;
          const off = [];
          document.querySelectorAll('article *').forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.right > window.innerWidth + 1) off.push((el.tagName + ' ' + (el.className||'')).slice(0,60) + ' ' + Math.round(r.right));
          });
          const small = Array.from(document.querySelectorAll('article a, article button')).filter(e => {
            const r = e.getBoundingClientRect();
            return r.height > 0 && r.height < 44 && r.width > 0;
          }).map(e => (e.innerText||'').trim().slice(0,20) + ' ' + Math.round(e.getBoundingClientRect().height));
          return {overflow: doc.scrollWidth - window.innerWidth, offenders: off.slice(0,6), smallTaps: small.slice(0,6)};
        }"""
    )
    out.update({"status": r.status if r else None, "consoleErrors": errs})
    pg.screenshot(path=f"/workspace/reports/buffetkimz-web/post-20261210-1915/m320-post.png")
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=2))
sys.exit(0 if out["overflow"] <= 0 and not errs and out["status"] == 200 else 1)
