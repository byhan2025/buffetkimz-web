#!/usr/bin/env python3
"""2026-12-16 외부 감사 대응 — 로컬 dist 실화면 캡처·검수 (1440 · 390).

수행 항목
  · 홈 6개 블록 순서(고민 선택 → 계산기 6개 → 오늘 허브 → 리포트 → 필름/소개 → 채널/상담)와 첫 화면 문구 확인
  · 시장 보드: 전체 확인 시각과 지표별 기준일·상태 배지(최신·최근 종가·지연·최근 결정) 확인
  · 연금 세액공제 계산기: ISA 0원일 때 적용 한도 900만원 / 기본 한도 여유 600만원 표기 확인
  · 앱스토어 4분류(금융·보험·생활·일반 도구)와 35종 vs 37칸 안내, 메뉴 괄호 병기, 아카데미 20분, 소개 운영자 블록,
    카드뉴스 다운로드 출처·QR·재배포 범위, 앱 상세 신뢰 블록
  · 가로 넘침·콘솔 오류 수집, 결과 JSON 저장

실행: python3 scripts/capture_audit_20261216.py
"""
from __future__ import annotations

import http.server
import json
import os
import pathlib
import socketserver
import threading

os.environ.setdefault(
    "LD_LIBRARY_PATH",
    "/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu:/workspace/.local/lib:/workspace/.tools/chromelibs:/workspace/.tools/libs/usr/lib/x86_64-linux-gnu",
)
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path("/workspace/apps/buffetkimz-web/dist")
OUT = pathlib.Path("/workspace/reports/buffetkimz-web/audit-20261216/screens")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8097
CHROME = "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *a):
        pass


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


BASE = f"http://127.0.0.1:{PORT}"
report = {"checks": {}, "console": [], "overflow": {}, "texts": {}, "shots": []}
failures = []


def check(name, ok, detail=None):
    report["checks"][name] = {"pass": bool(ok), "detail": detail}
    if not ok:
        failures.append({"check": name, "detail": detail})


def attach(page, label):
    page.on("console", lambda m: report["console"].append({"page": label, "type": m.type, "text": m.text[:300]}) if m.type == "error" else None)
    page.on("pageerror", lambda e: report["console"].append({"page": label, "type": "pageerror", "text": str(e)[:300]}))


def shot(page, name, selector=None, full=False):
    path = OUT / name
    try:
        if selector:
            el = page.query_selector(selector)
            if el:
                el.scroll_into_view_if_needed()
                page.wait_for_timeout(250)
                el.screenshot(path=str(path))
            else:
                page.screenshot(path=str(path), full_page=full)
        else:
            page.screenshot(path=str(path), full_page=full)
        report["shots"].append(str(path))
    except Exception as exc:  # noqa: BLE001
        report["shots"].append(f"FAIL {name}: {exc}")


def overflow(page):
    return page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")


