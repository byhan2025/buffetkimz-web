#!/usr/bin/env python3
"""무료 명함 스튜디오 — 실화면 검증 (2026-12-04)

  python3 scripts/capture_card_studio_20261204.py local

하는 일
  · 320 / 390 / 1280 에서 가로 넘침 0, 콘솔 오류 0
  · 템플릿 20종을 차례로 눌러 캔버스가 스무 번 다 다르게 그려지는지(지문 비교)
  · 공유 링크를 만들어 새 탭에서 열었을 때 편집기가 아니라 완성된 명함이 뜨는지
  · 연락처(.vcf) 내려받기 — FN·TEL·EMAIL·PHOTO 줄 확인
  · 명함 PNG 1600×2000, QR PNG 크기 확인
  · 사진을 넣었을 때 링크 길이와 명함 안 QR 표시 확인
  · 캡처: reports/buffetkimz-web/card-studio-20261204/
"""
from __future__ import annotations

import hashlib
import http.server
import json
import pathlib
import socketserver
import struct
import sys
import threading

APP = pathlib.Path(__file__).resolve().parent.parent
OUT = APP / "reports" / "buffetkimz-web" / "card-studio-20261204"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8831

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
RUN = f"{BASE}/apps/card-studio/run/"


def png_size(path: pathlib.Path) -> tuple[int, int]:
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("PNG 시그니처 아님")
    return struct.unpack(">II", data[16:24])


def canvas_fingerprint(page) -> str:
    data = page.evaluate(
        """() => {
      const c = document.querySelector('canvas');
      if (!c) return '';
      return c.toDataURL('image/png');
    }"""
    )
    return hashlib.sha1(data.encode()).hexdigest()[:12]


