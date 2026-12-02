#!/usr/bin/env python3
"""수치-출처 자동 대조 검산기 (Number Checks).

loupist 의 `Number checks` 방식을 우리 발행 파이프라인에 옮긴 것. 글·스레드 원고에 나오는
숫자를 전부 뽑아, 그 숫자가 **어느 원문에 근거하는지** 하나씩 붙여 본다.

네 가지 일을 한다.

  1. 핵심 수치 전수 추출 — 금액(원·달러), 비율(%), 포인트(%p·bp), 배수, 기간, 개수, 온도.
     문맥(문장)과 위치(본문·표·제목·요약)를 함께 남기고, 연도(1900~2100)·조문 번호(제91조의23)·
     목차·목록 번호·질병코드(G20·V124·D60.9)·날짜는 뺀다.
  2. 1차 원문 대조 — 글에 붙은 `sources` 라벨, `--source-text`/`--source-json` 으로 넘긴 원문,
     `automation/output/collected-*.json`, `reports/*factcheck*.md`, `--source-cache` 스냅샷과
     대조해 MATCHED(그대로 일치) · ROUNDED(반올림·단위 환산 일치) · DERIVED(문서 안 수치의
     계산으로 설명됨) · ANNOTATED(계산 근거를 기록해 둠) · UNLINKED(근거 없음)로 나눈다.
  3. 내부 논리 검사 — 같은 항목이 앞뒤에서 다르게 적힌 경우(3.860% vs 3.85%), 전체 규모의
     비율을 가구·사람 수로 바꿔 단정하는 비약(10.43% → "열 가구 중 한 가구")을 잡는다.
  4. 리포트 — JSON(기계용)과 Markdown(사람용)을 쓰고, 미확인 비율과 치명 불일치로
     수치 정합성 점수(100점)를 낸다.

실행
  python3 scripts/audit_number_checks.py --slug insurance-parkinson-dopamine-g20
  python3 scripts/audit_number_checks.py --slug pension-account-government-bond-20y-compound \
      --source-text ~/tmp/mofe-20261029.txt
  python3 scripts/audit_number_checks.py --threads /workspace/tmp/morning-threads-draft.json
  python3 scripts/audit_number_checks.py --slug economy-stabilization-fund-mortgage-capacity --quiet

발행 파이프라인 연동(2026-12-02 필수 게이트)
  `publish_pipeline.py validate`·`ingest`가 2026-12-02 이후·변경 글에 이 검산을 플래그 없이 자동 실행하고,
  90점 미만이나 내부 논리 불일치(figure-inconsistent·ratio-leap·ratio-mismatch) 1건은 ERROR로 발행을 세운다.
  글 객체를 그대로 받는 `run_post_object()`가 그 경로다(초안은 아직 posts 폴더에 없다).

종료 코드
  0 점수 기준 통과 · 1 미달(재검수) · 2 사용 오류

숫자 읽기 규칙(요지)
  `1,234.5` `4.945%` `-1.9%` `2억 6,256만 원` `958조 7,000억 원` `14만 3,441명` `118만 8,000원`
  `3.860퍼센트` `1.9퍼센트대` `85℃` `12~48시간` 은 수치다. `2026년` `제91조의23` `[별표15]`
  `G20` `V124` `D60.9` `2026. 12. 1.` `1.` `3.` `1차` `4세대` `10분위` `12월` 은 수치가 아니다.
  비교는 표시 자릿수의 절반 안에서 반올림으로 맞춘다(`8.4%` ↔ `8.43%`, `4.95%` ↔ `4.945%`).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP, InvalidOperation
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import publish_pipeline as pipe  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
WORKSPACE = Path(__file__).resolve().parents[3]
POSTS_DIR = ROOT / "src" / "content" / "posts"
AUTOMATION_OUTPUT = ROOT / "automation" / "output"
REPORT_DIR = WORKSPACE / "reports" / "buffetkimz-web" / "number-checks"
KNOWN_PATH = Path(__file__).with_name("number_checks_known.json")
CONSTANTS_PATH = Path(__file__).with_name("number_checks_constants.json")
KST = timezone(timedelta(hours=9))

STATUS_ORDER = ["matched", "rounded", "derived", "annotated", "computed", "assumption", "unlinked"]
STATUS_LABEL = {
    "matched": "일치",
    "rounded": "반올림 일치",
    "derived": "계산 근거",
    "annotated": "근거 기록",
    "computed": "문서 내 산수",
    "assumption": "전제 수치",
    "unlinked": "미확인",
}

# ────────────────────────────── 단위와 척도 ──────────────────────────────

# 한국어 큰 수 단위. 값은 배율(원 기준).
KO_SCALE = {"조": Decimal(10) ** 12, "억": Decimal(10) ** 8, "만": Decimal(10) ** 4, "천": Decimal(10) ** 3}

# 영문 척도어도 읽는다(출처가 영문 표·보도자료인 경우).
EN_SCALE = {
    "thousand": Decimal(10) ** 3,
    "million": Decimal(10) ** 6,
    "mn": Decimal(10) ** 6,
    "billion": Decimal(10) ** 9,
    "bn": Decimal(10) ** 9,
    "trillion": Decimal(10) ** 12,
    "tn": Decimal(10) ** 12,
}

# 단위 → 계열(family). 계열이 같아야 같은 종류의 수치로 비교한다.
UNIT_FAMILY = {
    "%": "pct",
    "％": "pct",
    "퍼센트": "pct",
    "프로": "pct",
    "%포인트": "pp",
    "%p": "pp",
    "퍼센트포인트": "pp",
    "bp": "bp",
    "bps": "bp",
    "베이시스포인트": "bp",
    "배": "multiple",
    "원": "krw",
    "달러": "usd",
    "불": "usd",
    "명": "count",
    "사람": "count",
    "개": "count",
    "건": "count",
    "곳": "count",
    "가구": "count",
    "척": "count",
    "년": "period",
    "개월": "period",
    "달": "period",
    "시간": "time",
    "분": "time",
    "초": "time",
    "일": "time",
    "도": "temp",
    "℃": "temp",
    "포인트": "point",
    "p": "point",
    "세": "age",
    "살": "age",
    "회": "count",
    "번": "count",
}

# 수치 성격별 무게 — 점수에서 미확인 하나가 깎는 정도를 가른다.
FAMILY_WEIGHT = {
    "krw": 1.0,
    "usd": 1.0,
    "pct": 1.0,
    "pp": 1.0,
    "bp": 0.9,
    "multiple": 0.9,
    "temp": 0.7,
    "time": 0.6,
    "period": 0.5,
    "count": 0.5,
    "point": 0.5,
    "age": 0.4,
    "none": 0.6,
}

MONEY_FAMILIES = {"krw", "usd"}

# 같은 계열 안에서 같은 뜻인 단위 표기, 그리고 서로 환산되는 단위(년↔개월, 시간↔분↔초).
UNIT_CANON = {
    "％": "%",
    "퍼센트": "%",
    "프로": "%",
    "%포인트": "pp",
    "%p": "pp",
    "퍼센트포인트": "pp",
    "bps": "bp",
    "베이시스포인트": "bp",
    "불": "달러",
    "달": "개월",
}
# 단위 → (기준 단위로의 배율) — 기간은 개월, 시간은 초를 기준으로 둔다.
UNIT_TO_BASE = {
    "년": ("period", Decimal(12)),
    "개월": ("period", Decimal(1)),
    "시간": ("time", Decimal(3600)),
    "분": ("time", Decimal(60)),
    "초": ("time", Decimal(1)),
    "일": ("time", Decimal(86400)),
}


def canon_unit(unit: str) -> str:
    return UNIT_CANON.get(unit, unit)

# 숫자 바로 뒤에 붙는 단위 — 긴 것부터 맞춘다.
TRAILING_UNITS = [
    "%포인트",
    "퍼센트포인트",
    "%p",
    "퍼센트",
    "베이시스포인트",
    "bps",
    "bp",
    "％",
    "%",
    "개월",
    "시간",
    "달러",
    "포인트",
    "가구",
    "사람",
    "프로",
    "불",
    "원",
    "명",
    "개",
    "건",
    "곳",
    "척",
    "년",
    "분",
    "초",
    "일",
    "도",
    "℃",
    "세",
    "살",
    "회",
    "번",
    "달",
    "배",
]

NUM_RE = re.compile(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?")

# 문장 경계: 마침표·물음표·느낌표 뒤 공백, 또는 줄바꿈. 소수점(`3.860`)은 앞이 숫자라 걸리지 않는다.
SENT_END_RE = re.compile(r"(?<=[.!?])(?=\s)|(?<=[.!?])$|\n")

# 앞이 이러면 수치가 아니다(법령 조문·별표·분위·차수·질병코드·목록 번호).
ARTICLE_BEFORE = re.compile(r"(별표|별지|분위|차|세대|단계|종|급|호|항|쪽|페이지|번째)\s*$")
ROMAN_LETTERS = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz")

# 문맥 키워드에서 빼는 흔한 말.
STOPWORDS = {
    "그리고", "그래서", "그런데", "하지만", "그러나", "또한", "이것", "저것", "그것",
    "있습니다", "합니다", "입니다", "됩니다", "경우", "때문", "대한", "위해", "통해",
    "따라", "보다", "만큼", "정도", "가운데", "다음", "이런", "저런", "그런", "여기",
    "저기", "거기", "우리", "여러", "모두", "각각", "다시", "아직", "이미", "바로",
    "원", "만원", "억원", "조원", "퍼센트", "프로", "달러", "포인트", "정도", "기준",
    "숫자", "금액", "비율", "수치", "내용", "부분", "사람", "경우", "생각", "이야기",
    "그것이", "이것이", "무엇", "어떤", "얼마", "한번", "두번", "세번",
}


# ────────────────────────────── 자료 구조 ──────────────────────────────


@dataclass
class Figure:
    raw: str
    value: Decimal
    family: str
    unit: str
    quantum: Decimal  # 표시 자릿수의 최소 단위(반올림 허용 폭의 두 배)
    start: int
    end: int
    field: str  # body · table · title · description · summary · hook · gain · compare
    line: int
    sentence: str
    before: str
    after: str
    negative: bool = False
    status: str = "unlinked"
    evidence: dict = field(default_factory=dict)
    materiality: float = 1.0
    weight: float = 1.0
    approx: bool = False
    block: int = 0

    @property
    def key(self) -> str:
        return f"{self.family}:{self.raw}"

    @property
    def headline(self) -> bool:
        return self.field in ("title", "description", "summary", "hook")

    @property
    def signed_value(self) -> Decimal:
        return -self.value if self.negative else self.value

    def as_dict(self) -> dict:
        return {
            "raw": self.raw,
            "value": float(self.signed_value),
            "family": self.family,
            "unit": self.unit,
            "quantum": float(self.quantum),
            "field": self.field,
            "line": self.line,
            "headline": self.headline,
            "approx": self.approx,
            "sentence": self.sentence.strip()[:300],
            "context": f"…{self.before}【{self.raw}】{self.after}…",
            "status": self.status,
            "statusLabel": STATUS_LABEL[self.status],
            "weight": self.weight,
            "evidence": self.evidence,
        }


@dataclass
class Segment:
    source: str
    text: str


@dataclass
class Finding:
    level: str  # warn · info
    code: str
    message: str
    where: str = ""

    def as_dict(self) -> dict:
        return {"level": self.level, "code": self.code, "message": self.message, "where": self.where}


# ────────────────────────────── 숫자 읽기 ──────────────────────────────


def _dec(text: str) -> Decimal:
    try:
        return Decimal(text)
    except (InvalidOperation, ValueError):
        return Decimal(0)


def _mask_noise(text: str) -> tuple[str, list[tuple[int, int]]]:
    """URL·이미지 경로·코드블록을 공백으로 덮어 수치로 읽지 않게 한다(길이는 유지)."""
    spans: list[tuple[int, int]] = []

    def blank(m: re.Match) -> str:
        spans.append((m.start(), m.end()))
        return " " * (m.end() - m.start())

    text = re.sub(r"```[\s\S]*?```", blank, text)
    text = re.sub(r"\]\([^)]*\)", blank, text)
    text = re.sub(r"https?://\S+", blank, text)
    text = re.sub(r"!\[[^\]]*\]", blank, text)
    text = re.sub(r"<[^>\n]{0,200}>", blank, text)
    text = re.sub(r"/[A-Za-z0-9_\-./]*\.(?:webp|png|jpg|jpeg|html|md|json)", blank, text)
    return text, spans


def _read_amount(text: str, start: int) -> tuple[Decimal, int, int, list[str], Decimal] | None:
    """`start`에서 시작하는 수치 하나를 읽는다.

    반환: (값, 끝 위치, 소수 자릿수, 구성 문자열 목록, 마지막 조각의 척도)
    `2억 6,256만 원`처럼 척도가 섞인 합성 수는 조각별로 더해 한 수치로 만든다.
    2억 6,256만 = 2×10^8 + 6,256×10^4 = 262,560,000.
    """
    m = NUM_RE.match(text, start)
    if not m:
        return None
    first = m.group(0)
    pending = _dec(first.replace(",", ""))
    pending_decimals = len(first.split(".")[1]) if "." in first else 0
    total = Decimal(0)
    last_scale = Decimal(1)
    last_decimals = pending_decimals
    parts = [first]
    end = m.end()
    while True:
        j = end
        if j < len(text) and text[j] == " ":
            j += 1
        if j >= len(text) or text[j] not in KO_SCALE:
            total += pending
            last_scale = Decimal(1)
            last_decimals = pending_decimals
            break
        # `제91조의23`, `118조의5`, `650조 2항` 같은 조문 표기는 척도가 아니다.
        if text[j] == "조" and j + 1 < len(text) and text[j + 1] == "의":
            total += pending
            last_scale = Decimal(1)
            last_decimals = pending_decimals
            break
        if text[j] == "조" and re.search(r"(법|령|칙|규|약관|규정|급)$", text[max(0, j - 6) : j].rstrip()):
            total += pending
            last_scale = Decimal(1)
            last_decimals = pending_decimals
            break
        if text[j] == "조" and j + 1 < len(text) and re.match(r"[가는을를에의부]", text[j + 1]):
            total += pending
            last_scale = Decimal(1)
            last_decimals = pending_decimals
            break
        if text[j] == "조" and re.match(r"\s?\d+\s*[항호②③④⑤]", text[j + 1 : j + 8]):
            total += pending
            last_scale = Decimal(1)
            last_decimals = pending_decimals
            break
        scale = KO_SCALE[text[j]]
        nxt = j + 1
        k = nxt
        if k < len(text) and text[k] == " ":
            k += 1
        m2 = NUM_RE.match(text, k)
        # `2억 원`처럼 뒤에 수치가 없으면 이 조각에 척도를 붙이고 끝낸다.
        if not m2 or text[nxt:k].strip() or (m2 and text[nxt:k].strip()):
            total += pending * scale
            last_scale = scale
            last_decimals = pending_decimals
            parts.append(text[j])
            end = nxt
            break
        total += pending * scale
        parts += [text[j], m2.group(0)]
        pending = _dec(m2.group(0).replace(",", ""))
        pending_decimals = len(m2.group(0).split(".")[1]) if "." in m2.group(0) else 0
        last_scale = Decimal(1)
        last_decimals = pending_decimals
        end = m2.end()

    return total, end, last_decimals, parts, last_scale


def _trailing_unit(text: str, pos: int) -> tuple[str, int]:
    """숫자 뒤 단위를 읽는다. 공백 하나까지 붙여 읽는다."""
    for gap in ("", " "):
        i = pos + len(gap)
        if text[pos:i] != gap:
            continue
        for unit in TRAILING_UNITS:
            if text.startswith(unit, i):
                # `분위`(10분위)·`3분의 1`은 시간 단위가 아니다.
                if unit == "분" and text.startswith(("분위", "분의"), i):
                    continue
                if unit == "도" and text.startswith("도입", i):
                    continue
                if unit == "년" and text.startswith("년생", i):
                    continue
                if unit == "세" and text.startswith("세대", i):
                    continue
                return unit, i + len(unit)
    return "", pos


def _range_unit(text: str, pos: int) -> tuple[str, str] | None:
    """`50~70%`, `0.05·0.1·0.25%포인트`, `1억·3억·5억 원`처럼 뒤쪽에만 붙은 단위를
    앞 수치가 함께 쓴다. 구분자와 수치만 이어질 때만 넘어간다."""
    cursor = pos
    for _ in range(6):
        rest = text[cursor : cursor + 24]
        m = re.match(r"\s?[~∼\-–·,／/&]\s?(\d[\d,.]*)", rest)
        if not m:
            return None
        num_end = cursor + m.end()
        far = _read_amount(text, cursor + m.end() - len(m.group(1)))
        if far is None:
            return None
        unit, unit_end = _trailing_unit(text, far[1])
        family = UNIT_FAMILY.get(unit, "")
        # `10.76조·2020년`처럼 뒤 항목이 연도면 단위를 물려받지 않는다.
        if unit == "년" and Decimal(1900) <= far[0] <= Decimal(2100):
            return None
        if family and family != "none":
            return unit, family
        cursor = max(num_end, far[1])
    return None


def _prev_char(text: str, pos: int) -> str:
    i = pos - 1
    while i >= 0 and text[i] == " ":
        i -= 1
    return text[i] if i >= 0 else ""


def _is_date_or_code(text: str, start: int, end: int, has_unit: bool = False) -> tuple[bool, str]:
    """날짜·질병코드·버전·목록 번호처럼 수치가 아닌 것을 걸러 낸다."""
    glued = text[start - 1] if start > 0 else ""
    prev = _prev_char(text, start)
    # `G20`·`V124`·`D60.9`처럼 글자에 붙은 수는 코드다. `ETF 15.4%`처럼 띄어 쓴 것은 수치다.
    if glued and (glued in ROMAN_LETTERS or glued.isdigit()):
        return True, "code"
    if glued in ("-", "−", "–"):
        # `-1.9%`는 부호다. `2026-12`, `3-5`처럼 앞이 숫자면 날짜·범위다.
        if start >= 2 and (text[start - 2].isdigit() or text[start - 2] in "-/"):
            return True, "date"
    elif glued and glued in "_/.#+":
        return True, "code"
    if glued == "제":
        return True, "article"
    if prev.isdigit():
        return True, "code"
    nxt = text[end] if end < len(text) else ""
    # `2026-12-02`, `2026. 12. 2.`, `10-K`, `3.` 목록 번호
    if nxt in "-/":
        if end + 1 < len(text) and (text[end + 1].isdigit() or text[end + 1] in "-/"):
            return True, "date"
    if not has_unit and nxt == "." and end + 1 < len(text) and text[end + 1] in " \t\n":
        return True, "ordinal"
    if not has_unit and nxt == "." and end + 1 >= len(text):
        return True, "ordinal"
    if nxt == ":":
        return True, "time"
    if nxt in ROMAN_LETTERS:
        return True, "code"
    window = text[max(0, start - 8) : start]
    if ARTICLE_BEFORE.search(window):
        return True, "article"
    return False, ""


def extract_figures(
    text: str,
    field_name: str = "body",
    *,
    allow_years: bool = False,
    corpus: bool = False,
    base_offset: int = 0,
    sentence_map: list[tuple[int, int, str]] | None = None,
) -> list[Figure]:
    """본문 한 덩어리에서 수치를 뽑는다.

    corpus=True 이면 점수·문맥용 무게를 붙이지 않고 원문 안 숫자만 모은다.
    """
    masked, _ = _mask_noise(text)
    blocks = block_spans(text)
    figures: list[Figure] = []
    i = 0
    while True:
        m = NUM_RE.search(masked, i)
        if not m:
            break
        start = m.start()
        read = _read_amount(masked, start)
        if read is None:
            i = m.end()
            continue
        value, end, decimals, parts, last_scale = read
        unit, unit_end = _trailing_unit(masked, end)
        # 단위가 없는데 뒤 글자가 영문이면 코드(`005930`, `10Y`)로 본다.
        if not unit and end < len(masked) and masked[end] in ROMAN_LETTERS:
            i = m.end()
            continue
        bad, reason = _is_date_or_code(masked, start, unit_end or end, has_unit=bool(unit))
        if bad:
            i = max(m.end(), unit_end)
            continue

        family = UNIT_FAMILY.get(unit, "")
        if not family:
            # 범위 표기(`50~70%`, `70~79세`)는 뒤 수치의 단위를 함께 쓴다.
            inherited = _range_unit(masked, max(unit_end, end))
            if inherited:
                unit, family = inherited
        if not family:
            # 단위가 없으면 4자리 연도인지 먼저 본다.
            if value == value.to_integral_value() and Decimal(1900) <= value <= Decimal(2100):
                if not allow_years:
                    i = max(m.end(), unit_end)
                    continue
            # 단위 없는 한세 자리 정수는 수치가 아니라 번호·인용 표시다(loupist 규칙).
            if value == value.to_integral_value() and value < 1000 and not decimals and len(parts) == 1:
                i = max(m.end(), unit_end)
                continue
            # `1억까지`, `10.76조`처럼 한국어 척도만 붙은 수는 원화 금액이다.
            family = "krw" if last_scale > 1 else "none"
        elif family == "period" and unit == "년":
            if value == value.to_integral_value() and Decimal(1900) <= value <= Decimal(2100):
                # 2026년은 연도 표기다.
                i = max(m.end(), unit_end)
                continue
        elif family == "time" and unit == "일" and value <= 31 and not decimals:
            # `12월 31일`, `1일부터`처럼 달력 날짜로 쓰인 날은 수치가 아니다.
            i = max(m.end(), unit_end)
            continue

        # 표시 최소 단위 = 마지막 조각의 자릿수 × 마지막 척도
        # (`2억 6,256만 원`은 1만 원 단위, `52만 가구`는 1만 가구 단위, `4.945%`는 0.001)
        quantum = last_scale / (Decimal(10) ** decimals)

        # 부호: 앞의 -·−·△·▲
        negative = False
        k = start - 1
        while k >= 0 and masked[k] == " ":
            k -= 1
        if k >= 0 and masked[k] in "-−–—△▽":
            negative = True
        elif k >= 0 and masked[k] == "(" and unit_end < len(masked) and masked[unit_end:unit_end + 1] == ")":
            negative = True

        raw = masked[start:max(unit_end, end)].strip()
        sent = ""
        if sentence_map:
            for s0, s1, s_text in sentence_map:
                if s0 <= start <= s1:
                    sent = s_text
                    break
        if not sent:
            sent = _sentence_at(text, start)
        approx = bool(re.search(r"(쯤|가량|내외|얼추|대략|약\s?\d|정도)", sent))
        line = text.count("\n", 0, start) + 1
        figures.append(
            Figure(
                raw=raw,
                value=value,
                family=family,
                unit=unit,
                quantum=quantum,
                start=start + base_offset,
                end=max(unit_end, end) + base_offset,
                field=field_name,
                line=line,
                sentence=sent,
                before=norm_space(text[max(0, start - 40) : start]),
                after=norm_space(text[max(unit_end, end) : max(unit_end, end) + 40]),
                negative=negative,
                approx=approx,
                block=block_of(blocks, start),
                weight=1.0 if corpus else FAMILY_WEIGHT.get(family, 0.6),
            )
        )
        i = max(m.end(), unit_end)
    return figures


def norm_space(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def block_spans(text: str) -> list[tuple[int, int]]:
    """빈 줄로 나뉜 문단(표는 줄 단위) 구간 — 같은 문단 안의 수치는 함께 계산된 값이다."""
    spans: list[tuple[int, int]] = []
    pos = 0
    for chunk in text.split("\n\n"):
        if chunk.lstrip().startswith("|"):
            sub = 0
            for line in chunk.split("\n"):
                spans.append((pos + sub, pos + sub + len(line)))
                sub += len(line) + 1
        else:
            spans.append((pos, pos + len(chunk)))
        pos += len(chunk) + 2
    return spans


def block_of(spans: list[tuple[int, int]], pos: int) -> int:
    for i, (start, end) in enumerate(spans):
        if start <= pos <= end:
            return i
    return -1


def sentence_spans(text: str) -> list[tuple[int, int, str]]:
    spans: list[tuple[int, int, str]] = []
    line_start = 0
    for raw_line in text.split("\n"):
        line_end = line_start + len(raw_line)
        pos = line_start
        for m in re.finditer(r"[.!?](?=\s|$)", raw_line):
            end = line_start + m.end()
            spans.append((pos, end, text[pos:end]))
            pos = end
        if pos < line_end:
            spans.append((pos, line_end, text[pos:line_end]))
        line_start = line_end + 1
    return spans


def _sentence_at(text: str, pos: int) -> str:
    start = max(text.rfind("\n", 0, pos), text.rfind(". ", 0, pos), text.rfind("? ", 0, pos)) + 1
    end_candidates = [x for x in (text.find("\n", pos), text.find(". ", pos), text.find("? ", pos)) if x >= 0]
    end = min(end_candidates) + 1 if end_candidates else len(text)
    return norm_space(text[start:end])


def quantize(value: Decimal, quantum: Decimal) -> Decimal:
    if quantum <= 0:
        return value
    try:
        return (value / quantum).quantize(Decimal(1), rounding=ROUND_HALF_UP) * quantum
    except (InvalidOperation, ArithmeticError):
        return value


def close(source: Decimal, fig: Figure) -> bool:
    """표시 자릿수의 절반 안이면 같은 값으로 본다(`8.4%` ↔ `8.43%`, `1억 2,077만` ↔ 120,775,000).

    loupist 규칙과 같다 — 적힌 마지막 자리의 반 단위 안에 있으면 반올림 일치다.
    `쯤`·`약`처럼 근사임을 밝힌 수치는 1% 안까지 같은 값으로 본다(`7,540달러쯤` ↔ 7,541.5).
    """
    if fig.quantum <= 0:
        return source == fig.value
    tolerance = fig.quantum / 2
    if fig.approx:
        tolerance = max(tolerance, abs(fig.value) * Decimal("0.01"))
    return abs(source - fig.value) <= tolerance + Decimal("1e-9")



def truncates_to(source: Decimal, fig: Figure) -> bool:
    """`52만 가구`처럼 잘라 쓴 어림표기도 같은 값으로 본다(52만 970 → 52만)."""
    if fig.quantum <= 0:
        return source == fig.value
    try:
        return (source / fig.quantum).to_integral_value(rounding=ROUND_DOWN) * fig.quantum == fig.value
    except (InvalidOperation, ArithmeticError):
        return False


# ────────────────────────────── 대조 원문 ──────────────────────────────


def load_collected(path: Path | None = None) -> list[Segment]:
    """수집 원문(자동 수집 JSON)의 제목·요약을 대조 구간으로 만든다."""
    if path is None:
        candidates = sorted(AUTOMATION_OUTPUT.glob("collected-*.json"))
        if not candidates:
            return []
        path = candidates[-1]
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    segs: list[Segment] = []
    for source in data.get("sources", []) or []:
        name = source.get("source_name") or source.get("source_id") or path.name
        for item in source.get("items", []) or []:
            body = " ".join(str(x) for x in (item.get("title"), item.get("summary")) if x)
            if body.strip():
                segs.append(Segment(f"collected:{name}", body))
    return segs


def load_factcheck_reports() -> list[Segment]:
    segs: list[Segment] = []
    for pattern in ("reports/*factcheck*.md", "reports/*/*factcheck*.md", "apps/buffetkimz-web/reports/*factcheck*.md"):
        for path in sorted(WORKSPACE.glob(pattern)):
            try:
                segs.append(Segment(f"factcheck:{path.name}", path.read_text(encoding="utf-8")))
            except OSError:
                continue
    return segs


def load_text_file(path: Path) -> list[Segment]:
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    return [Segment(f"text:{path.name}", text)]


def json_segments(data, source: str, depth: int = 0) -> list[Segment]:
    """JSON에서 문자열·숫자 값을 모두 대조 구간으로 편다."""
    segs: list[Segment] = []
    if depth > 8:
        return segs
    if isinstance(data, dict):
        for key, value in data.items():
            if isinstance(value, (dict, list)):
                segs += json_segments(value, f"{source}.{key}", depth + 1)
            elif isinstance(value, bool) or value is None:
                continue
            elif isinstance(value, (int, float)):
                segs.append(Segment(f"json:{source}.{key}", str(value)))
            elif isinstance(value, str) and value.strip():
                segs.append(Segment(f"json:{source}.{key}", value))
    elif isinstance(data, list):
        for idx, value in enumerate(data):
            segs += json_segments(value, f"{source}[{idx}]", depth + 1)
    return segs


CACHE_DIR = WORKSPACE / ".cache" / "number-checks"
UA = "Mozilla/5.0 (compatible; buffetkimz-number-check/1.0; +https://buffetkimz.com)"


def html_to_text(raw: str) -> str:
    raw = re.sub(r"(?is)<script[\s\S]*?</script>", " ", raw)
    raw = re.sub(r"(?is)<style[\s\S]*?</style>", " ", raw)
    raw = re.sub(r"(?is)<noscript[\s\S]*?</noscript>", " ", raw)
    raw = re.sub(r"(?s)<[^>]+>", " ", raw)
    raw = raw.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    return re.sub(r"[ \t\r\f\v]+", " ", raw)


def fetch_source_text(url: str, cache_dir: Path = CACHE_DIR, ttl_days: int = 7) -> tuple[str, str]:
    """출처 URL의 본문을 받아 캐시에 둔다. (텍스트, 오류) — 실패하면 텍스트가 빈 문자열.

    한 번 받은 원문은 `ttl_days` 동안 다시 받지 않는다. 대조 원문을 남겨 두면
    나중에 같은 글을 다시 검산할 때 네트워크 없이 같은 결과가 나온다.
    """
    import hashlib
    import urllib.error
    import urllib.parse
    import urllib.request

    cache_dir.mkdir(parents=True, exist_ok=True)
    key = hashlib.sha1(url.encode("utf-8")).hexdigest()[:20]
    path = cache_dir / f"{key}.txt"
    if path.exists() and (datetime.now().timestamp() - path.stat().st_mtime) < ttl_days * 86400:
        return path.read_text(encoding="utf-8", errors="replace"), ""
    # 한글 주소(`law.go.kr/법령/…`)는 퍼센트 인코딩해 보낸다.
    safe_url = urllib.parse.quote(url, safe=":/?&=#%+@!$,;'()*[]~-._")
    req = urllib.request.Request(safe_url, headers={"User-Agent": UA, "Accept-Language": "ko,en;q=0.8"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310
            raw = resp.read(4_000_000)
            charset = resp.headers.get_content_charset() or ""
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError,
            UnicodeEncodeError, ValueError) as exc:
        return "", f"{type(exc).__name__}: {exc}"
    text = ""
    for enc in (charset, "utf-8", "cp949", "euc-kr"):
        if not enc:
            continue
        try:
            text = raw.decode(enc, errors="strict")
            break
        except (UnicodeDecodeError, LookupError):
            continue
    if not text:
        text = raw.decode("utf-8", errors="replace")
    text = html_to_text(text) if "<" in text[:2000] else text
    # 받은 원문은 길게 남기지 않는다 — 비교에 필요한 만큼만.
    text = text[:600_000]
    path.write_text(text, encoding="utf-8")
    return text, ""


def load_source_cache(directory: Path) -> list[Segment]:
    segs: list[Segment] = []
    for path in sorted(directory.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in (".txt", ".md", ".html", ".htm", ".json"):
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if path.suffix.lower() in (".html", ".htm"):
            text = re.sub(r"<script[\s\S]*?</script>", " ", text)
            text = re.sub(r"<style[\s\S]*?</style>", " ", text)
            text = re.sub(r"<[^>]+>", " ", text)
        segs.append(Segment(f"cache:{path.name}", text))
    return segs


@dataclass
class Corpus:
    segments: list[Segment] = field(default_factory=list)
    _numbers: list[tuple[Segment, Figure]] | None = None

    def add(self, segs: list[Segment]) -> None:
        self.segments += [s for s in segs if s.text and s.text.strip()]
        self._numbers = None

    def numbers(self) -> list[tuple[Segment, Figure]]:
        if self._numbers is None:
            out: list[tuple[Segment, Figure]] = []
            for seg in self.segments:
                for fig in extract_figures(seg.text, "corpus", corpus=True, allow_years=False):
                    out.append((seg, fig))
            self._numbers = out
        return self._numbers

    def describe(self) -> list[dict]:
        counts: dict[str, int] = {}
        for seg in self.segments:
            counts[seg.source] = counts.get(seg.source, 0) + 1
        return [{"source": k, "segments": v} for k, v in sorted(counts.items())]


# ────────────────────────────── 대조 · 계산 ──────────────────────────────


def match_corpus(fig: Figure, corpus: Corpus) -> tuple[str, dict] | None:
    """원문에서 같은 수치를 찾는다. (status, evidence) 또는 None."""
    entries = corpus.numbers()
    target = fig.value
    family = fig.family
    best = None
    for seg, num in entries:
        if num.value <= 0 and target > 0:
            continue
        value = num.value
        nfam = num.family
        # 계열 호환: 단위 없는 수치는 어느 계열과도 자릿수로 비교한다.
        # 계열이 같아야 같은 수치다. 단위가 적히지 않은 원문 수는 금액에만 견줄 수 있다
        # (loupist 규칙 — 척도 표기가 없는 맨 숫자는 단위 있는 수치를 뒷받침하지 못한다).
        compatible = (
            nfam == family
            or (family in MONEY_FAMILIES and nfam == "none")
            or (family == "none" and nfam in MONEY_FAMILIES)
            or (family == "none" and fig.quantum < 1 and nfam in ("pct", "pp", "bp", "multiple"))
            or (family == "pp" and nfam == "bp")
            or (family == "bp" and nfam == "pp")
        )
        if not compatible:
            continue
        candidates: list[tuple[Decimal, str]] = []
        if family in MONEY_FAMILIES and nfam in MONEY_FAMILIES and nfam != family and nfam != "none":
            continue  # 통화가 다르면 자릿수만 같은 것은 근거가 아니다.
        # 같은 계열이라도 단위가 다르면 다른 수치다(`6개월` ≠ `6년`, `3개` ≠ `3회`).
        if family not in MONEY_FAMILIES and family != "none":
            same_unit = canon_unit(num.unit) == canon_unit(fig.unit) or {family, nfam} == {"pp", "bp"}
            if not same_unit:
                a = UNIT_TO_BASE.get(canon_unit(num.unit))
                b = UNIT_TO_BASE.get(canon_unit(fig.unit))
                if a and b and a[0] == b[0]:
                    candidates.append((num.value * a[1] / b[1], "unit-conversion"))
                continue
        if nfam in ("pp", "bp") and family in ("pp", "bp") and nfam != family:
            candidates.append((value / Decimal(100) if nfam == "bp" else value * Decimal(100), "unit-conversion"))
        if family == "pct" and nfam == "none" and abs(value) < Decimal(2):
            candidates.append((value * Decimal(100), "fraction"))
        candidates.append((value, "exact"))
        for cand, how in candidates:
            status = None
            if close(cand, fig) and (not fig.negative or how != "exact"):
                status = "matched" if (cand == target and how == "exact") else "rounded"
            if status is None:
                continue
            rank = (0 if status == "matched" else 1, 0 if how == "exact" else 1)
            if best is None or rank < best[0]:
                best = (
                    rank,
                    status,
                    {
                        "kind": "passage",
                        "source": seg.source,
                        "sourceValue": num.raw,
                        "sourceValueNormalized": float(num.value),
                        "matchType": "exact" if status == "matched" else how,
                        "snippet": _snippet(seg.text, num.start, num.end),
                    },
                )
            if status == "matched" and how == "exact":
                return status, best[2]
    if best:
        return best[1], best[2]
    return None


def _snippet(text: str, start: int, end: int, width: int = 48) -> str:
    left = max(0, start - width)
    right = min(len(text), end + width)
    piece = re.sub(r"\s+", " ", text[left:right]).strip()
    return f"…{piece}…"


def _fmt_krw(value: Decimal) -> str:
    v = value
    jo = v // (Decimal(10) ** 12)
    rem = v - jo * (Decimal(10) ** 12)
    eok = rem // (Decimal(10) ** 8)
    rem2 = rem - eok * (Decimal(10) ** 8)
    man = rem2 // (Decimal(10) ** 4)
    won = rem2 - man * (Decimal(10) ** 4)
    parts = []
    if jo:
        parts.append(f"{int(jo):,}조")
    if eok:
        parts.append(f"{int(eok):,}억")
    if man:
        parts.append(f"{int(man):,}만")
    if won:
        parts.append(f"{int(won):,}")
    return " ".join(parts) + "원" if parts else "0원"


DERIVABLE = {"krw", "usd", "pct", "pp", "bp", "multiple", "count", "none"}


def _show(fig: Figure) -> str:
    """계산식에 쓰는 짧은 표기."""
    if fig.family in MONEY_FAMILIES:
        return _fmt_krw(fig.value)
    return fig.raw.strip()


def _formula(a: str, op: str, b: str = "") -> str:
    return f"{a} {op} {b}".strip() if b else f"{a}{op}"


def _mentions(fig: Figure, words: str) -> bool:
    return bool(re.search(words, fig.sentence or ""))


def derive(
    fig: Figure,
    pool: list[Figure],
    *,
    basis: str,
) -> tuple[str, dict] | None:
    """글 안 수치의 계산으로 설명되는지 본다(loupist `calculated` 검사에 해당).

    원문에 없는 수치라도 다른 수치에서 곱셈·나눗셈·복리·세금 계산으로 정확히 나오면
    '계산 근거'로 남기고 공식을 리포트에 적는다. 수치가 많은 글에서는 아무 숫자나
    맞아떨어지므로, 뜻이 통하는 식만 계열별로 인정한다.

      돈   : 가±나, 가×(1±비율), 가×비율, 가−나×비율(세금), 가×배수,
              가×(1+비율)^연수, 가×(1+비율×연수), 연 금리÷12(월 이자)
      비율 : 가±나(같은 문장·이웃 줄), 돈÷돈×100, 개수 증감률, (배수−1)×100,
              수익률×(1−세율)(세후를 말하는 문장에서만)
      %p   : 가−나(두 금리의 차)
      배수 : 돈÷돈, 1+비율, (1+비율)^연수
      개수 : 가±나

    기간·시간·온도는 계산 대상이 아니다(달력·구조상 사실이지 산수가 아니다).
    후보 찾기는 실수(float)로 하고, 창 안에 든 것만 Decimal 로 확인한다(속도).
    """
    if fig.family not in DERIVABLE or fig.value <= 0:
        return None
    target = float(fig.value)
    q = float(fig.quantum) if fig.quantum > 0 else 0.0
    half = q / 2 if q else 0.0
    if fig.approx:
        half = max(half, abs(target) * 0.01)
    lo, hi = target - half, target + half
    exact = target
    tol = max(half, 1e-9)

    eps = max(1e-9, abs(target) * 1e-12)

    def hit(value: float) -> bool:
        # 실수 연산 오차(1e8 규모에서 1e-8)를 흡수한다. 허용 폭(quantum/2)보다 훨씬 작다.
        return lo - eps <= value <= hi + eps

    def ok(method: str, formula: str, operands: list[Figure]) -> tuple[str, dict]:
        return "derived", {
            "kind": "derived",
            "formula": formula,
            "operands": [o.raw.strip() for o in operands],
            "method": method,
            "basis": basis,
            "_refs": operands,
        }

    pool = [f for f in pool if f is not fig and f.value > 0 and f.value != fig.value]
    vals = [(float(f.value), f) for f in pool]
    same_money = [(v, f) for v, f in vals if f.family == fig.family]
    pcts = [(v, f) for v, f in vals if f.family == "pct"]
    rates = [(v, f) for v, f in vals if f.family in ("pct", "pp", "bp")]
    counts = [(v, f) for v, f in vals if f.family == "count"]
    multiples = [(v, f) for v, f in vals if f.family == "multiple"]
    years = [(v, f) for v, f in vals if f.family == "period" and f.unit in ("년", "개월") and v > 0]

    if fig.family in MONEY_FAMILIES:
        below = [(v, f) for v, f in same_money if v <= hi]
        above = [(v, f) for v, f in same_money if v >= lo]
        # 1) 전제 금액에 비율을 곱하는 계산(이자·세후·복리) — 표와 본문에서 가장 흔하다.
        for av, a in same_money:
            for pv, p in rates:
                rate = pv / 100
                if rate <= 0:
                    continue
                if hit(av * (1 + rate)):
                    return ok("rate", _formula(_show(a), "×(1+", _show(p) + ")"), [a, p])
                if hit(av * (1 - rate)):
                    return ok("rate", _formula(_show(a), "×(1−", _show(p) + ")"), [a, p])
                if hit(av * rate):
                    return ok("rate", _formula(_show(a), "×", _show(p)), [a, p])
                if hit(av * rate / 12):
                    return ok("monthly", _formula(_show(a), f"×{_show(p)}÷12"), [a, p])
                for yv, y in years:
                    n = yv if y.unit == "년" else yv / 12
                    if n <= 0 or n > 60:
                        continue
                    if hit(av * (1 + rate * n)):
                        return ok("simple", _formula(_show(a), f"×(1+{_show(p)}×", _show(y) + ")"), [a, p, y])
                    if n == int(n) and hit(av * ((1 + rate) ** int(n))):
                        return ok("compound", _formula(_show(a), f"×(1+{_show(p)})^{int(n)}"), [a, p, y])
            for mv, m in multiples:
                if hit(av * mv):
                    return ok("multiple", _formula(_show(a), "×", _show(m)), [a, m])
        # 2) 세금·차액: 가 − 나×비율
        for av, a in above:
            for pv, p in rates:
                rate = pv / 100
                if rate <= 0:
                    continue
                if av - target < 0:
                    continue
                for bv, b in below:
                    if b is a:
                        continue
                    if hit(av - bv * rate):
                        return ok("tax", _formula(_show(a), f"− {_show(b)}×", _show(p)), [a, b, p])
                    if hit(av + bv * rate):
                        return ok("tax", _formula(_show(a), f"+ {_show(b)}×", _show(p)), [a, b, p])
        # 3) 환율로 바꾼 금액(1,000만 원 ÷ 1,326원 = 7,540달러)
        if _mentions(fig, r"환율|환전|달러|원화|바꾸"):
            for av, a in vals:
                if a.family not in MONEY_FAMILIES or a.family == fig.family:
                    continue
                for bv, b in vals:
                    if b is a or b.family not in MONEY_FAMILIES or bv == 0:
                        continue
                    if hit(av / bv):
                        return ok("convert", _formula(_show(a), "÷", _show(b)), [a, b])
        # 4) 더하기와 빼기 — 마지막 수단이다(우연히 맞기 가장 쉽다).
        for av, a in below:
            for bv, b in below:
                if a is b:
                    continue
                if hit(av + bv):
                    return ok("sum", _formula(_show(a), "+", _show(b)), [a, b])
        for av, a in above:
            for bv, b in same_money:
                if a is b or av < bv:
                    continue
                if hit(av - bv):
                    return ok("diff", _formula(_show(a), "−", _show(b)), [a, b])

    if fig.family in ("pct", "none"):
        for mv, m in multiples:
            if hit((mv - 1) * 100):
                return ok("multiple", f"({_show(m)} − 1)×100", [m])
        for av, a in pcts:
            for bv, b in pcts:
                if a is b:
                    continue
                # 금리를 더하거나 빼는 계산은 같은 문장·이웃 줄에서만 뜻이 통한다
                # (표면금리+가산금리처럼). 떨어진 수치끼리의 우연한 차이는 근거가 아니다.
                if a.sentence != b.sentence and abs(a.line - b.line) > 1:
                    continue
                if a.sentence != b.sentence and not (keywords(a.sentence) & keywords(b.sentence)):
                    continue
                if hit(av + bv):
                    return ok("sum", _formula(_show(a), "+", _show(b)), [a, b])
                if hit(av - bv):
                    return ok("diff", _formula(_show(a), "−", _show(b)), [a, b])
        money_like = [(v, f) for v, f in vals if f.family in MONEY_FAMILIES]
        for av, a in money_like:
            if av == 0:
                continue
            for bv, b in money_like:
                if b is a or bv == 0 or a.family != b.family:
                    continue
                if hit(av / bv * 100):
                    return ok("ratio", f"{_show(a)} ÷ {_show(b)} × 100", [a, b])
                if hit((av - bv) / bv * 100):
                    return ok("change", f"({_show(a)} − {_show(b)}) ÷ {_show(b)} × 100", [a, b])
        for av, a in counts:
            if av == 0:
                continue
            for bv, b in counts:
                if b is a or bv == 0:
                    continue
                if hit(av / bv * 100):
                    return ok("ratio", f"{_show(a)} ÷ {_show(b)} × 100", [a, b])
                if hit((av - bv) / bv * 100):
                    return ok("change", f"({_show(a)} − {_show(b)}) ÷ {_show(b)} × 100", [a, b])
        # 지방소득세(소득세액의 10%)를 더한 세율 — 세금을 말하는 문장에서만
        if _mentions(fig, r"지방소득세|지방세|소득세액"):
            for av, a in pcts:
                if hit(av * 1.1):
                    return ok("local-tax", _formula(_show(a), "×1.1"), [a])
        # 세후 수익률 = 수익률×(1−세율) — 세금을 말하는 문장에서만
        if _mentions(fig, r"세후|세금|과세|원천징수|세율|떼"):
            for av, a in pcts:
                for pv, p in pcts:
                    if a is p:
                        continue
                    if hit(av * (1 - pv / 100)):
                        return ok("after-tax", _formula(_show(a), "×(1−", _show(p) + ")"), [a, p])

    if fig.family in ("pp", "bp"):
        for av, a in pcts:
            for bv, b in pcts:
                if a is b:
                    continue
                gap = abs(av - bv)
                if fig.family == "bp":
                    gap *= 100
                if hit(gap):
                    return ok("gap", f"{_show(a)} − {_show(b)}", [a, b])

    if fig.family == "multiple":
        for av, a in same_money:
            for bv, b in same_money:
                if a is b or bv == 0:
                    continue
                if hit(av / bv):
                    return ok("ratio", f"{_show(a)} ÷ {_show(b)}", [a, b])
        for av, a in counts:
            for bv, b in counts:
                if a is b or bv == 0:
                    continue
                if hit(av / bv):
                    return ok("ratio", f"{_show(a)} ÷ {_show(b)}", [a, b])
        for pv, p in pcts:
            if hit(1 + pv / 100):
                return ok("multiple", f"1 + {_show(p)}", [p])
            rate = pv / 100
            for yv, y in years:
                n = yv if y.unit == "년" else yv / 12
                if n <= 0 or n > 60 or n != int(n):
                    continue
                if hit((1 + rate) ** int(n)):
                    return ok("compound", f"(1+{_show(p)})^{int(n)}", [p, y])

    if fig.family == "count":
        for av, a in counts:
            for bv, b in counts:
                if a is b:
                    continue
                if hit(av + bv):
                    return ok("sum", _formula(_show(a), "+", _show(b)), [a, b])
                if av >= bv and hit(av - bv):
                    return ok("diff", _formula(_show(a), "−", _show(b)), [a, b])

    return None


# 계산을 말로 설명하는 표지. `입니다` 같은 서술어는 넣지 않는다 — 거의 모든 문장에 붙는다.
OPERATION_WORDS = (
    r"더한|더해|더하|합한|합계|뺀|빼|차이|떼|떼고|나눈|나누면|곱한|곱해|환산|상당|합산"
    r"|늘어|줄어|커지|작아|모자라|남는|남았|세후|세금|과세|원천징수"
)


def _blocks_of(all_figures: list[Figure]) -> dict[tuple[str, str], set[tuple[str, int]]]:
    """같은 값이 어느 자리(필드·문단)에 나오는지 — 피연산자가 다른 곳에 또 있어도 같은 문단으로 볼 수 있게."""
    index: dict[tuple[str, str], set[tuple[str, int]]] = {}
    for f in all_figures:
        index.setdefault((f.family, str(f.value)), set()).add((f.field, f.block))
    return index


def explained_calculation(fig: Figure, operands: list["Figure"], method: str = "",
                          index: dict | None = None) -> bool:
    """그 계산이 글로 설명된 자리인지 본다.

    계산 자체가 맞아도 엉뚱한 수치끼리 우연히 맞는 경우가 많다. 다음 둘 중 하나일 때만
    '계산 근거'로 인정한다.

      · 문장이 그 계산을 말로 설명한다(`더한`, `떼고`, `차이`, `나누면`, `환산` …)
      · 피연산자가 모두 같은 문단·같은 표 행에 있다(한 자리에서 같이 계산한 값)
    """
    if re.search(OPERATION_WORDS, fig.sentence or ""):
        return True
    here = (fig.field, fig.block)
    if all(
        (o.field, o.block) == here or (index and here in index.get((o.family, str(o.value)), set()))
        for o in operands
    ):
        return True
    # 표는 위 문단에서 놓은 전제(1억 원, 금리, 기간)로 계산한다 — 그 꼴의 계산만 받는다.
    if fig.field == "table" and method in ("rate", "simple", "compound", "monthly", "tax", "multiple"):
        if any(o.field != "table" for o in operands):
            return True
    return False


def is_round_assumption(fig: Figure) -> bool:
    """`1억 원`, `4%`처럼 한 자리 유효숫자의 딱 떨어지는 수는 글쓴이가 놓은 전제·예시다.

    출처에서 찾지 못했다고 해서 '근거 없는 주장'은 아니다 — 계산의 출발점으로 쓴 값이므로
    따로 표시하고 점수에서 빼지 않는다.
    """
    if fig.family not in MONEY_FAMILIES and fig.family not in ("pct", "pp", "bp", "count", "period", "time", "age"):
        return False
    value = fig.value
    if value <= 0:
        return False
    try:
        return len(value.normalize().as_tuple().digits) == 1
    except (InvalidOperation, AttributeError):
        return False


def load_known() -> list[dict]:
    """근거 기록 — 글별 예외(`number_checks_known.json`) + 법령·제도 상수(`number_checks_constants.json`)."""
    entries: list[dict] = []
    for path in (KNOWN_PATH, CONSTANTS_PATH):
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(data, dict):
            entries += [e for e in data.get("entries", []) if isinstance(e, dict)]
    return entries


def eval_formula(formula: str) -> Decimal | None:
    if not re.fullmatch(r"[0-9+\-*/()., ]+", formula or ""):
        return None
    try:
        return Decimal(str(eval(formula.replace(",", ""), {"__builtins__": {}}, {})))  # noqa: S307
    except Exception:  # noqa: BLE001
        return None


def apply_known(fig: Figure, document_id: str, known: list[dict]) -> bool:
    for entry in known:
        if entry.get("document") not in (document_id, "*"):
            continue
        if str(entry.get("text", "")).strip() != fig.raw:
            continue
        family = entry.get("family")
        if family and family != fig.family:
            continue
        value = eval_formula(str(entry.get("formula", "")))
        if value is None or quantize(value, fig.quantum) != fig.value:
            continue
        fig.status = "annotated"
        fig.evidence = {
            "kind": "annotated",
            "formula": entry.get("formula"),
            "basis": entry.get("basis", ""),
            "source": entry.get("source", "계산 근거 기록(scripts/number_checks_known.json)"),
        }
        return True
    return False


# ────────────────────────────── 내부 검사 ──────────────────────────────


PARTICLES = (
    "입니다", "이었습니다", "했습니다", "합니다", "됩니다", "있습니다", "없습니다",
    "이고", "이며", "이면", "에서", "에게", "으로", "까지", "부터", "보다", "처럼",
    "만큼", "라고", "라는", "이나", "이야", "이다", "이고", "은", "는", "이", "가",
    "을", "를", "의", "에", "로", "와", "과", "도", "만", "께", "서", "며", "고",
)
# 수치·단위를 가리키는 말은 '같은 항목'의 근거가 되지 못한다.
KW_BLOCK = {
    "원", "만", "억", "조", "퍼센트", "달러", "포인트", "년", "월", "일", "배",
    "명", "개", "건", "곳", "사람", "분", "번", "때", "수", "것", "경우", "정도",
    "두", "하", "되", "있", "없", "같", "위", "아래", "이상", "이하", "안", "밖",
}


def keyword_stem(token: str) -> str:
    for suffix in PARTICLES:
        if len(token) > len(suffix) + 1 and token.endswith(suffix):
            return token[: -len(suffix)]
    return token


def keywords(sentence: str) -> set[str]:
    tokens = re.findall(r"[가-힣]{2,}", sentence or "")
    stems = {keyword_stem(t) for t in tokens}
    return {t for t in stems if t not in STOPWORDS and t not in KW_BLOCK and len(t) >= 2}


def check_consistency(figures: list[Figure], doc_token_counts: dict[str, int]) -> list[Finding]:
    """같은 항목이 앞뒤 문장에서 다르게 적힌 경우.

    같은 계열 · 값 차이 2% 이내 · 서로 다른 문장 · 공통 키워드 — 네 조건을 모두 만족할 때만
    본다. 같은 문장 안의 목록(3년 3.693%·10년 3.860%)은 서로 다른 항목이므로 건드리지 않는다.
    """
    out: list[Finding] = []
    seen_pairs: set[tuple[str, str]] = set()
    by_family: dict[str, list[Figure]] = {}
    for f in figures:
        by_family.setdefault(f.family, []).append(f)

    for family, group in by_family.items():
        if family in ("period", "time", "age"):
            continue
        for i, a in enumerate(group):
            for b in group[i + 1 :]:
                if a.sentence == b.sentence:
                    continue
                if a.value == 0 or b.value == 0:
                    continue
                rel = abs(a.value - b.value) / max(a.value, b.value)
                # 같은 값을 조금 다르게 적은 경우만 본다(0.5% 안). 더 벌어지면 다른 수치다.
                if rel > Decimal("0.005"):
                    continue
                # 표 안의 이웃 줄은 시나리오를 나란히 놓은 자리다 — 서로 다른 값이 정상이다.
                if a.field == "table" and b.field == "table" and abs(a.line - b.line) <= 6:
                    continue
                ka = keywords(a.sentence) & keywords(b.sentence)
                distinctive = [k for k in ka if doc_token_counts.get(k, 99) <= 4]
                # 그 말이 두 수치 가까이에 있어야 '같은 항목'이다.
                near_a = keywords(a.before + " " + a.after)
                near_b = keywords(b.before + " " + b.after)
                distinctive = [k for k in distinctive if k in near_a and k in near_b]
                if not distinctive:
                    continue
                # 반올림으로 설명되는가? 두 수치 중 자릿수가 적은 쪽 기준으로 맞춰 본다.
                coarser, finer = (a, b) if a.quantum >= b.quantum else (b, a)
                if close(finer.value, coarser) or truncates_to(finer.value, coarser):
                    continue
                pair = tuple(sorted((a.raw.strip(), b.raw.strip())))
                if pair in seen_pairs:
                    continue
                seen_pairs.add(pair)
                out.append(
                    Finding(
                        "warn",
                        "figure-inconsistent",
                        f"같은 항목으로 보이는 수치가 다릅니다 — `{a.raw}` vs `{b.raw}` "
                        f"(공통 키워드: {', '.join(sorted(distinctive)[:3])}). 한쪽을 원문 기준으로 고치세요.",
                        where=f"L{a.line} / L{b.line}",
                    )
                )
    return out


KO_NUM_WORD = {
    "한": 1,
    "두": 2,
    "세": 3,
    "네": 4,
    "다섯": 5,
    "여섯": 6,
    "일곱": 7,
    "여덟": 8,
    "아홉": 9,
    "열": 10,
    "스무": 20,
    "스물": 20,
}
SUBJECT_WORDS = r"가구|집|명|사람|업체|은행|회사|가정|주택"
RATIO_LEAP_RE = re.compile(
    rf"(?P<big>\d{{1,3}}|[가-힣]{{1,2}})\s*(?P<bunit>{SUBJECT_WORDS})\s*(?:가운데|중|당)\s*"
    rf"(?P<small>\d{{1,3}}|[가-힣]{{1,2}})\s*(?P<sunit>{SUBJECT_WORDS})"
)
BASE_WORDS = ("잔액", "규모", "전체", "총액", "자산", "대출", "예금", "시가총액", "비중", "매출", "예산", "자본")


def _num_word(token: str) -> int | None:
    if token.isdigit():
        return int(token)
    return KO_NUM_WORD.get(token)


def check_ratio_claims(text: str, figures: list[Figure]) -> list[Finding]:
    """전체 규모의 비율을 가구·사람 수로 바꿔 단정하는 비약을 잡는다.

    예: 잔액의 10.43%를 "열 가구 중 한 가구"로 옮기는 서술. 비율 산수가 맞더라도 기준
    모집단이 다르므로 경고하고, 산수까지 어긋나면 그 사실을 함께 적는다.
    """
    out: list[Finding] = []
    if not RATIO_LEAP_RE.search(text):
        return out
    sent_spans = sentence_spans(text)
    for m in RATIO_LEAP_RE.finditer(text):
        big = _num_word(m.group("big"))
        small = _num_word(m.group("small"))
        if not big or not small or small > big:
            continue
        implied = small / big
        # 비율(1 미만)만 'N 중 M'으로 옮겨 적을 수 있다. `2.1명당 1명` 같은 배치 기준은 아니다.
        if implied >= 1:
            continue
        before_char = text[m.start() - 1] if m.start() > 0 else ""
        if before_char in "당0123456789.":
            continue
        sent = next((s for s0, s1, s in sent_spans if s0 <= m.start() <= s1), "")
        line = text.count("\n", 0, m.start()) + 1
        near = [f for f in figures if f.start <= m.start() <= f.end or f.sentence == sent]
        pct_near = [
            f for f in near
            if f.family == "pct" and f.value >= 1 and abs(f.start - m.start()) <= 40
        ]
        paragraph = text[max(0, m.start() - 160) : m.end() + 80]
        basis = [w for w in BASE_WORDS if w in paragraph]
        phrase = m.group(0)
        household = bool(re.search(r"가구|집|가정|주택", phrase))
        # 비율을 옮겨 적는 자리(가구·집 수, 또는 비율·비중을 말하는 문단)만 본다.
        # `금통위원 7명 가운데 5명` 같은 표결 수는 비율 환산이 아니다.
        if not (household or re.search(r"비율|비중|차지|몫", paragraph)):
            continue
        if pct_near:
            p = float(pct_near[0].value) / 100
            if abs(implied - p) / max(p, 1e-9) > 0.12:
                out.append(
                    Finding(
                        "warn",
                        "ratio-mismatch",
                        f"`{phrase}`로 바꾼 비율이 같은 문장의 {pct_near[0].raw}와 맞지 않습니다 "
                        f"(환산 {implied * 100:.1f}%). 숫자를 다시 계산하거나 표현을 빼세요.",
                        where=f"L{line}",
                    )
                )
                continue
        if basis and household:
            out.append(
                Finding(
                    "warn",
                    "ratio-leap",
                    f"`{phrase}` — {'·'.join(basis)}의 비율을 가구·사람 수로 바꿔 단정했습니다. "
                    "기준 모집단이 다르므로 비율로만 적는 편이 안전합니다.",
                    where=f"L{line}",
                )
            )
    return out


# ────────────────────────────── 점수 · 리포트 ──────────────────────────────


def score_report(figures: list[Figure], findings: list[Finding]) -> dict:
    material = [f for f in figures if f.weight >= 0.4]
    counts = {s: 0 for s in STATUS_ORDER}
    for f in material:
        counts[f.status] += 1
    total = max(1, len(material))

    internal = [f for f in material if f.status == "derived" and f.evidence.get("basis") == "internal"]
    total_weight = sum(Decimal(str(f.weight)) for f in material) or Decimal(1)
    unlinked_weight = sum(
        Decimal(str(f.weight)) for f in material
        if f.status == "unlinked"
    ) + sum(Decimal(str(f.weight)) * Decimal("0.25") for f in material if f.status == "computed")
    # 미확인 비율에 비례해 깎는다 — 큰 글이라고 불리하지 않고, 10%면 4.5점 수준.
    unlinked_penalty = min(Decimal(45) * unlinked_weight / total_weight, Decimal(45))

    critical = [f for f in material if f.status == "unlinked" and f.headline]
    inconsistent = [x for x in findings if x.code == "figure-inconsistent"]
    critical_penalty = min(Decimal(5 * len(critical) + 5 * len(inconsistent)), Decimal(20))

    score = Decimal(100) - unlinked_penalty - critical_penalty
    score = max(Decimal(0), score).quantize(Decimal(1), rounding=ROUND_HALF_UP)
    if score >= 90:
        grade, level = "통과", "ok"
    elif score >= 80:
        grade, level = "주의", "warn"
    else:
        grade, level = "원문 대조 필요", "error"
    covered = counts["matched"] + counts["rounded"] + counts["derived"] + counts["annotated"]
    scored = total - counts["assumption"] - counts["computed"]
    return {
        "score": int(score),
        "grade": grade,
        "level": level,
        "figures": len(figures),
        "material": total,
        "counts": counts,
        "coverage": round(covered / max(1, scored), 3),
        "unlinkedRatio": round(counts["unlinked"] / max(1, scored), 3),
        "penalty": {
            "unlinked": float(unlinked_penalty),
            "critical": float(critical_penalty),
            "headlineUnlinked": len(critical),
            "inconsistent": len(inconsistent),
            "internalOnly": len(internal),
        },
    }


def build_report(document: dict, figures: list[Figure], corpus: Corpus, findings: list[Finding]) -> dict:
    summary = score_report(figures, findings)
    return {
        "generatedAt": datetime.now(KST).isoformat(timespec="seconds"),
        "generator": "scripts/audit_number_checks.py",
        "document": document,
        "corpus": corpus.describe(),
        "summary": summary,
        "figures": [f.as_dict() for f in figures],
        "findings": [f.as_dict() for f in findings],
    }


def render_markdown(report: dict) -> str:
    doc = report["document"]
    s = report["summary"]
    figs = report["figures"]
    lines: list[str] = []
    lines.append(f"# 수치 검산 — {doc.get('title') or doc.get('id')}")
    lines.append("")
    lines.append(f"- 문서: `{doc.get('path')}` ({doc.get('kind')})")
    lines.append(f"- 생성: {report['generatedAt']}")
    sources = ", ".join(f"{c['source'].split(':')[-1]}({c['segments']})" for c in report["corpus"][:12])
    lines.append(f"- 대조 원문: 구간 {len(report['corpus'])}종 · {sources}")
    c = s["counts"]
    lines.append(
        f"- 수치 정합성 점수: **{s['score']}/100 ({s['grade']})** · 수치 {s['material']}개 중 "
        f"일치 {c['matched']} · 반올림 {c['rounded']} · 계산근거 {c['derived']} · 근거기록 {c['annotated']} · "
        f"문서 내 산수 {c['computed']} · 전제 {c['assumption']} · **미확인 {c['unlinked']}** ({s['unlinkedRatio'] * 100:.1f}%)"
    )
    failures = doc.get("fetchFailures") or []
    if failures:
        lines.append(f"- 받지 못한 출처 {len(failures)}곳: " + ", ".join(f["url"].split("/")[2] for f in failures))
    lines.append("")
    lines.append("일치 = 출처 원문에 그대로 · 반올림 = 자릿수·단위만 다름 · 계산근거 = 글 안 계산 · "
                 "문서 내 산수 = 우연히 맞는 단순 계산(참고) · 전제 = 가정값 · 미확인 = 어디에도 근거 없음")
    lines.append("")

    unlinked = [f for f in figs if f["status"] == "unlinked" and f["weight"] >= 0.4]
    if unlinked:
        lines.append("## 미확인 수치 (출처 원문·계산 근거 없음)")
        lines.append("")
        lines.append("| # | 수치 | 위치 | 문맥 | 비고 |")
        lines.append("| --- | --- | --- | --- | --- |")
        for i, f in enumerate(sorted(unlinked, key=lambda x: (-x["weight"], x["line"])), 1):
            note = "제목·요약 수치" if f["headline"] else ""
            context = f["sentence"].replace("|", "\\|")[:90]
            lines.append(f"| {i} | `{f['raw']}` | {f['field']} L{f['line']} | {context} | {note} |")
        lines.append("")

    derived = [f for f in figs if f["status"] == "derived"]
    if derived:
        lines.append("## 계산 근거 수치")
        lines.append("")
        lines.append("| # | 수치 | 계산 | 위치 |")
        lines.append("| --- | --- | --- | --- |")
        seen = set()
        n = 0
        for f in derived:
            formula = f["evidence"].get("formula", "")
            if (f["raw"], formula) in seen:
                continue
            seen.add((f["raw"], formula))
            n += 1
            lines.append(f"| {n} | `{f['raw']}` | {formula} | {f['field']} L{f['line']} |")
        lines.append("")

    computed = [f for f in figs if f["status"] == "computed"]
    if computed:
        lines.append("## 문서 내 산수로도 맞는 수치 (참고 — 원문 대조 아님)")
        lines.append("")
        n = 0
        seen_c = set()
        for f in computed:
            formula = f["evidence"].get("formula", "")
            if (f["raw"], formula) in seen_c:
                continue
            seen_c.add((f["raw"], formula))
            n += 1
            lines.append(f"- `{f['raw']}` ≈ {formula} ({f['field']} L{f['line']})")
        lines.append("")

    annotated = [f for f in figs if f["status"] == "annotated"]
    if annotated:
        lines.append("## 근거 기록 수치 (`scripts/number_checks_known.json`)")
        lines.append("")
        for f in annotated:
            lines.append(f"- `{f['raw']}` — {f['evidence'].get('formula')} : {f['evidence'].get('basis')}")
        lines.append("")

    if report["findings"]:
        lines.append("## 내부 검증 경고")
        lines.append("")
        for f in report["findings"]:
            mark = "경고" if f["level"] == "warn" else "정보"
            lines.append(f"- [{mark}] {f['message']} ({f['where']})")
        lines.append("")

    if unlinked:
        lines.append("## 다음에 할 일")
        lines.append("")
        lines.append("- `sources` 라벨에 그 수치를 함께 적으면 다음 검산부터 '일치'로 바뀝니다.")
        lines.append(f"- 출처 원문을 직접 받아 대조하려면: `python3 scripts/audit_number_checks.py --slug {doc.get('id')} --fetch-sources`")
        lines.append("- 계산으로 나온 값이면 위 '계산 근거'처럼 공식을 남기고, 법령 상수는 "
                     "`scripts/number_checks_constants.json`에 한 번 적습니다.")
        lines.append("")

    lines.append("## 전체 수치 목록")
    lines.append("")
    lines.append("| # | 수치 | 계열 | 상태 | 근거 | 위치 |")
    lines.append("| --- | --- | --- | --- | --- | --- |")
    for i, f in enumerate(figs, 1):
        ev = f["evidence"]
        basis = ev.get("source") or ev.get("formula") or ""
        if ev.get("kind") == "passage":
            basis = f"{ev.get('source', '')} · {ev.get('sourceValue', '')}"
        lines.append(f"| {i} | `{f['raw']}` | {f['family']} | {f['statusLabel']} | {str(basis)[:60]} | {f['field']} L{f['line']} |")
    lines.append("")
    return "\n".join(lines)


# ────────────────────────────── 문서 읽기 ──────────────────────────────


def fields_of_post(post: pipe.Post) -> list[tuple[str, str]]:
    fm = post.fm
    out: list[tuple[str, str]] = []

    seen: set[str] = set()

    def add(name: str, value) -> None:
        items = [value] if isinstance(value, str) else (value if isinstance(value, list) else [])
        for item in items:
            if not isinstance(item, str) or not item.strip():
                continue
            key = item.strip()
            if key in seen:
                continue
            seen.add(key)
            out.append((name, item))

    for name in ("title", "description", "summary", "hook", "gain"):
        add(name, fm.get(name))
    compare = fm.get("compare") or {}
    if isinstance(compare, dict):
        add("compare", compare.get("asOfLabel"))
        add("compare", compare.get("note"))
        for side in ("a", "b"):
            block = compare.get(side) or {}
            if isinstance(block, dict):
                add("compare", block.get("label"))
                for point in block.get("points") or []:
                    add("compare", point)
    return out


def collect_post_figures(post: pipe.Post) -> tuple[list[Figure], str]:
    figures: list[Figure] = []
    for name, value in fields_of_post(post):
        figures += extract_figures(value, name)
    body = post.body
    # 본문 위치는 파일 기준 줄 번호로 돌린다(앞부분 frontmatter 줄 수를 더한다).
    raw_text = post.path.read_text(encoding="utf-8") if post.path and post.path.exists() else ""
    head_lines = raw_text[: len(raw_text) - len(body)].count("\n") if body and body in raw_text else 0
    lines = body.split("\n")
    for f in extract_figures(body, "body"):
        line_text = lines[f.line - 1] if 0 <= f.line - 1 < len(lines) else ""
        f.field = "table" if line_text.strip().startswith("|") else "body"
        f.line += head_lines
        figures.append(f)
    return figures, body


def fetch_post_sources(post: pipe.Post, limit: int) -> tuple[list[Segment], list[dict]]:
    segs: list[Segment] = []
    failures: list[dict] = []
    for i, src in enumerate(post.sources[:limit]):
        url = str(src.get("url") or "").strip()
        if not url.startswith("http"):
            continue
        text, error = fetch_source_text(url)
        if error or not text.strip():
            failures.append({"url": url, "error": error or "본문 없음"})
            continue
        segs.append(Segment(f"fetched:{url.split('/')[2] if '//' in url else url}", text))
    return segs, failures


def post_corpus(post: pipe.Post, extra: list[Segment], collected: bool, factcheck: bool,
                fetch: bool = False, fetch_limit: int = 12) -> tuple[Corpus, list[dict]]:
    corpus = Corpus()
    segs = [Segment(f"sources:{s.get('label', '')[:40]}", str(s.get("label", ""))) for s in post.sources]
    corpus.add(segs)
    failures: list[dict] = []
    if fetch:
        fetched, failures = fetch_post_sources(post, fetch_limit)
        corpus.add(fetched)
    corpus.add(extra)
    if factcheck:
        corpus.add(load_factcheck_reports())
    if collected:
        corpus.add(load_collected())
    return corpus, failures


def run_post_object(post: pipe.Post, args, extra: list[Segment], kind: str = "post") -> dict:
    """이미 읽어 둔 글(발행된 글·적재 전 초안)을 같은 규칙으로 검산한다.

    발행 파이프라인의 필수 게이트(`publish_pipeline.check_number_checks`)가 이 함수를 부른다 —
    초안은 아직 `src/content/posts/`에 없으므로 슬러그로 다시 찾지 않고 넘겨받은 객체를 쓴다.
    """
    figures, body_text = collect_post_figures(post)
    corpus, failures = post_corpus(
        post, extra, not args.no_collected, not args.no_factcheck,
        fetch=getattr(args, "fetch_sources", False), fetch_limit=getattr(args, "fetch_limit", 12),
    )
    path = post.path
    resolved = path.resolve() if path else None
    shown = str(resolved.relative_to(WORKSPACE)) if resolved and WORKSPACE in resolved.parents else str(path)
    report = run_document(
        document={
            "id": post.slug,
            "kind": kind,
            "path": shown,
            "title": post.title,
        },
        figures=figures,
        text=body_text,
        corpus=corpus,
        known=load_known(),
    )
    report["document"]["fetchFailures"] = failures
    return report


def run_post(slug: str, args, extra: list[Segment]) -> dict | None:
    path = POSTS_DIR / f"{slug}.md"
    if not path.exists():
        return None
    fm, body = pipe.parse_markdown(path.read_text(encoding="utf-8"))
    if fm is None:
        return None
    post = pipe.Post(slug=slug, path=path, fm=fm, body=pipe.norm(body))
    return run_post_object(post, args, extra)


def run_file(path: Path, args, extra: list[Segment]) -> dict | None:
    """초안 마크다운 파일을 같은 규칙으로 검산한다(발행 전 검사)."""
    if not path.exists():
        print(f"초안 파일을 찾지 못했습니다: {path}", file=sys.stderr)
        return None
    fm, body = pipe.parse_markdown(path.read_text(encoding="utf-8"))
    if fm is None:
        print(f"frontmatter를 읽지 못했습니다: {path}", file=sys.stderr)
        return None
    post = pipe.Post(slug=path.stem, path=path, fm=fm, body=pipe.norm(body))
    return run_post_object(post, args, extra, kind="draft")


def run_threads(path: Path, args, extra: list[Segment]) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    figures: list[Figure] = []
    corpus = Corpus()
    texts: list[str] = []
    for thread in data.get("threads", []) or []:
        slot = thread.get("slot")
        brand = thread.get("brand", "")
        main = thread.get("main", "") or ""
        comments = thread.get("comments") or []
        if isinstance(comments, str):
            comments = [comments]
        body = "\n\n".join([main] + [c for c in comments if isinstance(c, str)])
        texts.append(body)
        for f in extract_figures(body, f"{brand}#{slot}"):
            figures.append(f)
        # 대조 원문은 같은 파일의 source_evidence·topic 이다(본문 칸은 검사 대상).
        for key in ("source_evidence", "topic"):
            value = thread.get(key)
            if isinstance(value, str) and value.strip():
                corpus.add([Segment(f"threads:{brand}#{slot}:{key}", value)])
    corpus.add(extra)
    if not args.no_factcheck:
        corpus.add(load_factcheck_reports())
    if not args.no_collected:
        corpus.add(load_collected())
    return run_document(
        document={
            "id": path.stem,
            "kind": "threads",
            "path": str(path if path.is_absolute() else path),
            "title": f"아침 스레드 원고 {data.get('date', '')}",
        },
        figures=figures,
        text="\n\n".join(texts),
        corpus=corpus,
        known=load_known(),
    )


def run_document(*, document: dict, figures: list[Figure], text: str, corpus: Corpus, known: list[dict]) -> dict:
    if not corpus.segments:
        # 대조할 원문이 없으면 모두 '근거 없음'이 되어 점수가 무의미해진다 — 명시한다.
        document = dict(document, corpusMissing=True)

    doc_token_counts: dict[str, int] = {}
    for _s0, _s1, sent in sentence_spans(text):
        for token in keywords(sent):
            doc_token_counts[token] = doc_token_counts.get(token, 0) + 1

    # 1단계: 원문 대조
    for fig in figures:
        hit = match_corpus(fig, corpus)
        if hit:
            fig.status, fig.evidence = hit
        elif apply_known(fig, document["id"], known):
            pass
        else:
            fig.status = "unlinked"

    # 2단계: `1억 원`, `4%`처럼 한 자리 유효숫자의 딱 떨어지는 수는 글쓴이가 놓은
    # 전제·예시다 — 출처에서 못 찾았다고 '근거 없는 주장'은 아니므로 먼저 표시한다.
    for fig in figures:
        if fig.status == "unlinked" and is_round_assumption(fig):
            fig.status = "assumption"
            fig.evidence = {
                "kind": "assumption",
                "note": "가정·예시로 놓은 값(계산의 출발점) — 출처 대조 대상이 아닙니다.",
            }

    # 3단계: 남은 수치를 문서 안 계산으로 설명한다.
    #   · 먼저 출처·전제가 닿은 수치만으로 계산한다(basis=grounded).
    #   · 그래도 남으면 글 안 수치를 모두 피연산자로 넣어 다시 본다(basis=internal).
    #     이 경우 '산수는 맞지만 재료가 확인되지 않은' 값이므로 절반 무게로만 깎는다.
    known_ok = {"matched", "rounded", "annotated", "assumption"}
    block_index = _blocks_of(figures)
    resolved = {id(f) for f in figures if f.status in known_ok}
    stages = (("grounded", False), ("internal", True), ("coincidental", True))
    for basis, allow_unlinked in stages:
        progress = True
        while progress:
            progress = False
            pool = [f for f in figures if id(f) in resolved]
            if allow_unlinked:
                # 재료가 아직 확인되지 않은 수치도 피연산자로 넣어 본다(basis=internal).
                pool += [f for f in figures if id(f) not in resolved]
            for fig in figures:
                if fig.status != "unlinked" or fig.family not in DERIVABLE:
                    continue
                got = derive(fig, pool, basis=basis)
                if not got:
                    continue
                status, evidence = got
                refs = evidence.pop("_refs", [])
                method = evidence.get("method", "")
                if basis != "coincidental":
                    if not explained_calculation(fig, refs, method, block_index):
                        continue
                elif method not in ("sum", "diff", "tax", "rate"):
                    # 우연히 맞는 값까지 받아 주면 검산이 무의미해진다 — 단순 산수만 '참고'로 남긴다.
                    continue
                else:
                    status = "computed"
                if basis == "coincidental":
                    evidence["note"] = "문서 안 수치의 단순 산수로도 같은 값이 나옵니다(원문 대조는 안 됨)."
                fig.status, fig.evidence = status, evidence
                resolved.add(id(fig))
                progress = True

    # 3.5단계: 같은 글의 더 정밀한 수치를 반올림한 것(제목 10.4% ← 본문 10.43%)도 근거가 된다.
    for fig in figures:
        if fig.status != "unlinked":
            continue
        for other in figures:
            if other is fig or id(other) not in resolved or other.family != fig.family:
                continue
            if other.value == fig.value or other.value <= 0:
                continue
            if close(other.value, fig):
                fig.status = "rounded"
                fig.evidence = {
                    "kind": "document",
                    "source": f"같은 글의 {other.raw} 반올림",
                    "sourceValue": other.raw.strip(),
                    "matchType": "rounding",
                    "where": f"L{other.line}",
                }
                break

    findings = check_consistency(figures, doc_token_counts) + check_ratio_claims(text, figures)
    return build_report(document, figures, corpus, findings)


# ────────────────────────────── CLI ──────────────────────────────



def print_summary(report: dict, out=sys.stdout) -> None:
    s = report["summary"]
    doc = report["document"]
    print(f"\n■ 수치 검산 — {doc.get('title') or doc.get('id')}", file=out)
    print("─" * 62, file=out)
    print(
        f"  수치 {s['material']}개 · 일치 {s['counts']['matched']} · 반올림 {s['counts']['rounded']} · "
        f"계산근거 {s['counts']['derived']} · 근거기록 {s['counts']['annotated']} · 미확인 {s['counts']['unlinked']}",
        file=out,
    )
    print(f"  정합성 점수 {s['score']}/100 ({s['grade']}) · 커버리지 {s['coverage'] * 100:.0f}%", file=out)
    unlinked = [f for f in report["figures"] if f["status"] == "unlinked" and f["weight"] >= 0.4]
    if unlinked:
        print("  미확인:", file=out)
        for f in sorted(unlinked, key=lambda x: -x["weight"])[:12]:
            flag = " [제목·요약]" if f["headline"] else ""
            print(f"   · {f['raw']}{flag} — {f['sentence'][:60]}", file=out)
    if report["findings"]:
        print("  내부 검증:", file=out)
        for f in report["findings"]:
            print(f"   · [{f['level']}] {f['message'][:110]}", file=out)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="수치-출처 자동 대조 검산기")
    src = ap.add_mutually_exclusive_group()
    src.add_argument("--slug", action="append", help="글 슬러그(여러 번 지정 가능)")
    src.add_argument("--file", action="append", help="마크다운 초안 경로")
    src.add_argument("--threads", help="아침 스레드 원고 JSON 경로")
    ap.add_argument("--all-numeric", action="store_true", help="수치 20개 이상인 글 전부")
    ap.add_argument("--source-text", action="append", default=[], help="1차 원문 텍스트(.txt/.md)")
    ap.add_argument("--source-json", action="append", default=[], help="구조화 원문 JSON")
    ap.add_argument("--source-cache", action="append", default=[], help="원문 스냅샷 폴더")
    ap.add_argument("--fetch-sources", action="store_true", help="sources URL 본문을 받아 대조(캐시 7일)")
    ap.add_argument("--fetch-limit", type=int, default=12, help="받을 출처 수 상한(기본 12)")
    ap.add_argument("--no-collected", action="store_true", help="자동 수집 JSON을 대조에서 뺀다")
    ap.add_argument("--no-factcheck", action="store_true", help="팩트체크 기록을 대조에서 뺀다")
    ap.add_argument("--json", action="store_true", help="JSON만 출력")
    ap.add_argument("--quiet", action="store_true", help="요약만 출력")
    ap.add_argument("--out", help="출력 폴더(기본 reports/buffetkimz-web/number-checks)")
    ap.add_argument("--min-score", type=int, default=90, help="통과 기준 점수(기본 90)")
    args = ap.parse_args(argv)

    extra: list[Segment] = []
    for raw in args.source_text:
        extra += load_text_file(Path(raw).expanduser())
    for raw in args.source_json:
        path = Path(raw).expanduser()
        try:
            extra += json_segments(json.loads(path.read_text(encoding="utf-8")), path.stem)
        except (OSError, json.JSONDecodeError) as exc:
            print(f"원문 JSON을 읽지 못했습니다: {path} ({exc})", file=sys.stderr)
            return 2
    for raw in args.source_cache:
        extra += load_source_cache(Path(raw).expanduser())

    reports: list[dict] = []
    if args.threads:
        path = Path(args.threads).expanduser()
        if not path.is_absolute():
            path = WORKSPACE / path
        if not path.exists():
            print(f"스레드 원고를 찾지 못했습니다: {path}", file=sys.stderr)
            return 2
        reports.append(run_threads(path, args, extra))
    elif args.file:
        for raw in args.file:
            path = Path(raw).expanduser()
            if not path.is_absolute():
                # 지금 있는 폴더 기준으로 먼저 찾고, 없으면 작업공간 기준으로 본다.
                path = Path.cwd() / path if (Path.cwd() / path).exists() else WORKSPACE / path
            report = run_file(path, args, extra)
            if report is None:
                return 2
            reports.append(report)
    else:
        slugs: list[str] = []
        if args.slug:
            slugs = args.slug
        elif args.all_numeric:
            for post in pipe.load_posts():
                if len(re.findall(r"\d", post.body)) >= 20:
                    slugs.append(post.slug)
        if not slugs:
            print("--slug · --file · --threads · --all-numeric 중 하나가 필요합니다.", file=sys.stderr)
            return 2
        for slug in slugs:
            report = run_post(slug, args, extra)
            if report is None:
                print(f"글을 찾지 못했습니다: {slug}", file=sys.stderr)
                return 2
            reports.append(report)

    out_dir = Path(args.out).expanduser() if args.out else REPORT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    worst = 100
    for report in reports:
        doc_id = re.sub(r"[^\w가-힣.-]+", "-", report["document"]["id"])
        json_path = out_dir / f"{doc_id}.json"
        md_path = out_dir / f"{doc_id}.md"
        json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        md_path.write_text(render_markdown(report), encoding="utf-8")
        report["_paths"] = {"json": str(json_path), "md": str(md_path)}
        worst = min(worst, report["summary"]["score"])
        if args.json:
            print(json.dumps(report, ensure_ascii=False, indent=2))
        elif not args.quiet:
            print_summary(report)
            print(f"  저장: {json_path.relative_to(WORKSPACE)} · {md_path.relative_to(WORKSPACE)}")
        else:
            s = report["summary"]
            print(f"{report['document']['id']}: {s['score']}/100 ({s['grade']}) 미확인 {s['counts']['unlinked']}/{s['material']}")
    return 0 if worst >= args.min_score else 1


if __name__ == "__main__":
    sys.exit(main())
