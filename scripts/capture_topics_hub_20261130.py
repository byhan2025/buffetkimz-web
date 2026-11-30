#!/usr/bin/env python3
"""주제 허브·글 상세 기둥 캡처 (2026-11-30) — 로컬 dist를 1440·390·320으로 남긴다.

가로 넘침(document.scrollWidth > innerWidth)과 콘솔 오류도 함께 세어 JSON으로 남긴다.

먼저 도메인 루트 빌드를 해 둔다: `bash scripts/build_with_lock.sh build`
  (배포 직후의 dist는 /buffetkimz-web/ 접두가 붙은 서브패스 빌드라 이 스크립트가 서빙하는
   루트 주소에서 자산이 404가 난다. 그 상태를 만나면 아래에서 먼저 멈춘다.)
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from browser_env import ensure_browser_libs  # noqa: E402

ensure_browser_libs()
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
OUT = Path("/workspace/reports/buffetkimz-web/topics-hub-20261130/shots")
PORT = 4371
BASE = f"http://127.0.0.1:{PORT}"

TARGETS = [
    ("topics-index", "/topics/"),
    ("topics-insurance", "/topics/insurance/"),
    ("topics-pension", "/topics/pension/"),
    ("topics-philosophy", "/topics/philosophy/"),
    ("posts-category-insurance", "/posts/insurance/"),
    ("post-tia", "/posts/insurance-tia-transient-ischemic-attack/"),
    ("post-emergency-fund", "/posts/finance-emergency-fund-3-6/"),
]
SIZES = [(1440, 1000), (390, 844), (320, 720)]


def main() -> int:
    index = DIST / "index.html"
    if index.is_file() and "/buffetkimz-web/_astro" in index.read_text(encoding="utf-8"):
        print("dist가 서브패스 빌드입니다. 먼저 `bash scripts/build_with_lock.sh build`로 도메인 루트 빌드를 하세요.")
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    report = []
    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", str(DIST)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for width, height in SIZES:
                ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR")
                page = ctx.new_page()
                errors: list[str] = []
                page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
                for name, path in TARGETS:
                    errors.clear()
                    page.goto(f"{BASE}{path}", wait_until="networkidle")
                    page.wait_for_timeout(400)
                    over = page.evaluate(
                        "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})"
                    )
                    page.screenshot(path=str(OUT / f"{name}-{width}.png"), full_page=False)
                    page.screenshot(path=str(OUT / f"{name}-{width}-full.png"), full_page=True)
                    report.append(
                        {
                            "name": name,
                            "path": path,
                            "width": width,
                            "overflow": over["sw"] > over["iw"] + 1,
                            "scrollWidth": over["sw"],
                            "innerWidth": over["iw"],
                            "console_errors": list(errors),
                        }
                    )
                ctx.close()
            browser.close()
    finally:
        server.terminate()
    (OUT.parent / "capture-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    bad = [r for r in report if r["overflow"] or r["console_errors"]]
    print(f"saved {len(list(OUT.glob('*.png')))} shots · 문제 {len(bad)}건")
    for r in bad:
        print(r)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
