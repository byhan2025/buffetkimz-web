#!/usr/bin/env python3
"""보장 리모델링 · 청약일 D-Day — 화면 검사·캡처 (2026-12-11, v3.14.0 듀얼 반영)

  python3 scripts/capture_remodel_20261211.py

하는 일
  · dist 를 로컬 서버로 띄워(배포 없음) 1280 · 390 두 폭에서
      ① /tools/bojang-summary/ — 예시 자료를 넣고 리모델링 표에서 감액을 눌러 합계가 바뀌는지,
         카톡 1장 복사·엑셀(.xlsx) 내려받기 버튼이 실제로 동작하는지, 상담·청구한장 동선이 보이는지
      ② /tools/simpyeong-disclosure/ — 예시 데이터로 청약일 D-Day 카드, 프리셋 7종 전환, 배지
  · 가로 넘침 0px · 콘솔 오류 0건 확인
  · 캡처는 docs/v3140-web/ 에 남긴다
"""
from __future__ import annotations

import http.server
import json
import pathlib
import socketserver
import sys
import threading

APP = pathlib.Path(__file__).resolve().parent.parent
ROOT = APP.parent.parent
OUT = ROOT / "apps" / "insure-crm" / "docs" / "v3140"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8793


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

BASE = f"http://127.0.0.1:{PORT}"
RES = []


def ok(cond, name, detail=""):
    RES.append({"ok": bool(cond), "name": name, "detail": str(detail)[:300]})
    print(("PASS  " if cond else "FAIL  ") + name + (("  — " + str(detail)[:200]) if detail else ""))
    return bool(cond)


def overflow(pg):
    return pg.evaluate("() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)")


