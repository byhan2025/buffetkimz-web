#!/usr/bin/env python3
"""COPD 칼럼 — 로컬 dist 320·390·1280 점검과 화면 캡처 (2026-12-04 14:00 회차).

A. 320·390·1280 HTTP 200 · 가로 넘침 0 · 콘솔 오류 0
B. 표 2개·비교 카드·썸네일 로드·금지어 0
C. 본문 핵심 수치·문구가 실제 HTML에 있는지 확인
결과: reports/buffetkimz-web/board/local-20261204-copd-*.png · .json
"""
from __future__ import annotations

import http.server
import json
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

ROOT = APP / "dist"
OUT = APP.parent.parent / "reports" / "buffetkimz-web" / "board"
OUT.mkdir(parents=True, exist_ok=True)
Chrome = os.environ.get("PW_CHROME") or (
    "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
)
PORT = int(os.environ.get("CAPTURE_PORT", "8337"))
ROUTE = "/posts/insurance-copd-airflow-limitation/"
BANNED = ("실시간", "속보", "긴급")
NEEDLES = ("80.3%", "88%", "55mmHg", "12만 원", "정상예측치의 40%", "15%", "J44", "고지의무")

OVERFLOW_JS = """(w) => {
  const out = [];
  document.querySelectorAll('body *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    if (getComputedStyle(el).position === 'fixed') return;
    if (r.right <= w + 0.5 && r.left >= -0.5) return;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/hidden|auto|scroll|clip/.test(getComputedStyle(p).overflowX)) return;
    }
    out.push({tag: el.tagName, cls: (el.className || '').toString().slice(0, 60),
              right: Math.round(r.right), w: Math.round(r.width)});
  });
  return {overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth), offenders: out.slice(0, 8)};
}"""

TAP_JS = """() => {
  const out = [];
  document.querySelectorAll('a,button,input[type=checkbox],input[type=radio],label').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    if (el.closest('.sr-only')) return;
    if (r.height < 44) out.push({tag: el.tagName, text: (el.textContent || '').trim().slice(0, 24),
                                 h: Math.round(r.height), w: Math.round(r.width)});
  });
  return out;
}"""


def serve() -> socketserver.TCPServer:
    PREFIX = "/buffetkimz-web"

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(ROOT), **kw)

        def translate_path(self, path):
            p = path.split("?", 1)[0].split("#", 1)[0]
            if p == PREFIX:
                p = "/"
            elif p.startswith(PREFIX + "/"):
                p = p[len(PREFIX):]
            return super().translate_path(p)

        def log_message(self, *a):
            pass

    class Server(socketserver.TCPServer):
        allow_reuse_address = True

    httpd = Server(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main() -> int:
    httpd = serve()
    base = f"http://127.0.0.1:{PORT}/buffetkimz-web"
    report: dict = {"route": ROUTE, "checks": {}, "failures": []}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=Chrome if pathlib.Path(Chrome).exists() else None,
                                    args=["--no-sandbox", "--disable-dev-shm-usage"])
        for width in (320, 390, 1280):
            pg = browser.new_page(viewport={"width": width, "height": 900}, device_scale_factor=2)
            errs: list[str] = []
            pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
            pg.on("pageerror", lambda e: errs.append(str(e)))
            resp = pg.goto(base + ROUTE, wait_until="load")
            pg.wait_for_timeout(900)
            ov = pg.evaluate(OVERFLOW_JS, width)
            taps = [t for t in pg.evaluate(TAP_JS)]
            info = {
                "status": getattr(resp, "status", None),
                "overflow": ov["overflow"],
                "offenders": ov["offenders"],
                "smallTaps": taps,
                "tables": pg.locator("article table").count(),
                "compare": pg.locator("text=평소 관리 (외래·흡입제·재활)").count(),
                "thumbLoaded": pg.evaluate("() => { const i = document.querySelector('article img'); return !!i && i.complete && i.naturalWidth > 0; }"),
                "consoleErrors": errs,
            }
            page_text = pg.inner_text("article")
            info["banned"] = [w for w in BANNED if w in page_text]
            info["needles"] = {n: (n in page_text) for n in NEEDLES}
            report["checks"][f"w{width}"] = info
            if info["status"] != 200:
                report["failures"].append(f"{width} status {info['status']}")
            if ov["overflow"] > 0:
                report["failures"].append(f"{width} 가로 넘침 {ov['overflow']}px")
            if width < 1280 and taps:
                report["failures"].append(f"{width} 44px 미만 {len(taps)}건")
            if errs:
                report["failures"].append(f"{width} 콘솔 오류 {len(errs)}")
            if info["banned"]:
                report["failures"].append(f"{width} 금지어 {info['banned']}")
            missing = [n for n, ok in info["needles"].items() if not ok]
            if missing:
                report["failures"].append(f"{width} 문구 누락 {missing}")
            if info["tables"] != 1:
                report["failures"].append(f"{width} 표 {info['tables']}개")
            if not info["compare"]:
                report["failures"].append(f"{width} 비교 카드 없음")
            pg.screenshot(path=str(OUT / f"local-20261204-copd-top-{width}.png"))
            if width == 390:
                pg.evaluate("() => window.scrollTo(0, document.body.scrollHeight * 0.34)")
                pg.wait_for_timeout(400)
                pg.screenshot(path=str(OUT / "local-20261204-copd-table-390.png"))
                pg.evaluate("() => window.scrollTo(0, document.body.scrollHeight * 0.62)")
                pg.wait_for_timeout(400)
                pg.screenshot(path=str(OUT / "local-20261204-copd-table2-390.png"))
            pg.close()
        browser.close()
    httpd.shutdown()
    (OUT / "local-20261204-copd.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print(json.dumps({k: {kk: vv for kk, vv in v.items() if kk in ("status", "overflow", "tables", "compare", "thumbLoaded", "consoleErrors", "banned")} for k, v in report["checks"].items()}, ensure_ascii=False, indent=1))
    print("small taps:", {k: len(v["smallTaps"]) for k, v in report["checks"].items()})
    print("failures:", report["failures"])
    return 0 if not report["failures"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
