#!/usr/bin/env python3
"""AI 티가 나는 강조 기호 전수 점검 — `**`·`***`·`""`·`''`·둥근따옴표·`<strong>`.

2026-11-29 사용자 지시로 웹 콘텐츠의 강조 기호를 없앴고, 같은 규칙을 발행 게이트
(`publish_pipeline.py`의 `emphasis_marks`)에 넣었다. 이 스크립트는 그 규칙이 지금 어디까지
지켜지는지 숫자로 보여 준다 — 글이 늘거나 자동 발행이 다시 기호를 들여오면 여기서 먼저 보인다.

검사 범위
  · src/content/posts/*.md — 본문(YAML frontmatter 제외)과 frontmatter의 노출 문구  [실패 기준]
    본문에 박아 넣은 `<strong>` 같은 강조 태그도 같은 기준으로 센다.
  · src/data/**/*.ts, src/pages/**, src/components/** — 화면에 나가는 문자열 리터럴의 `**`  [실패 기준]
    (JSDoc/`//` 주석은 화면 글자가 아니므로 세지 않는다. `010-****-5678` 같은 마스킹은 정상 표기다.)
  · 같은 소스의 `<strong>`·`<em>` 태그와 따옴표 강조는 **참고 수치**로만 보고한다.
    UI 컴포넌트의 경고 문구나 스토리 대사('...')처럼 구조·인용으로 쓰인 자리라 자동 차단하지 않는다.

실행
  python3 scripts/audit_emphasis_marks.py          # 보고 + 위반 있으면 종료 코드 1
  python3 scripts/audit_emphasis_marks.py --quiet  # 합계만
"""

from __future__ import annotations

import argparse
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import publish_pipeline as pipe  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[1]
POSTS = ROOT / "src" / "content" / "posts"
SOURCE_DIRS = ("src/data", "src/pages", "src/components")
SOURCE_SUFFIXES = {".ts", ".tsx", ".astro", ".mjs", ".js"}

# 마스킹 표기(개인정보 가림)는 강조 기호가 아니라 정상 표기다 — `**`는 2개, 마스킹은 3개 이상을 쓴다.
MASK = re.compile(r"[A-Za-z0-9]*[*]{3,}[A-Za-z0-9@.\-]*")


def strip_comments(line: str) -> str:
    s = line.strip()
    if s.startswith(("*", "//", "/*")):
        return ""
    return line


def scan_posts() -> dict[str, int]:
    totals = {"posts": 0, "body": 0, "frontmatter": 0, "bold": 0, "quote": 0, "tag": 0}
    per_post: list[tuple[str, int]] = []
    for path in sorted(POSTS.glob("*.md")):
        fm, body = pipe.parse_markdown(path.read_text(encoding="utf-8"))
        if fm is None:
            continue
        totals["posts"] += 1
        body_hits = pipe.find_emphasis_marks(body)
        fm_hits = [
            (mark, snippet)
            for _path, value in pipe.visible_fm_strings(fm)
            for mark, snippet in pipe.find_emphasis_marks(value)
        ]
        tag_hits = pipe.EMPHASIS_TAG.findall(body)
        totals["body"] += len(body_hits)
        totals["frontmatter"] += len(fm_hits)
        totals["tag"] += len(tag_hits)
        totals["bold"] += sum(1 for m, _ in body_hits + fm_hits if m.startswith("*"))
        totals["quote"] += sum(1 for m, _ in body_hits + fm_hits if not m.startswith("*"))
        if body_hits or fm_hits or tag_hits:
            per_post.append((path.name, len(body_hits) + len(fm_hits) + len(tag_hits)))
    if per_post:
        print("글 — 남은 강조 기호·태그")
        for name, n in per_post:
            print(f"  {name}: {n}")
    return totals


def scan_sources() -> dict[str, int]:
    totals = {"files": 0, "bold": 0, "tag": 0, "quote": 0}
    bold_hits: list[tuple[str, int, str]] = []
    for rel in SOURCE_DIRS:
        base = ROOT / rel
        if not base.exists():
            continue
        for path in sorted(base.rglob("*")):
            if path.suffix not in SOURCE_SUFFIXES:
                continue
            totals["files"] += 1
            for no, line in enumerate(path.read_text(encoding="utf-8").split("\n"), start=1):
                text = strip_comments(line)
                if text and "**" in MASK.sub("", text):
                    totals["bold"] += MASK.sub("", text).count("**")
                    bold_hits.append((str(path.relative_to(ROOT)), no, text.strip()[:110]))
                if text:
                    totals["tag"] += len(pipe.EMPHASIS_TAG.findall(text))
    if bold_hits:
        print("\n소스 — 화면에 나가는 문자열 리터럴의 `**`")
        for rel, no, text in bold_hits:
            print(f"  {rel}:{no}  {text}")
    return totals


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--quiet", action="store_true", help="합계만 보고")
    args = ap.parse_args()

    post = scan_posts()
    src = scan_sources()

    print("\n■ 강조 기호 점검 (목표 0)")
    print(f"  글 {post['posts']}편 · 본문 기호 {post['body']}개 · 노출 문구 {post['frontmatter']}개 · 본문 태그 {post['tag']}개")
    print(f"  굵게(`**`) {post['bold']}개 · 따옴표 {post['quote']}개")
    print(f"  소스 문자열 리터럴의 `**` {src['bold']}개 (파일 {src['files']}개 점검)")
    bad = post["body"] + post["frontmatter"] + post["tag"] + src["bold"]
    print(f"판정: {'통과 (0개)' if bad == 0 else f'실패 — {bad}개 남음'}")
    print(f"  참고(차단 아님): 소스 파일의 `<strong>`·`<em>` 태그 {src['tag']}개 — UI 컴포넌트 강조·경고 문구")
    return 0 if bad == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
