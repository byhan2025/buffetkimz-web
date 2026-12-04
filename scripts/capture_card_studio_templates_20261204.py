#!/usr/bin/env python3
"""무료 명함 스튜디오 — 템플릿 20종을 각각 1200×1800 PNG로 뽑고 한 장에 모아 본다.

  python3 scripts/capture_card_studio_templates_20261204.py

결과: reports/buffetkimz-web/card-studio-20261204/templates/01-….png ~ 20-….png + contact-sheet.png
"""
from __future__ import annotations

import base64
import http.server
import io
import pathlib
import socketserver
import sys
import threading

APP = pathlib.Path(__file__).resolve().parent.parent
OUT = APP / "reports" / "buffetkimz-web" / "card-studio-20261204" / "templates"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8837


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(APP / "dist"), **kw)

    def log_message(self, *a):
        pass


socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()

sys.path.insert(0, str(APP / "scripts"))
from browser_env import ensure_browser_libs  # noqa: E402

ensure_browser_libs()
from playwright.sync_api import sync_playwright  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{PORT}/apps/card-studio/run/", wait_until="networkidle")
    page.wait_for_function("() => { const c = document.querySelector('canvas'); return c && c.width > 1000; }", timeout=20000)
    page.wait_for_timeout(800)
    tiles = page.locator("button[aria-pressed]").all()
    images: list[tuple[str, Image.Image]] = []
    for i, tile in enumerate(tiles):
        name = tile.inner_text().strip()
        tile.click()
        page.wait_for_timeout(160)
        url = page.evaluate("() => document.querySelector('canvas').toDataURL('image/png')")
        data = base64.b64decode(url.split(",")[1])
        (OUT / f"{i + 1:02d}-{name}.png").write_bytes(data)
        images.append((name, Image.open(io.BytesIO(data))))
    browser.close()
httpd.shutdown()

tw, th = 300, 375
cols, rows = 5, 4
sheet = Image.new("RGB", (cols * tw + (cols + 1) * 10, rows * (th + 28) + 10), "white")
draw = ImageDraw.Draw(sheet)
for i, (name, im) in enumerate(images):
    x = 10 + (i % cols) * (tw + 10)
    y = 10 + (i // cols) * (th + 28)
    sheet.paste(im.resize((tw, th)), (x, y))
    draw.text((x + 4, y + th + 8), f"{i + 1}. {name}", fill="black")
sheet.save(OUT / "contact-sheet.png")
print(f"템플릿 {len(images)}장 · 오류 {len(errors)}건 → {OUT}")
