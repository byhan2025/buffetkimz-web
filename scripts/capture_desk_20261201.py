#!/usr/bin/env python3
"""도구자료실(작업실) 캡처 — PC 바탕화면 / 창 열림 / 시작 메뉴 / 모바일 홈 / 모바일 시트.

`bash scripts/build_with_lock.sh build`로 만든 dist를 임시 서버로 띄워 찍는다.
가로 넘침(document.scrollWidth > innerWidth)과 콘솔 오류도 함께 센다.

  python3 tmp/capture_desk.py            # 기본 세트
  python3 tmp/capture_desk.py --shots    # 같은 세트(별칭, 기존 호출 호환)
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from browser_env import ensure_browser_libs  # noqa: E402

ensure_browser_libs()
from playwright.sync_api import sync_playwright  # noqa: E402

APP = Path("/workspace/apps/buffetkimz-web")
DIST = APP / "dist"
OUT = Path("/workspace/tmp/desk")
PORT = 4391
BASE = f"http://127.0.0.1:{PORT}"


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", str(DIST)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    report: list[dict] = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()

            def shot(name: str, width: int, height: int, steps, scale: float = 1.0) -> None:
                ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=scale, locale="ko-KR")
                page = ctx.new_page()
                errors: list[str] = []
                page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"{BASE}/apps/", wait_until="networkidle")
                page.wait_for_timeout(700)
                if steps:
                    steps(page)
                    page.wait_for_timeout(650)
                page.screenshot(path=str(OUT / f"{name}.png"))
                metrics = page.evaluate(
                    """() => ({
                        scrollW: document.documentElement.scrollWidth,
                        innerW: window.innerWidth,
                        h1: [...document.querySelectorAll('h1')].map(h => h.textContent.trim()),
                        openWins: document.querySelectorAll('[data-win]:not([hidden])').length,
                        tabs: document.querySelectorAll('.dw-tab').length,
                    })"""
                )
                report.append({"shot": name, "size": [width, height], "errors": errors, **metrics})
                ctx.close()

            # ① PC 바탕화면 기본
            shot("pc-default", 1440, 900, None)
            # ② 창 두 개 열린 상태(하나는 최소화 대기)
            def open_two(page):
                page.evaluate("""() => {
                    document.querySelector('[data-desk-app="pension-tax"]').click();
                    document.querySelector('[data-desk-app="silson-compare"]').click();
                }""")
                page.wait_for_timeout(600)

            shot("pc-window", 1440, 900, open_two)
            # ③ 시작 메뉴
            shot("pc-start", 1440, 900, lambda page: (page.click("[data-start-btn]"), page.wait_for_timeout(400)))
            # ④ 모바일 홈
            shot("mobile-home", 390, 844, None, scale=2)
            # ⑤ 모바일 시트
            shot(
                "mobile-sheet",
                390,
                844,
                lambda page: (page.click('[data-app="silson-compare"]'), page.wait_for_timeout(600)),
                scale=2,
            )
            # ⑥ 데스크톱 중간 폭 점검
            shot("pc-1280", 1280, 800, None)
            shot("pc-1024", 1024, 768, None)
            shot("pc-768", 768, 900, None)
            # ⑥ 320 넘침 점검
            shot("mobile-320", 320, 720, None, scale=2)
            # ⑦ PC에서 모바일 미리보기
            shot("pc-preview", 1440, 900, lambda page: (page.click('[data-mode-to="phone"]'), page.wait_for_timeout(500)))

            browser.close()
    finally:
        server.terminate()

    print(json.dumps(report, ensure_ascii=False, indent=2))
    bad = [r for r in report if r["errors"] or r["scrollW"] > r["innerW"]]
    print("\nOVERFLOW/ERROR:", len(bad))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