def main():
    httpd = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
        for label, w, h in (("desk", 1440, 900), ("mob", 390, 844)):
            ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            page = ctx.new_page()
            attach(page, f"home-{label}")
            page.goto(BASE + "/", wait_until="networkidle", timeout=45000)
            page.wait_for_timeout(900)

            # 1) 첫 화면·블록 순서·문구
            ov = overflow(page)
            report["overflow"][f"home-{label}"] = ov
            check(f"home-{label} 가로 넘침 0", ov["sw"] <= ov["iw"] + 1, ov)
            order = page.evaluate("""() => {
              const ids = ['start-here','tools','today','picks','film','channels'];
              return ids.map(id => ({id, top: document.getElementById(id)?.getBoundingClientRect().top + window.scrollY ?? null}));
            }""")
            tops = [x["top"] for x in order]
            check(f"home-{label} 6블록 순서", all(t is not None for t in tops) and tops == sorted(tops), order)
            h1 = page.inner_text("h1")
            check(f"home-{label} h1 새 카피", "내 돈에 관한 모든 결정" in h1 and "숫자로 먼저" in h1, h1)
            tool_count = page.eval_on_selector_all("[data-main-tools] > li", "els => els.length")
            check(f"home-{label} 대표 계산기 6개", tool_count == 6, tool_count)
            h2_film = page.inner_text(".hero-def-line")
            check(f"home-{label} 필름 아래 h2 새 카피", "내 돈에 관한 모든 결정" in h2_film, h2_film)
            report["texts"][f"h1-{label}"] = h1
            report["texts"][f"h2film-{label}"] = h2_film

            # 히어로 정의 띠 높이 실측(첫 화면이 넘치지 않게 --hero-def-h와 비교)
            hero = page.evaluate("""() => {
              const film = document.getElementById('film');
              const credits = document.getElementById('film-credits');
              const stage = document.querySelector('[data-film-stage]');
              const cs = film ? getComputedStyle(film) : null;
              return {defVar: cs?.getPropertyValue('--hero-def-h')?.trim(), creditsH: credits?.getBoundingClientRect().height ?? null,
                      stageH: stage?.getBoundingClientRect().height ?? null, vh: window.innerHeight};
            }""")
            report["texts"][f"film-metrics-{label}"] = hero
            check(f"film-{label} 필름 아래 띠 높이 여유", hero["creditsH"] is not None and hero["stageH"] is not None and hero["stageH"] + hero["creditsH"] <= hero["vh"] + 28, hero)

            shot(page, f"home-{label}-fold.png")
            shot(page, f"home-{label}-start.png", "#start-here")
            shot(page, f"home-{label}-tools.png", "#tools")
            shot(page, f"home-{label}-today.png", "#today")
            # 시장 보드 접힌 지표 펼친 뒤 캡처
            page.eval_on_selector("[data-market-rest]", "el => { el.open = true; }")
            page.wait_for_timeout(200)
            shot(page, f"home-{label}-marketboard.png", "[data-market-board]")
            shot(page, f"home-{label}-picks.png", "#picks")
            shot(page, f"home-{label}-channels.png", "#channels")

            # 2) 시장 보드 상태 배지
            mb = page.evaluate("""() => {
              const root = document.querySelector('[data-market-board]');
              if (!root) return null;
              const meta = root.querySelector('.mboard-meta')?.innerText || '';
              const cards = [...root.querySelectorAll('[data-indicator-card]')].map(c => ({
                id: c.dataset.indicatorCard,
                status: c.querySelector('[data-indicator-status]')?.textContent.trim() || '',
                statusKey: c.querySelector('[data-indicator-status]')?.dataset.indicatorStatus || '',
                foot: c.querySelector('.mboard-foot')?.innerText.replace(/\\s+/g,' ').trim() || '',
                value: c.querySelector('.mboard-value')?.textContent.trim() || '',
              }));
              const mini = [...root.querySelectorAll('[data-indicator]')].map(c => ({
                id: c.dataset.indicator,
                statusKey: c.querySelector('[data-indicator-status]')?.dataset.indicatorStatus || '',
                asof: c.querySelector('.mboard-mini-asof')?.innerText || '',
              }));
              return {meta, cards, mini};
            }""")
            report["texts"][f"marketboard-{label}"] = mb
            if label == "desk":
                check("시장보드 전체 확인 시각과 지표별 기준일 분리", mb and "전체 확인" in mb["meta"] and "지표별 기준일은 카드에" in mb["meta"], mb and mb["meta"])
                by = {c["id"]: c for c in (mb or {}).get("cards", [])}
                check("국고채 3년 지연 배지", by.get("ktb3y", {}).get("statusKey") == "delayed" and "지연" in by["ktb3y"]["status"], by.get("ktb3y"))
                mini_by = {c["id"]: c for c in mb.get("mini", [])}
                check("국고채 10년 지연 배지(접힌 지표)", mini_by.get("ktb10y", {}).get("statusKey") == "delayed", mini_by.get("ktb10y"))
                check("코스피 최신 배지", by.get("kospi", {}).get("statusKey") == "latest", by.get("kospi"))
                check("S&P500 최근 종가 배지", by.get("sp500", {}).get("statusKey") == "close", by.get("sp500"))
                check("기준금리 최근 결정 배지(접힌 지표)", mini_by.get("base-rate", {}).get("statusKey") == "event", mini_by.get("base-rate"))
                check("지연 지표 기준일 12. 11. 최종호가 표기", "12. 11. 최종호가" in by.get("ktb3y", {}).get("foot", ""), by.get("ktb3y", {}).get("foot"))
                mini_status = {c["id"]: c["statusKey"] for c in mb.get("mini", [])}
                check("접힌 지표에도 상태 배지", mini_status.get("ktb10y") == "delayed" and mini_status.get("nasdaq") == "close", mini_status)

            # 3) 메뉴 괄호 병기
            if label == "desk":
                navtext = page.evaluate("() => [...document.querySelectorAll('.site-nav .nav-link')].map(e => e.innerText.replace(/\\s+/g,''))")
                report["texts"]["nav-desk"] = navtext
                check("데스크톱 메뉴 괄호 병기(골든타임(금융달력) 등)", any("골든타임(금융달력)" in t for t in navtext) and any("앱스토어(무료" in t for t in navtext), navtext)

            # 4) 앱스토어 분류·개수 안내
            page2 = ctx.new_page(); attach(page2, f"apps-{label}")
            page2.goto(BASE + "/apps/", wait_until="networkidle", timeout=45000)
            page2.wait_for_timeout(600)
            ov2 = overflow(page2); report["overflow"][f"apps-{label}"] = ov2
            check(f"apps-{label} 가로 넘침 0", ov2["sw"] <= ov2["iw"] + 1, ov2)
            chips = page2.evaluate("() => document.querySelector('.dw-head-chips')?.innerText.replace(/\\s+/g,' ') || ''")
            report["texts"][f"apps-chips-{label}"] = chips
            check(f"apps-{label} 4분류(금융·보험·생활·일반 도구)", all(k in chips for k in ["금융", "보험", "생활", "일반 도구"]), chips)
            check(f"apps-{label} 37칸=35종+보조 2 안내", "진열대 37칸" in chips and "도구 35종" in chips, chips)
            shot(page2, f"apps-{label}.png", selector=".dw-studio" if label == "desk" else None, full=(label == "mob"))
            page2.close()

            # 5) 연금 세액공제 계산기 (기본값)
            page3 = ctx.new_page(); attach(page3, f"pension-{label}")
            page3.goto(BASE + "/apps/pension-tax/run", wait_until="networkidle", timeout=45000)
            page3.wait_for_timeout(1200)
            ov3 = overflow(page3); report["overflow"][f"pension-{label}"] = ov3
            check(f"pension-{label} 가로 넘침 0", ov3["sw"] <= ov3["iw"] + 1, ov3)
            txt = page3.inner_text("body")
            report["texts"][f"pension-{label}"] = txt[:2500]
            check(f"pension-{label} 지금 적용되는 한도 900만원", "지금 적용되는 한도" in txt and "900만원" in txt, "900만원")
            check(f"pension-{label} 남은 기본 한도 600만원·추가 공제 99만원", "600만원" in txt and "990,000원" in txt, "600만원/990,000원")
            check(f"pension-{label} 1,200만원 고정 한도 문구 제거(조건부 안내만)", "연금저축 600 + IRP 300 · ISA 이전 시 최대 1,200" in txt, "조건부 문구")
            shot(page3, f"pension-{label}.png", full=(label == "mob"))
            page3.close()

            # 6) 소개 운영자 블록
            page4 = ctx.new_page(); attach(page4, f"about-{label}")
            page4.goto(BASE + "/about/", wait_until="networkidle", timeout=45000)
            page4.wait_for_timeout(600)
            ov4 = overflow(page4); report["overflow"][f"about-{label}"] = ov4
            check(f"about-{label} 가로 넘침 0", ov4["sw"] <= ov4["iw"] + 1, ov4)
            op = page4.inner_text("#operator")
            report["texts"][f"about-operator-{label}"] = op[:1200]
            need = ["운영자", "경력 · 자격", "검토일", "계산 공식", "수정 이력", "오류 신고", "이해관계", "실명과 소속 보험사는 공개하지 않습니다"]
            check(f"about-{label} 운영자 신뢰 7항목", all(k in op for k in need), [k for k in need if k not in op])
            shot(page4, f"about-{label}-operator.png", "#operator")
            page4.close()

            # 7) 아카데미 20분
            page5 = ctx.new_page(); attach(page5, f"academy-{label}")
            page5.goto(BASE + "/academy/", wait_until="networkidle", timeout=45000)
            page5.wait_for_timeout(500)
            ac = page5.inner_text("body")
            check(f"academy-{label} 강의 1개 = 20분", "강의 1개 = 20분" in ac and "15분" not in ac, "20분")
            shot(page5, f"academy-{label}.png")
            page5.close()

            # 8) 카드뉴스 상세 출처·QR·재배포 범위
            page6 = ctx.new_page(); attach(page6, f"gallery-{label}")
            page6.goto(BASE + "/gallery/account-order-hand/", wait_until="networkidle", timeout=45000)
            page6.wait_for_timeout(700)
            ov6 = overflow(page6); report["overflow"][f"gallery-{label}"] = ov6
            check(f"gallery-{label} 가로 넘침 0", ov6["sw"] <= ov6["iw"] + 1, ov6)
            cr = page6.inner_text("[data-card-credit]")
            report["texts"][f"gallery-credit-{label}"] = cr
            check(f"gallery-{label} 카드 제작자·원문·QR·재배포", "제작 버핏킴즈" in cr and "http" in cr and "재배포 범위" in cr and page6.query_selector("[data-card-credit] svg") is not None, cr[:300])
            shot(page6, f"gallery-{label}-credit.png", "[data-card-credit]")
            page6.close()

            # 9) 앱 상세 신뢰 블록
            page7 = ctx.new_page(); attach(page7, f"detail-{label}")
            page7.goto(BASE + "/apps/pension-tax/", wait_until="networkidle", timeout=45000)
            page7.wait_for_timeout(900)
            ov7 = overflow(page7); report["overflow"][f"detail-{label}"] = ov7
            check(f"detail-{label} 가로 넘침 0", ov7["sw"] <= ov7["iw"] + 1, ov7)
            tr = page7.inner_text("[data-tool-trust]")
            report["texts"][f"detail-trust-{label}"] = tr
            check(f"detail-{label} 작성·검토/공식/수정 이력/오류 신고/이해관계", all(k in tr for k in ["작성·검토", "공식", "수정 이력", "오류 신고", "이해관계"]), tr[:200])
            shot(page7, f"detail-{label}-trust.png", "[data-tool-trust]")
            page7.close()

            ctx.close()
        browser.close()
    httpd.shutdown()
    report["failures"] = failures
    out = pathlib.Path("/workspace/reports/buffetkimz-web/audit-20261216/capture-report.json")
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"capture-report: {out}")
    print(f"checks: {sum(1 for c in report['checks'].values() if c['pass'])}/{len(report['checks'])} pass · failures {len(failures)}")
    for f in failures:
        print("  FAIL", f["check"], "—", str(f["detail"])[:220])
    if report["console"]:
        print("console errors:", report["console"][:10])


if __name__ == "__main__":
    main()
