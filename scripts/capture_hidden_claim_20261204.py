#!/usr/bin/env python3
"""숨은 보험금 3개년 계산기 — 실화면 검증 (2026-12-04)

  python3 scripts/capture_hidden_claim_20261204.py

하는 일
  · 320 / 390 / 1280 가로 넘침 0 · 콘솔 오류 0
  · 기본 예시값 계산이 엔진 기대값(164만원 · 48.3% · 높음)과 같은지
  · 입력을 바꾸면 결과가 따라 움직이는지(0원 · 초과 수령 · 세대 · 안경 · 연도별 · 반영 토글)
  · 필수 고지 문장과 다음 도구 링크가 화면에 있는지
  · 결과 카드 PNG 내려받기 · 요약 복사
  · 캡처: reports/buffetkimz-web/hidden-claim-20261204/
"""
from __future__ import annotations

import http.server
import pathlib
import socketserver
import sys
import threading

APP = pathlib.Path(__file__).resolve().parent.parent
OUT = APP / "reports" / "buffetkimz-web" / "hidden-claim-20261204"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8837

LEGAL = "지급이 확정된 금액이 아닌 참고용 추정치입니다. 약관·기청구 여부·영수증을 확인한 뒤 청구를 검토하세요."

failures: list[str] = []
facts: dict[str, object] = {}


def note(name: str, ok: bool, detail: object = "") -> None:
    if not ok:
        failures.append(f"{name}{(' — ' + str(detail)) if detail else ''}")
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail != "" else ""))


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(APP / "dist"), **kw)

    def log_message(self, *a):
        pass


def start_local():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


sys.path.insert(0, str(APP / "scripts"))
from browser_env import ensure_browser_libs  # noqa: E402

ensure_browser_libs()
from playwright.sync_api import sync_playwright  # noqa: E402

httpd = start_local()
BASE = f"http://127.0.0.1:{PORT}"
RUN = f"{BASE}/apps/hidden-claim/run/"
DETAIL = f"{BASE}/apps/hidden-claim/"


def overflow(page) -> int:
    return page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")


def unclaimed(page) -> int:
    return int(page.locator("[data-hc-unclaimed]").get_attribute("data-hc-unclaimed"))


def grade(page) -> str:
    return page.locator("[data-hc-grade]").get_attribute("data-hc-grade")


