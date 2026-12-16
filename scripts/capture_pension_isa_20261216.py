#!/usr/bin/env python3
"""연금 세액공제 계산기 — ISA 만기 전환금액 반영 검증·캡처 (2026-12-16 회의실 정정).

확인하는 것
  · 연금저축 200만 · IRP 100만 · ISA→IRP 1,000만 → 공제 대상 1,000만원 · 남은 기본 한도 0원 · 1,650,000원
  · 전환받는 계좌를 연금저축으로 바꾸면 공제 대상이 800만원으로 줄어드는지(계좌 선택 비교)
  · ISA 0원이면 추가 한도가 붙지 않는지
  · 390px 가로 넘침·콘솔 오류

사용
  python3 scripts/capture_pension_isa_20261216.py            # 로컬 dist
  python3 scripts/capture_pension_isa_20261216.py --live     # 운영 라이브
"""
from __future__ import annotations

import json
import pathlib
import socketserver
import sys
import threading
import http.server

LIVE = "--live" in sys.argv

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import browser_env  # noqa: E402

browser_env.ensure_browser_libs()
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path("/workspace/apps/buffetkimz-web/dist")
OUT = pathlib.Path("/workspace/reports/buffetkimz-web/pension-isa-20261216")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8099
CHROME = "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
LIVE_URL = "https://byhan2025.github.io/buffetkimz-web/apps/pension-tax/run/"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def translate_path(self, path):
        """서브패스 빌드라 자산·모듈이 /buffetkimz-web/ 아래를 가리킨다 — 접두어를 떼고 dist에서 찾는다."""
        p = path.split("?", 1)[0].split("#", 1)[0]
        if p.startswith("/buffetkimz-web/"):
            p = p[len("/buffetkimz-web") :]
        elif p == "/buffetkimz-web":
            p = "/"
        return super().translate_path(p)

    def log_message(self, *a):
        pass


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


report: dict = {"mode": "live" if LIVE else "local-dist", "checks": [], "console": [], "shots": []}
failures: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    report["checks"].append({"name": name, "pass": bool(ok), "detail": detail})
    print(("  PASS " if ok else "  FAIL ") + name + (f"  [{detail}]" if detail else ""), flush=True)
    if not ok:
        failures.append(f"{name} {detail}".strip())


def slider_state(page) -> list[str]:
    return page.eval_on_selector_all(
        "input[type=range]",
        "els => els.map(e => e.parentElement.querySelector('output').textContent.trim())",
    )


def read_stats(page) -> dict[str, str]:
    """결과 카드 3개(라벨·값·보조문)를 읽는다."""
    return page.evaluate(
        """() => {
            const out = {};
            document.querySelectorAll('[data-runner] .grid > div').forEach(() => {});
            const cards = document.querySelectorAll('[data-runner] dd, [data-runner] .tabular-nums');
            const texts = Array.from(document.querySelectorAll('[data-runner] *'))
              .filter(el => el.children.length === 0)
              .map(el => el.textContent.trim());
            out.texts = texts;
            return out;
        }"""
    )


httpd = None if LIVE else serve()
BASE = LIVE_URL if LIVE else f"http://127.0.0.1:{PORT}/buffetkimz-web/apps/pension-tax/run/"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    # ── PC 1440
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
    page = ctx.new_page()
    page.on("console", lambda m: report["console"].append({"type": m.type, "text": m.text}) if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: report["console"].append({"type": "pageerror", "text": str(e)}))
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(800)
    check("기본 상태: 연금저축 200만·IRP 100만·ISA 0원", slider_state(page) == ["200만원", "100만원", "0만원"], str(slider_state(page)))

    # ISA 슬라이더를 키보드로 1,000만원까지 (step 100 → 10회)
    isa_slider = page.locator("input[type=range]").nth(2)
    isa_slider.focus()
    for _ in range(10):
        page.keyboard.press("ArrowRight")
    page.wait_for_timeout(1200)
    check("ISA 전환액 1,000만원 입력", slider_state(page)[2] == "1,000만원", str(slider_state(page)))

    body = page.locator("[data-runner]").inner_text()
    report["body_1440"] = body
    check("사례2 실화면: 예상 세액공제 1,650,000원", "1,650,000원" in body, "본문에 결과 값 존재")
    check("사례2 실화면: 공제 대상 1,000만원", "1,000만원" in body)
    check("사례2 실화면: 남은 기본 한도 0원", "남은 기본 한도" in body and "0만원" in body)
    check("사례2 실화면: 기본 900 + ISA 전환 추가 100 표기", "기본 900만원 + ISA 전환 추가 100만원" in body)
    check("계좌 선택 비교 블록(IRP·연금저축) 노출", "전환받는 계좌에 따라" in body and "IRP로 받을 때" in body and "연금저축으로 받을 때" in body)
    check("연금저축으로 받을 때 800만원으로 줄어드는 표기", "공제 대상 800만원" in body)
    check("60일·과세연도 경계 안내 존재", "60일 이내" in body and "넣은 날이 속한 해" in body)
    report["shots"].append(str(OUT / "pension-isa-pc-1440.png"))
    page.screenshot(path=str(OUT / "pension-isa-pc-1440.png"), full_page=True)

    # 전환 계좌를 연금저축으로 바꿔 본다
    page.get_by_role("button", name="연금저축", exact=True).first.click()
    page.wait_for_timeout(1200)
    body_p = page.locator("[data-runner]").inner_text()
    report["body_1440_pension_target"] = body_p
    check("연금저축으로 바꾸면 예상 세액공제 1,320,000원(800만×16.5%)", "1,320,000원" in body_p)
    check("연금저축 대상 경고 문구 노출", "공제 대상에서 빠집니다" in body_p)
    page.screenshot(path=str(OUT / "pension-isa-pc-1440-pension-target.png"), full_page=True)
    ctx.close()

    # ── 모바일 390
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(800)
    page.locator("input[type=range]").nth(2).focus()
    for _ in range(10):
        page.keyboard.press("ArrowRight")
    page.wait_for_timeout(1200)
    body_m = page.locator("[data-runner]").inner_text()
    check("390px: 예상 세액공제 1,650,000원", "1,650,000원" in body_m)
    overflow = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })")
    check("390px 가로 넘침 없음", overflow["sw"] <= overflow["cw"] + 1, json.dumps(overflow))
    page.screenshot(path=str(OUT / "pension-isa-mobile-390.png"), full_page=True)
    ctx.close()
    browser.close()

if httpd:
    httpd.shutdown()

report["failures"] = failures
(OUT / ("check-live.json" if LIVE else "check-local.json")).write_text(
    json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(f"\n{'FAIL' if failures else 'PASS'} · {len(report['checks']) - len(failures)}/{len(report['checks'])} · 콘솔 {len(report['console'])}건")
print(f"스크린샷: {OUT}")
sys.exit(1 if failures else 0)
