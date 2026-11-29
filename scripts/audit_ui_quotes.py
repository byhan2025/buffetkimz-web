#!/usr/bin/env python3
"""UI 표시 문자열의 작은따옴표 강조 잔존 점검 — 2026-11-29 2차 정리 이후의 재점검 도구.

무엇을 세나
  `src/data`·`src/pages`·`src/components`에서 **화면에 나가는 문자열**(문자열 리터럴·템플릿 리터럴·
  Astro HTML 텍스트·alt/title 같은 속성값·`{}` 표현식 문자열) 안의 `'...'`·`‘...’` 쌍.
  코드 구문(import·조건 비교·정규식·객체 키), 주석, `<style>` CSS는 세지 않는다.

무엇을 빼나
  · `src/data/board.ts` — 스토리·썰의 사람 대사와 기사 제목 인용은 인용부호가 있어야 읽힌다(기본 제외, `--include-board`로 포함).
  · `src/data/year-end-tax.ts`의 보도자료 제목 인용 — 원제를 그대로 옮긴 자리.

판정
  이 스크립트는 **보고용**이다(종료 코드 0). 남은 쌍을 사람이 보고, 강조로 쓰인 것만 문장으로 푼다.
  자동 차단으로 만들지 않은 이유: 스토리 대사처럼 인용이 정당한 자리가 데이터에 계속 들어오고,
  Astro 주석 같은 비표시 구간을 완벽히 가려내지 못하면 거짓 실패가 난다.

실행
  python3 scripts/audit_ui_quotes.py             # 파일별 합계 + 총계
  python3 scripts/audit_ui_quotes.py --list      # 남은 쌍을 파일:줄과 함께
  python3 scripts/audit_ui_quotes.py --include-board
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
DIRS = ("src/data", "src/pages", "src/components")
SUFFIX = {".ts", ".tsx", ".astro"}
SKIP_FILES = {"src/data/board.ts"}
ALLOW = {
    # 보도자료 원제 — 인용부호 없이 옮기면 어디까지가 제목인지 읽히지 않는다.
    "'13월의 월급, 나는 얼마나 받을까?'",
}

PAIR = re.compile(r"(['‘])([^'‘’\n]{1,90})(['’])")
TAG = re.compile(r"<[^>]*>", re.S)
ATTR_TEXT = re.compile(r'(?:title|aria-label|alt|placeholder|content)\s*=\s*"([^"]*)"')
EXPR = re.compile(r"\{[^{}]*\}", re.S)


def scan_js(text: str):
    """(line, body, kind) — JS/TS 문자열 리터럴 본문만."""
    out = []
    i, n, line = 0, len(text), 1
    state, start_line, buf, quote = "code", 1, [], ""
    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if state == "code":
            if c == "\n":
                line += 1
            if c == "/" and nxt == "/":
                state = "line"; i += 2; continue
            if c == "/" and nxt == "*":
                state = "block"; i += 2; continue
            if c in "'\"":
                state, quote, buf, start_line = "str", c, [], line; i += 1; continue
            if c == "`":
                state, buf, start_line = "tpl", [], line; i += 1; continue
            if c == "/" and _regex_start(text, i):
                i = _skip_regex(text, i)
                continue
            i += 1; continue
        if state == "line":
            if c == "\n":
                line += 1
                state = "code"
            i += 1; continue
        if state == "block":
            if c == "\n":
                line += 1
            if c == "*" and nxt == "/":
                state = "code"; i += 2; continue
            i += 1; continue
        if state == "str":
            if c == "\\":
                buf.append({"n": "\n", "t": "\t"}.get(nxt, nxt))
                if nxt == "\n":
                    line += 1
                i += 2; continue
            if c == quote:
                out.append((start_line, "".join(buf), "str")); state = "code"; i += 1; continue
            if c == "\n":
                out.append((start_line, "".join(buf), "str")); line += 1; state = "code"; continue
            buf.append(c); i += 1; continue
        if state == "tpl":
            if c == "\\":
                buf.append(nxt); i += 2; continue
            if c == "`":
                out.append((start_line, "".join(buf), "tpl")); state = "code"; i += 1; continue
            if c == "\n":
                line += 1
            if c == "$" and nxt == "{":
                depth, j = 1, i + 2
                while j < n and depth:
                    if text[j] == "{":
                        depth += 1
                    elif text[j] == "}":
                        depth -= 1
                    elif text[j] == "\n":
                        line += 1
                    j += 1
                buf.append(" "); i = j; continue
            buf.append(c); i += 1; continue
    return out


def _regex_start(text: str, i: int) -> bool:
    """`/`가 나눗셈이 아니라 정규식 리터럴의 시작인지 — 앞의 의미 있는 글자로 판단한다."""
    j = i - 1
    while j >= 0 and text[j] in " \t\n":
        j -= 1
    if j < 0:
        return True
    return text[j] in "(,=:[!&|?{};+~-*%"


def _skip_regex(text: str, i: int) -> int:
    """`/[#>*_`|]/g` 같은 정규식 리터럴을 건너뛴다(문자 클래스 안의 따옴표·백틱에 속지 않게)."""
    j, n, in_class = i + 1, len(text), False
    while j < n:
        c = text[j]
        if c == "\\":
            j += 2; continue
        if c == "[":
            in_class = True
        elif c == "]":
            in_class = False
        elif c == "/" and not in_class:
            j += 1
            while j < n and text[j].isalpha():
                j += 1
            return j
        elif c == "\n":
            return i + 1
        j += 1
    return i + 1


def scan_astro(text: str):
    out = []
    body, body_line0 = text, 1
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            out += [(l + 2, b, "fm") for l, b, k in scan_js(text[3:end])]
            body_line0 = text[: end + 4].count("\n") + 1
            body = text[end + 4:]

    for m in re.finditer(r"<script[^>]*>(.*?)</script\s*>", body, re.S | re.I):
        base = body_line0 + body[: m.start(1)].count("\n")
        out += [(l + base - 1, b, "script") for l, b, k in scan_js(m.group(1))]
    body = re.sub(r"<script[^>]*>.*?</script\s*>",
                  lambda m: "\n" * m.group(0).count("\n"), body, flags=re.S | re.I)
    body = re.sub(r"<style[^>]*>.*?</style\s*>",
                  lambda m: "\n" * m.group(0).count("\n"), body, flags=re.S | re.I)

    pos, pieces = 0, []
    for m in TAG.finditer(body):
        if m.start() > pos:
            pieces.append(("text", pos, body[pos:m.start()]))
        pieces.append(("tag", m.start(), m.group(0)))
        pos = m.end()
    if pos < len(body):
        pieces.append(("text", pos, body[pos:]))

    for kind, start, chunk in pieces:
        if kind == "text":
            # JSX·Astro 주석(`/* … */`)은 화면 글자가 아니다
            chunk = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), chunk, flags=re.S)
        base = body_line0 + body[:start].count("\n")
        if kind == "tag":
            for mm in ATTR_TEXT.finditer(chunk):
                if re.search(r"[가-힣]", mm.group(1)):
                    out.append((base, mm.group(1), "attr"))
            continue
        cursor = 0
        for m in EXPR.finditer(chunk):
            txt = chunk[cursor:m.start()]
            if txt.strip():
                out.append((base + chunk[:cursor].count("\n"), txt, "html"))
            inner = m.group(0)[1:-1]
            if not inner.strip().startswith("/*"):
                sub = base + chunk[: m.start()].count("\n")
                out += [(l + sub - 1, b, "expr") for l, b, k in scan_js(inner)]
            cursor = m.end()
        tail = chunk[cursor:]
        if tail.strip():
            out.append((base + chunk[:cursor].count("\n"), tail, "html"))
    return out


def collect(include_board: bool):
    hits = []
    for d in DIRS:
        for p in sorted((ROOT / d).rglob("*")):
            if p.suffix not in SUFFIX or not p.is_file():
                continue
            rel = str(p.relative_to(ROOT))
            if rel in SKIP_FILES and not include_board:
                continue
            text = p.read_text(encoding="utf-8")
            segs = scan_astro(text) if p.suffix == ".astro" else scan_js(text)
            for line, body, kind in segs:
                if not body or not re.search(r"[가-힣]", body):
                    continue
                for m in PAIR.finditer(body):
                    if m.group(0) in ALLOW:
                        continue
                    hits.append({"file": rel, "line": line, "kind": kind,
                                 "pair": m.group(0), "text": body.strip()[:160]})
    return hits


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", action="store_true", help="남은 쌍을 파일:줄과 함께 출력")
    ap.add_argument("--include-board", action="store_true", help="스토리 대사(board.ts)까지 센다")
    ap.add_argument("--json", action="store_true", help="JSON으로 출력")
    args = ap.parse_args()

    hits = collect(args.include_board)
    if args.json:
        print(json.dumps({"pairs": len(hits), "hits": hits}, ensure_ascii=False, indent=1))
        return 0

    per: dict[str, int] = {}
    for h in hits:
        per[h["file"]] = per.get(h["file"], 0) + 1
    scope = "board.ts 포함" if args.include_board else "board.ts(스토리 대사) 제외"
    print(f"■ UI 표시 문자열의 작은따옴표 쌍 — {scope}")
    if per:
        for f, n in sorted(per.items(), key=lambda x: -x[1]):
            print(f"  {n:3d}  {f}")
    else:
        print("  0쌍 — 남은 강조 없음")
    print(f"합계: {len(hits)}쌍")
    if args.list:
        for h in hits:
            print(f"  {h['file']}:{h['line']} [{h['kind']}] {h['pair']}\n      {h['text']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