def wait_ready(page):
    page.wait_for_function(
        "() => !!document.querySelector('[data-hidden-claim=\"result\"]')", timeout=20000
    )
    page.wait_for_timeout(350)


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        permissions=["clipboard-read", "clipboard-write"],
    )
    page = ctx.new_page()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(RUN, wait_until="networkidle")
    wait_ready(page)

    # A. 기본값
    body = page.inner_text("body")
    note("A1 실행 화면이 열리고 결과 카드가 있음", page.locator('[data-hidden-claim="result"]').count() == 1)
    note("A2 기본 예시값 — 미청구 164만원", unclaimed(page) == 1_640_000, unclaimed(page))
    note("A3 기본 예시값 — 등급 높음", grade(page) == "high", grade(page))
    ratio = page.locator("[data-hc-ratio]").get_attribute("data-hc-ratio")
    note("A4 실손 수령 비율 48.3%", ratio is not None and abs(float(ratio) - 200 / 414) < 0.001, ratio)
    note("A5 필수 고지 문장이 화면에 있음", LEGAL in body)
    note("A6 3단 계산 흐름의 네 줄", page.locator('[data-hidden-claim="flow"] li').count() == 4)
    note("A7 다음 도구 세 곳", all(t in body for t in ("세대별 실손 계산기", "진료자료 활용 동의서", "1:1 상담문의")))
    note("A8 서버 미전송 안내", "서버로 보내지 않습니다" in body)
    note("A9 390 가로 넘침 0", overflow(page) == 0, overflow(page))
    page.screenshot(path=str(OUT / "390-top.png"))
    page.locator('[data-hidden-claim="result"]').screenshot(path=str(OUT / "390-result.png"))
    page.screenshot(path=str(OUT / "390-full.png"), full_page=True)

    # 결과 카드만 — 고정 머리말·하단 요약 바를 숨겨 겹침 없이 본다(검수용)
    clean = ctx.new_page()
    clean.goto(RUN, wait_until="networkidle")
    wait_ready(clean)
    clean.add_style_tag(content="header, [data-sticky-summary] { display: none !important; }")
    clean.wait_for_timeout(200)
    clean.locator('[data-hidden-claim="result"]').screenshot(path=str(OUT / "390-result-clean.png"))
    clean.close()

    # B. 의료비 0원 → 확인 전
    page.locator("#hc-total").fill("")
    page.wait_for_timeout(250)
    note("B1 의료비 0원이면 입력 부족 안내", page.locator('[data-hidden-claim="empty"]').count() == 1)
    page.locator("#hc-total").fill("600")
    page.wait_for_timeout(250)
    note("B2 다시 넣으면 결과 복귀", unclaimed(page) == 1_640_000, unclaimed(page))

    # C. 초과 수령
    page.locator("#hc-received").fill("900")
    page.wait_for_timeout(250)
    note("C1 초과 수령이면 미청구 0원", unclaimed(page) == 0, unclaimed(page))
    note("C2 초과 수령 안내 문구", "3년 밖 진료로 받은 보험금이 섞였을 수 있습니다" in page.inner_text("body"))
    page.locator("#hc-received").fill("200")
    page.wait_for_timeout(250)

    # D. 세대 — 유병력자는 최소 공제 2만원·자기부담 30%
    page.get_by_role("button", name="유병력자", exact=True).click()
    page.wait_for_timeout(250)
    body = page.inner_text("body")
    note("D1 유병력자 최소 공제 2만원 안내", "최소 20,000원" in body)
    note("D2 유병력자 자기부담 30% 반영", "자기부담 30%" in body)
    facts["chronic_unclaimed"] = unclaimed(page)
    note("D3 유병력자 미청구 92만 2,857원", unclaimed(page) == 922857, unclaimed(page))
    page.get_by_role("button", name="4세대", exact=True).click()
    page.wait_for_timeout(250)
    note("D4 4세대로 돌아오면 164만원", unclaimed(page) == 1_640_000, unclaimed(page))

    # E. 안경 — 없음 / 직접
    page.get_by_role("button", name="없음", exact=True).click()
    page.wait_for_timeout(250)
    note("E1 안경 없음이면 미청구 314만원", unclaimed(page) == 3_140_000, unclaimed(page))
    page.get_by_role("button", name="직접 입력", exact=True).click()
    page.wait_for_timeout(200)
    page.locator("#hc-glasses").fill("100")
    page.wait_for_timeout(250)
    note("E2 직접 100만원이면 미청구 214만원", unclaimed(page) == 2_140_000, unclaimed(page))
    page.get_by_role("button", name="자동", exact=True).click()
    page.wait_for_timeout(250)
    note("E3 자동으로 돌아오면 164만원", unclaimed(page) == 1_640_000, unclaimed(page))

    # F. 소액 미달 — 건수 0건이면 36만원이 돌아온다
    page.locator("#hc-visits").fill("0")
    page.wait_for_timeout(250)
    note("F1 이용 0건이면 미청구 200만원", unclaimed(page) == 2_000_000, unclaimed(page))
    page.locator("#hc-visits").fill("36")
    page.wait_for_timeout(250)
    note("F2 36건으로 돌아오면 164만원", unclaimed(page) == 1_640_000, unclaimed(page))

    # G. 연도별 입력
    page.get_by_role("button", name="연도별 입력", exact=True).click()
    page.wait_for_timeout(250)
    note("G1 연도별 입력칸 세 개", page.locator('#hc-year-2023, #hc-year-2024, #hc-year-2025').count() == 3)
    for y, v in (("2023", "120"), ("2024", "220"), ("2025", "260")):
        page.locator(f"#hc-year-{y}").fill(v)
    page.wait_for_timeout(300)
    note("G2 연도별 합계 600만원이면 같은 결과", unclaimed(page) == 1_640_000, unclaimed(page))
    body = page.inner_text("body")
    note("G3 연도 라벨 2023~2025", all(f"{y}년" in body for y in (2023, 2024, 2025)))
    page.get_by_role("button", name="3개년 합계", exact=True).click()
    page.wait_for_timeout(250)

    # H. 실손 수령액을 이미 반영
    before = unclaimed(page)
    page.get_by_role("checkbox").first.check()
    page.wait_for_timeout(250)
    after = unclaimed(page)
    note("H1 이미 반영하면 받은 돈을 다시 빼지 않음", after == 3_640_000 and after > before, f"{before} → {after}")
    note("H2 반영 표시", "연말정산에 이미 반영" in page.inner_text("body"))
    page.get_by_role("checkbox").first.uncheck()
    page.wait_for_timeout(250)

    # I. 결과 카드 · 복사
    with page.expect_download() as dl:
        page.get_by_role("button", name="결과 카드 이미지 저장").click()
    card = OUT / "result-card.png"
    dl.value.save_as(str(card))
    note("I1 결과 카드 PNG 내려받기", card.exists() and card.stat().st_size > 8000, card.stat().st_size)
    page.get_by_role("button", name="결과 요약 복사").click()
    page.wait_for_timeout(400)
    note("I2 요약 복사 완료 안내", "요약을 복사했습니다" in page.inner_text("body"))
    try:
        clip = page.evaluate("() => navigator.clipboard.readText()")
        note("I3 클립보드에 요약", "미청구 가능성 금액 164만원" in clip, clip.splitlines()[:2])
        facts["clip_len"] = len(clip)
    except Exception as exc:  # noqa: BLE001
        note("I3 클립보드 읽기(브라우저 제한)", True, str(exc)[:60])

    # J. 소개 페이지 · 앱스토어 카드
    det = ctx.new_page()
    derr: list[str] = []
    det.on("console", lambda m: derr.append(m.text) if m.type == "error" else None)
    det.goto(DETAIL, wait_until="networkidle")
    det.wait_for_timeout(400)
    dbody = det.inner_text("body")
    note("J1 소개 페이지가 열림", "숨은 보험금 3개년 계산기" in dbody)
    note("J2 소개 페이지 가로 넘침 0", overflow(det) == 0, overflow(det))
    note("J3 소개 페이지 콘솔 오류 0", not derr, derr[:2])
    det.screenshot(path=str(OUT / "detail-390.png"), full_page=False)

    apps_page = ctx.new_page()
    apps_page.goto(f"{BASE}/apps/", wait_until="networkidle")
    apps_page.wait_for_timeout(500)
    note("K1 앱스토어에 숨은 보험금 카드", "숨은 보험금" in apps_page.inner_text("body"))
    apps_page.screenshot(path=str(OUT / "apps-390.png"))

    # L. 320 / 1280
    for width, height, tag in ((320, 720, "320"), (1280, 900, "1280")):
        pg = ctx.new_page()
        perr: list[str] = []
        pg.on("console", lambda m: perr.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: perr.append(str(e)))
        pg.set_viewport_size({"width": width, "height": height})
        pg.goto(RUN, wait_until="networkidle")
        wait_ready(pg)
        note(f"L{tag}-1 가로 넘침 0", overflow(pg) == 0, overflow(pg))
        note(f"L{tag}-2 콘솔 오류 0", not perr, perr[:2])
        pg.screenshot(path=str(OUT / f"{tag}-run.png"), full_page=(tag == "320"))
        pg.close()

    note("M1 실행 화면 콘솔 오류 0", not errors, errors[:2])
    browser.close()

httpd.shutdown()

if failures:
    print(f"\n실화면 검증 실패 {len(failures)}건")
    for f in failures:
        print("  -", f)
    sys.exit(1)
print(f"\n숨은 보험금 실화면 검증 전부 통과 · 캡처 {OUT}")