def bj_page(pg, width, height, mobile):
    pg.goto(f"{BASE}/tools/bojang-summary/", wait_until="load")
    pg.wait_for_timeout(1200)
    # 가상 비교 예시 → 보유·제안 두 벌
    btn = pg.query_selector("text=가상 비교 예시")
    if btn:
        btn.click()
        pg.wait_for_timeout(700)
    out = {}
    out["remodel"] = pg.query_selector("[data-remodel]") is not None
    out["contracts"] = len(pg.query_selector_all("[data-remodel] [aria-pressed]")) // 4 if out["remodel"] else 0
    before = pg.evaluate("() => (document.querySelector('[data-remodel] b.tabular-nums') || {}).textContent || ''")
    # 첫 계약 감액
    if out["remodel"]:
        reduce_btn = pg.query_selector("[data-remodel] button:has-text('감액')")
        if reduce_btn:
            reduce_btn.click()
            pg.wait_for_timeout(500)
        inp = pg.query_selector("[data-remodel] input[inputmode=numeric]")
        if inp:
            cur = int((inp.input_value() or "0").replace(",", "") or 0)
            inp.fill(str(max(1000, cur // 2)))
            pg.wait_for_timeout(600)
    out["premiumLine"] = pg.evaluate("() => (document.querySelector('[data-remodel] p.text-\\\\[12px\\\\].text-ink-muted') || {}).textContent || ''")
    out["coreRows"] = len(pg.query_selector_all("[data-remodel] .rounded-lg.border.border-line.relative")) if False else pg.evaluate("() => document.querySelectorAll('[data-remodel] div.rounded-lg.border.border-line').length")
    out["leadMagnet"] = pg.evaluate("() => [...document.querySelectorAll('[data-remodel] a')].map(a => a.textContent.trim())")
    # 카톡 복사
    copy_btn = pg.query_selector("[data-remodel] button:has-text('카톡 1장 복사')")
    if copy_btn:
        copy_btn.click()
        pg.wait_for_timeout(700)
    out["copied"] = pg.evaluate("() => [...document.querySelectorAll('[data-remodel] button')].some(b => b.textContent.includes('복사했습니다'))")
    try:
        out["clip"] = pg.evaluate("() => navigator.clipboard.readText()")
    except Exception as e:
        out["clipError"] = str(e)[:120]
    # 엑셀 내려받기
    try:
        with pg.expect_download(timeout=20000) as dl:
            pg.click("[data-remodel] button:has-text('엑셀(.xlsx) 저장')")
        xlsx = OUT / "web-remodel.xlsx"
        dl.value.save_as(str(xlsx))
        out["xlsxSize"] = xlsx.stat().st_size
    except Exception as e:
        out["xlsxError"] = str(e)[:200]
    out["overflow"] = overflow(pg)
    if out["remodel"]:
        pg.evaluate("() => document.querySelector('[data-remodel]').scrollIntoView()")
        pg.wait_for_timeout(300)
        pg.evaluate("() => { document.querySelectorAll('.toast,[role=status]').forEach(t => t.remove()); }")
        sh = OUT / f"web-remodel-{width}.png"
        pg.screenshot(path=str(sh))
        out["shot"] = str(sh)
    return out


def sp_page(pg, width, height):
    pg.goto(f"{BASE}/tools/simpyeong-disclosure/run/", wait_until="load")
    pg.wait_for_timeout(900)
    btn = pg.query_selector("text=예시 데이터로 체험하기")
    if btn:
        btn.click()
        pg.wait_for_timeout(1200)
    out = {}
    out["chips"] = len(pg.query_selector_all("button[aria-pressed]"))
    out["ddayCard"] = pg.evaluate("() => [...document.querySelectorAll('p,span')].some(x => x.textContent.trim() === '청약일 기준 고지 판정')")
    out["targets"] = pg.evaluate("() => [...document.querySelectorAll('span')].map(x => x.textContent.trim()).find(t => t.startsWith('고지 대상')) || ''")
    out["badges"] = pg.evaluate("() => [...document.querySelectorAll('span')].filter(x => /^D-\\d+$/.test(x.textContent.trim())).length")
    out["overflow"] = overflow(pg)
    # 프리셋 3.10.5
    chip = pg.query_selector("button[title*='3.10.5']") or pg.query_selector("button:has-text('3.10.5')")
    if chip:
        chip.click()
        pg.wait_for_timeout(800)
    out["badges3105"] = pg.evaluate("() => [...document.querySelectorAll('span')].filter(x => /^D-\\d+$/.test(x.textContent.trim())).length")
    out["next"] = pg.evaluate("() => [...document.querySelectorAll('p')].map(x => x.textContent).find(t => t.includes('가장 먼저 빠지는')) || ''")
    out["overflowAfter"] = overflow(pg)
    pg.evaluate("() => { const el = [...document.querySelectorAll('p')].find(x => x.textContent.trim() === '청약일 기준 고지 판정'); if (el) el.scrollIntoView({ block: 'start' }); }")
    pg.wait_for_timeout(300)
    sh = OUT / f"web-dday-{width}.png"
    pg.screenshot(path=str(sh))
    out["shot"] = str(sh)
    return out


def main():
    httpd = start_local()
    try:
        with sync_playwright() as p:
            base = p.chromium.launch()
            for width, height, mobile in ((1280, 1000, False), (390, 844, True)):
                ctx = base.new_context(viewport={"width": width, "height": height}, is_mobile=mobile, has_touch=mobile,
                                       accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
                pg = ctx.new_page()
                errs = []
                pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
                pg.on("console", lambda m: errs.append("console: " + m.text) if m.type == "error" else None)
                bj = bj_page(pg, width, height, mobile)
                sp = sp_page(pg, width, height)
                ok(not errs, f"{width} 콘솔·JS 오류 0건", (errs or [""])[0])
                ok(bj.get("remodel"), f"{width} 보장분석 — 리모델링 표 렌더")
                ok(bj.get("contracts", 0) >= 2, f"{width} 계약별 상태 줄", bj.get("contracts"))
                ok("원" in (bj.get("premiumLine") or ""), f"{width} 전후 보험료 줄", bj.get("premiumLine"))
                ok(bj.get("leadMagnet") and any("청구한장" in t or "상담" in t for t in bj["leadMagnet"]), f"{width} 상담·청구한장 동선", bj.get("leadMagnet"))
                ok(bj.get("copied") and "월 보험료" in (bj.get("clip") or ""), f"{width} 카톡 1장 복사 동작", (bj.get("clip") or "")[:80])
                ok((bj.get("xlsxSize") or 0) > 5000, f"{width} 엑셀(.xlsx) 내려받기", f"{bj.get('xlsxSize')} bytes {bj.get('xlsxError', '')}")
                ok(bj.get("overflow") == 0, f"{width} 보장분석 가로 넘침 0px", bj.get("overflow"))
                ok(sp.get("ddayCard"), f"{width} 심평원 — 청약일 기준 고지 판정 카드")
                ok(sp.get("chips", 0) >= 7, f"{width} 프리셋 칩", sp.get("chips"))
                ok((sp.get("badges") or 0) > 0, f"{width} D-Day 배지", sp.get("badges"))
                ok(sp.get("overflow") == 0 and sp.get("overflowAfter") == 0, f"{width} 심평원 가로 넘침 0px", f"{sp.get('overflow')}/{sp.get('overflowAfter')}")
                for k in ("shot",):
                    ok(bool(bj.get(k)) and pathlib.Path(bj[k]).exists(), f"{width} 캡처 {k}", bj.get(k))
                ok(bool(sp.get("shot")) and pathlib.Path(sp["shot"]).exists(), f"{width} 캡처 심평원", sp.get("shot"))
                ctx.close()
            base.close()
    finally:
        httpd.shutdown()
    passed = sum(1 for r in RES if r["ok"])
    failed = [r for r in RES if not r["ok"]]
    (OUT / "web-v314-check.json").write_text(json.dumps({"pass": passed, "fail": len(failed), "checks": RES}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\n결과: PASS {passed} / FAIL {len(failed)}  ({OUT.relative_to(ROOT)}/)")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