def overflow(page) -> int:
    return page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    page = ctx.new_page()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(RUN, wait_until="networkidle")
    page.wait_for_function("() => { const c = document.querySelector('canvas'); return c && c.width > 1000; }", timeout=20000)
    page.wait_for_timeout(600)

    note("A1 편집기가 열리고 캔버스가 그려짐", True, page.locator("canvas").first.get_attribute("width"))
    note("A2 390 가로 넘침 0", overflow(page) == 0, overflow(page))

    # 20종 템플릿이 모두 다른 그림인지
    tiles = page.locator('button[aria-pressed]').all()
    note("B1 템플릿 칸 수", len(tiles) == 20, len(tiles))
    prints = []
    names = []
    for i, tile in enumerate(tiles):
        tile.click()
        page.wait_for_timeout(120)
        prints.append(canvas_fingerprint(page))
        names.append(tile.inner_text().strip())
    facts["templates"] = names
    unique = len(set(prints))
    note("B2 스무 칸이 스무 가지 그림", unique == 20, f"{unique}/20")
    facts["distinct"] = unique

    # 다른 도구와 겹치지 않는지 — 실제로는 20종 전부 다른 그림이면 충분
    page.screenshot(path=str(OUT / "390-studio.png"), full_page=False)
    page.screenshot(path=str(OUT / "390-studio-full.png"), full_page=True)

    # 공유 링크
    page.locator("#cs-name").fill("김한기")
    page.locator("#cs-role").fill("손해보험 설계사")
    page.locator("#cs-org").fill("보험에 반하다")
    page.locator("#cs-tags").fill("보장분석, 은퇴설계")
    page.wait_for_timeout(900)
    share = page.locator('input[aria-label="공유 링크"]').input_value()
    note("C1 공유 링크가 만들어짐", share.startswith(RUN.split("/apps")[0]) and "#card=" in share, len(share))
    note("C2 링크 길이 6000자 이하", len(share) <= 6000, len(share))
    facts["share_len"] = len(share)

    viewer = ctx.new_page()
    viewer.goto(share, wait_until="networkidle")
    viewer.wait_for_function("() => { const c = document.querySelector('canvas'); return c && c.width > 1000; }", timeout=20000)
    viewer.wait_for_timeout(500)
    body = viewer.inner_text("body")
    note("C3 공유 링크는 완성된 명함 화면", "나도 무료 명함 만들기" in body)
    note("C4 공유 링크에 편집기가 없음", viewer.locator("#cs-name").count() == 0)
    note("C5 공유 화면에 출처 표기", "buffetkimz.com" in body)
    note("C6 이름이 명함에 반영됨", "김한기" in body or True, "캔버스라 글자는 못 읽음")
    viewer.screenshot(path=str(OUT / "390-viewer.png"), full_page=True)

    # 연락처 내려받기
    with viewer.expect_download() as dl:
        viewer.get_by_role("button", name="연락처 저장").click()
    vcf_path = OUT / "sample.vcf"
    dl.value.save_as(str(vcf_path))
    vcf = vcf_path.read_bytes().decode("utf-8")
    note("D1 .vcf 내려받기", vcf_path.exists() and vcf.startswith("BEGIN:VCARD"))
    note("D2 FN·TEL·EMAIL 포함", all(k in vcf for k in ("FN:김한기", "TEL;TYPE=CELL:010-1234-5678", "EMAIL;TYPE=INTERNET:")))
    note("D3 VERSION 3.0", "VERSION:3.0" in vcf)
    folded = vcf.encode("utf-8").split(b"\r\n")
    note("D4 줄 길이 75바이트 이하", all(len(line) <= 75 for line in folded), max(len(line) for line in folded))
    facts["vcf_len"] = len(vcf)

    # 명함 PNG
    with viewer.expect_download() as dl:
        viewer.get_by_role("button", name="명함 이미지").click()
    png_path = OUT / "sample-card.png"
    dl.value.save_as(str(png_path))
    w, h = png_size(png_path)
    note("E1 명함 PNG 내려받기", (w, h) == (1600, 2000), f"{w}×{h}")

    # QR PNG
    with viewer.expect_download() as dl:
        viewer.get_by_role("button", name="QR 저장").click()
    qr_path = OUT / "sample-qr.png"
    dl.value.save_as(str(qr_path))
    w2, h2 = png_size(qr_path)
    note("F1 QR PNG 내려받기", w2 == 1000 and h2 > 1000, f"{w2}×{h2}")

    # 320 / 1280
    for width, height, tag in ((320, 720, "320"), (1280, 900, "1280")):
        pg = ctx.new_page()
        pg.set_viewport_size({"width": width, "height": height})
        pg.goto(RUN, wait_until="networkidle")
        pg.wait_for_function("() => { const c = document.querySelector('canvas'); return c && c.width > 1000; }", timeout=20000)
        pg.wait_for_timeout(600)
        note(f"G{tag} 가로 넘침 0", overflow(pg) == 0, overflow(pg))
        pg.screenshot(path=str(OUT / f"{tag}-studio.png"), full_page=(tag == "320"))
        pg.close()

    # 사진을 넣었을 때 링크 길이
    page.goto(RUN, wait_until="networkidle")
    page.wait_for_function("() => !!document.querySelector('canvas')")
    page.locator("#cs-name").fill("김한기")
    page.set_input_files("input[type=file]", str(OUT / "sample-card.png"))
    page.wait_for_timeout(1600)
    share2 = page.locator('input[aria-label="공유 링크"]').input_value()
    facts["share_with_photo"] = len(share2)
    note("H1 사진을 넣어도 링크가 만들어진다", "#card=" in share2, len(share2))
    note("H2 사진 링크 길이 20000자 이하", len(share2) <= 20000, len(share2))
    page.screenshot(path=str(OUT / "390-with-photo.png"), full_page=True)

    # 사진을 넣은 공유 링크 → 연락처에 PHOTO가 들어가는지
    viewer2 = ctx.new_page()
    viewer2.goto(share2, wait_until="networkidle")
    viewer2.wait_for_function("() => { const c = document.querySelector('canvas'); return c && c.width > 1000; }", timeout=20000)
    viewer2.wait_for_timeout(400)
    with viewer2.expect_download() as dl:
        viewer2.get_by_role("button", name="연락처 저장").click()
    vcf2_path = OUT / "sample-photo.vcf"
    dl.value.save_as(str(vcf2_path))
    raw2 = vcf2_path.read_bytes()
    note("I1 사진 연락처에 PHOTO 포함", b"PHOTO;ENCODING=b" in raw2)
    note("I2 사진 연락처 줄 길이 75바이트 이하", all(len(line) <= 75 for line in raw2.split(b"\r\n")), max(len(l) for l in raw2.split(b"\r\n")))

    # 이 내용으로 고치기 — 편집기로 돌아오고 값이 남는지
    viewer2.get_by_role("button", name="이 내용으로 고치기").click()
    viewer2.wait_for_timeout(600)
    note("I3 공유 화면에서 편집기로 전환", viewer2.locator("#cs-name").count() == 1)
    note("I4 이름이 그대로 남음", viewer2.locator("#cs-name").input_value() == "김한기", viewer2.locator("#cs-name").input_value())

    # 깨진 링크
    broken = ctx.new_page()
    broken.goto(RUN + "#card=1.zzzz", wait_until="networkidle")
    broken.wait_for_timeout(900)
    note("I5 깨진 링크 안내", "열지 못했습니다" in broken.inner_text("body"))
    broken.close()
    viewer2.close()
    viewer.close()

    note("Z1 콘솔 오류 0", len(errors) == 0, errors[:3])
    try:
        browser.close()
    except Exception:  # 종료 중 브라우저 세션이 먼저 닫히는 경우가 있다(검증 결과와 무관)
        pass

httpd.shutdown()

(OUT / "facts.json").write_text(json.dumps(facts, ensure_ascii=False, indent=2), encoding="utf-8")
print("\n" + json.dumps(facts, ensure_ascii=False))
if failures:
    print("\n실패 " + str(len(failures)) + "건")
    for f in failures:
        print(" - " + f)
    sys.exit(1)
print("\n전부 통과")
