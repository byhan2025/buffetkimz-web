#!/usr/bin/env python3
"""주제 허브·글 상세 기둥 라이브 캡처 (2026-11-30).

배포 뒤 실제 gh-pages 화면을 1440·390으로 남기고, 가로 넘침을 함께 잰다.
캡처: reports/buffetkimz-web/topics-hub-20261130/live/
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from browser_env import ensure_browser_libs  # noqa: E402

ensure_browser_libs()
from playwright.sync_api import sync_playwright  # noqa: E402

OUT = Path("/workspace/reports/buffetkimz-web/topics-hub-20261130/live")
BASE = "https://byhan2025.github.io/buffetkimz-web"
TARGETS = [
    ("topics-index", "/topics/"),
    ("topics-insurance", "/topics/insurance/"),
    ("topics-pension", "/topics/pension/"),
    ("topics-philosophy", "/topics/philosophy/"),
    ("post-tia", "/posts/insurance-tia-transient-ischemic-attack/"),
    ("posts-category-insurance", "/posts/insurance/"),
]


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    bad = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width, height in ((1440, 1000), (390, 844), (320, 720)):
            ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR")
            page = ctx.new_page()
            for name, path in TARGETS:
                page.goto(f"{BASE}{path}", wait_until="networkidle")
                page.evaluate(
                    "async()=>{for(let y=0;y<document.body.scrollHeight;y+=700){window.scrollTo(0,y);await new Promise(r=>setTimeout(r,90));}window.scrollTo(0,0);}"
                )
                page.wait_for_timeout(500)
                over = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                page.screenshot(path=str(OUT / f"{name}-{width}.png"))
                page.screenshot(path=str(OUT / f"{name}-{width}-full.png"), full_page=True)
                if name == "post-tia":
                    page.evaluate(
                        """()=>{const el=document.querySelector('[data-post-sidebar]')||document.querySelector('[data-post-sidebar-mobile-rail]');const r=el.getBoundingClientRect();window.scrollTo(0, window.scrollY + r.top - 70);}"""
                    )
                    page.wait_for_timeout(400)
                    page.screenshot(path=str(OUT / f"{name}-rail-{width}.png"))
                print(f"{width} {path} 넘침 {over}px")
                if over and over > 1:
                    bad += 1
            ctx.close()
        browser.close()
    print("넘침 페이지", bad)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
