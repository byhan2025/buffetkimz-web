#!/usr/bin/env python3
"""수치 검산기 단위 테스트 — 읽기·대조·계산·내부 검사·점수.

실행: python3 scripts/test_number_checks.py     (종료 코드 0 = 전부 통과)

여기서 잠그는 것
  · 숫자 읽기: `2억 6,256만 원`(합성 척도), `14만 3,441명`, `4.945%`, `0.05·0.1·0.25%포인트`,
    `22만 5천 원`, `52만 가구`, `85℃`
  · 숫자가 아닌 것: `2026년`, `제91조의23`, `[별표15]`, `G20`, `V124`, `D60.9`, `2026. 12. 1.`,
    `3.` 목록 번호, `10분위`, `1차`, `650조 2항`
  · 대조: 같은 값 일치, 표시 자릿수 반올림(4.945→4.95), 단위 환산, 반 단위 허용 폭,
    단위가 다르면 불일치(6개월 ≠ 6년)
  · 계산: 가산금리 합, 복리, 세금, 증감률, 월 이자
  · 내부 검사: 3.860% vs 3.85% 경고, 10.4% vs 10.43% 무경고, `열 가구 중 한 가구` 경고
  · 점수: 미확인 비율에 비례, 전제 수치는 감점 없음
"""

from __future__ import annotations

import pathlib
import sys
import unittest
from decimal import Decimal

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import audit_number_checks as nc  # noqa: E402


def figs(text: str):
    return nc.extract_figures(text)


def raws(text: str):
    return [f.raw for f in figs(text)]


def one(text: str):
    got = figs(text)
    assert len(got) == 1, f"수치 1개를 기대했는데 {[(f.raw, f.family) for f in got]}"
    return got[0]


class ReadTest(unittest.TestCase):
    def test_compound_korean_amount(self):
        f = one("2억 6,256만 원이 됩니다.")
        self.assertEqual(f.value, Decimal(262_560_000))
        self.assertEqual(f.family, "krw")
        self.assertEqual(f.quantum, Decimal(10_000))

    def test_compound_jo_eok(self):
        f = one("잔액은 958조 7,000억 원입니다.")
        self.assertEqual(f.value, Decimal(958_700_000_000_000))
        self.assertEqual(f.quantum, Decimal(100_000_000))

    def test_count_with_man(self):
        f = one("환자는 14만 3,441명입니다.")
        self.assertEqual(f.value, Decimal(143_441))
        self.assertEqual(f.family, "count")
        self.assertEqual(f.quantum, Decimal(1))

    def test_percent_decimals(self):
        f = one("적용금리는 연 4.945%입니다.")
        self.assertEqual(f.family, "pct")
        self.assertEqual(f.value, Decimal("4.945"))
        self.assertEqual(f.quantum, Decimal("0.001"))

    def test_percent_point_unit(self):
        f = one("금리 0.25%포인트가 붙으면")
        self.assertEqual(f.family, "pp")
        self.assertEqual(f.value, Decimal("0.25"))

    def test_enumeration_inherits_unit(self):
        got = raws("금리 0.05·0.1·0.25%포인트가 1억·3억·5억 원 대출에")
        self.assertEqual(got, ["0.05", "0.1", "0.25%포인트", "1억", "3억", "5억 원"])

    def test_range_inherits_unit(self):
        got = figs("도파민 신경세포가 50~70% 소실되며")
        self.assertEqual([f.family for f in got], ["pct", "pct"])
        self.assertEqual([f.value for f in got], [Decimal(50), Decimal(70)])

    def test_man_cheon_won(self):
        f = one("22만 5천 원을 놓친 거야.")
        self.assertEqual(f.value, Decimal(225_000))

    def test_man_gagu_quantum(self):
        f = one("서울 정비사업 52만 가구가")
        self.assertEqual(f.value, Decimal(520_000))
        self.assertEqual(f.quantum, Decimal(10_000))

    def test_celsius_and_percent_after_latin_word(self):
        got = figs("굴은 85℃에서 1분, ETF 15.4%는")
        self.assertIn("85℃", [f.raw for f in got])
        self.assertIn("15.4%", [f.raw for f in got])

    def test_negative_signs(self):
        self.assertTrue(one("환전 왕복 -1.9%가 빠져.").negative)
        self.assertTrue(one("전일 대비 △510,803원").negative)

    def test_skips_years_dates_codes_articles(self):
        text = (
            "2024년 국내 환자는 14만 명. 2026. 12. 1. 시행. 제91조의23과 [별표15], "
            "G20·V124·D60.9 코드, 상법 650조 2항, 10분위, 1차 출처, 4세대."
        )
        self.assertEqual(raws(text), ["14만 명"])

    def test_skips_list_numbering(self):
        self.assertEqual(raws("1. 첫째 항목\n2. 둘째 항목\n3. 셋째"), [])

    def test_fraction_words_are_not_minutes(self):
        self.assertEqual(raws("전체 환자의 3분의 1 이상에서"), [])

    def test_zero_won(self):
        self.assertEqual(one("의료비 세액공제가 0원이야.").value, Decimal(0))


class MatchTest(unittest.TestCase):
    def corpus(self, text: str) -> nc.Corpus:
        c = nc.Corpus()
        c.add([nc.Segment("test", text)])
        return c

    def test_exact_match(self):
        f = one("적용금리는 4.155%입니다.")
        status, ev = nc.match_corpus(f, self.corpus("표면금리 4.155% 적용"))
        self.assertEqual(status, "matched")
        self.assertIn("4.155%", ev["sourceValue"])

    def test_rounding_match(self):
        f = one("적용금리는 4.95%입니다.")
        status, _ = nc.match_corpus(f, self.corpus("표면금리 4.945% 적용"))
        self.assertEqual(status, "rounded")

    def test_half_unit_boundary(self):
        # 1억 2,077만 원은 120,775,000의 잘림 — 반 단위(5,000원) 안이라 일치로 본다.
        f = one("원리금은 1억 2,077만 원입니다.")
        status, _ = nc.match_corpus(f, self.corpus("원리금 120,775,000원"))
        self.assertEqual(status, "rounded")

    def test_scale_conversion(self):
        f = one("잔액은 958조 7,000억 원입니다.")
        status, _ = nc.match_corpus(f, self.corpus("주택담보대출 잔액 958.7조 원"))
        self.assertEqual(status, "matched")

    def test_unit_mismatch_is_not_a_match(self):
        f = one("치료는 6개월 이상입니다.")
        self.assertIsNone(nc.match_corpus(f, self.corpus("치료 기간은 6년")))
        f2 = one("항목은 3개입니다.")
        self.assertIsNone(nc.match_corpus(f2, self.corpus("3회 실시")))

    def test_unit_missing_on_source_does_not_support_a_rate(self):
        f = one("금리는 3.5%입니다.")
        self.assertIsNone(nc.match_corpus(f, self.corpus("3.5 라는 수치")))

    def test_bp_to_pp(self):
        # 100bp = 1%포인트 — 같은 양을 단위만 바꿔 적은 경우만 맞는다.
        self.assertIsNotNone(nc.match_corpus(one("금리는 2.7%포인트 올랐습니다."), self.corpus("금리 270bp 상승")))
        self.assertIsNone(nc.match_corpus(one("금리는 2.75%포인트 올랐습니다."), self.corpus("금리 270bp 상승")))


class DeriveTest(unittest.TestCase):
    def run_doc(self, text: str, corpus_text: str = "") -> list[nc.Figure]:
        corpus = nc.Corpus()
        if corpus_text:
            corpus.add([nc.Segment("test", corpus_text)])
        report = nc.run_document(
            document={"id": "test", "kind": "post", "path": "test.md", "title": "t"},
            figures=figs(text),
            text=text,
            corpus=corpus,
            known=[],
        )
        return report

    def test_added_rates(self):
        anchor = "표면금리 4.155%, 가산금리 0.79%"  # 계산의 재료는 출처에서 확인돼 있어야 한다
        report = self.run_doc("표면금리 4.155%에 가산금리 0.79%를 더한 4.945%입니다.", anchor)
        statuses = [f["status"] for f in report["figures"]]
        self.assertEqual(statuses[-1], "derived")
        self.assertIn("4.155%", report["figures"][-1]["evidence"]["formula"])

    def test_compound_growth(self):
        report = self.run_doc(
            "연 5%로 20년 두면 1억 원이 2억 6,533만 원이 됩니다.",
            "채권 금리 연 5%",
        )
        by_raw = {f["raw"]: f for f in report["figures"]}
        self.assertEqual(by_raw["2억 6,533만 원"]["status"], "derived")
        self.assertIn("^20", by_raw["2억 6,533만 원"]["evidence"]["formula"])

    def test_tax_on_amount(self):
        report = self.run_doc(
            "만기 2억 6,256만 원에서 15.4%를 떼면 2억 2,213만 원입니다.",
            "만기 2억 6,256만 원, 세율 15.4%",
        )
        by_raw = {f["raw"]: f for f in report["figures"]}
        self.assertEqual(by_raw["2억 2,213만 원"]["status"], "derived")

    def test_percent_change(self):
        report = self.run_doc(
            "환자는 14만 3,441명으로 12만 5,927명에서 13.9% 늘었습니다.",
            "2024년 14만 3,441명, 2020년 12만 5,927명",
        )
        by_raw = {f["raw"]: f for f in report["figures"]}
        self.assertEqual(by_raw["13.9%"]["status"], "derived")
        self.assertEqual(by_raw["13.9%"]["evidence"]["method"], "change")

    def test_monthly_interest(self):
        report = self.run_doc(
            "3억 원 대출에서 0.1%포인트는 한 달 2만 5,000원입니다.",
            "금리 0.1%포인트",
        )
        by_raw = {f["raw"]: f for f in report["figures"]}
        self.assertEqual(by_raw["2만 5,000원"]["status"], "derived")

    def test_round_premise_is_assumption_not_unlinked(self):
        report = self.run_doc("1억 원을 넣으면 만기가 됩니다.")
        by_raw = {f["raw"]: f for f in report["figures"]}
        self.assertEqual(by_raw["1억 원"]["status"], "assumption")
        self.assertEqual(report["summary"]["counts"]["unlinked"], 0)


class InternalCheckTest(unittest.TestCase):
    def run_doc(self, text: str) -> dict:
        return nc.run_document(
            document={"id": "test", "kind": "post", "path": "test.md", "title": "t"},
            figures=figs(text),
            text=text,
            corpus=nc.Corpus(),
            known=[],
        )

    def test_same_item_different_value_is_flagged(self):
        text = (
            "국고채 10년 금리는 3.860%입니다.\n\n"
            "이 국고채 10년 물을 보면 3.85%로 잡히기도 합니다."
        )
        codes = [f["code"] for f in self.run_doc(text)["findings"]]
        self.assertIn("figure-inconsistent", codes)

    def test_rounding_is_not_flagged(self):
        text = (
            "주담대 여력은 100조 원으로 잔액의 10.43%입니다.\n\n"
            "## 100조 원은 주담대 잔액의 10.4%\n"
        )
        codes = [f["code"] for f in self.run_doc(text)["findings"]]
        self.assertNotIn("figure-inconsistent", codes)

    def test_household_leap_is_flagged(self):
        text = "주담대 여력 100조 원은 잔액 958조 원의 10.43%다. 서민 열 가구 중 한 가구꼴이다."
        findings = self.run_doc(text)["findings"]
        self.assertTrue(any(f["code"] in ("ratio-leap", "ratio-mismatch") for f in findings))

    def test_vote_count_is_not_a_leap(self):
        text = "금통위원 7명 가운데 5명이 찬성했습니다."
        codes = [f["code"] for f in self.run_doc(text)["findings"]]
        self.assertEqual(codes, [])


class ScoreTest(unittest.TestCase):
    def test_unlinked_ratio_drives_score(self):
        clean = nc.run_document(
            document={"id": "t", "kind": "post", "path": "t.md", "title": "t"},
            figures=figs("금리는 3.5%입니다."),
            text="금리는 3.5%입니다.",
            corpus=nc.Corpus(),
            known=[],
        )
        good = nc.run_document(
            document={"id": "t", "kind": "post", "path": "t.md", "title": "t"},
            figures=figs("금리는 3.5%입니다."),
            text="금리는 3.5%입니다.",
            corpus=self._corpus("금리 3.5%"),
            known=[],
        )
        self.assertGreater(good["summary"]["score"], clean["summary"]["score"])
        self.assertEqual(good["summary"]["grade"], "통과")

    @staticmethod
    def _corpus(text: str) -> nc.Corpus:
        c = nc.Corpus()
        c.add([nc.Segment("test", text)])
        return c


class RealCorpusTest(unittest.TestCase):
    """최근 글 3편이 실제로 돌아가는지(추출 0이 아니고, 점수가 계산되는지) 확인한다."""

    SLUGS = (
        "insurance-parkinson-dopamine-g20",
        "pension-account-government-bond-20y-compound",
        "economy-stabilization-fund-mortgage-capacity",
    )

    def test_recent_posts_run(self):
        import argparse

        args = argparse.Namespace(no_collected=False, no_factcheck=False, fetch_sources=False, fetch_limit=0)
        for slug in self.SLUGS:
            report = nc.run_post(slug, args, [])
            self.assertIsNotNone(report, slug)
            s = report["summary"]
            self.assertGreaterEqual(s["material"], 10, slug)
            self.assertGreaterEqual(s["score"], 60, slug)
            self.assertLessEqual(s["score"], 100, slug)


class PostObjectTest(unittest.TestCase):
    """글 객체를 그대로 넘겨 검산한다 — 발행 파이프라인 필수 게이트가 쓰는 경로(초안 포함)."""

    def _args(self):
        import argparse

        return argparse.Namespace(
            no_collected=True, no_factcheck=True, fetch_sources=False, fetch_limit=0
        )

    def test_초안_파일도_검산한다(self):
        import pathlib
        import tempfile

        import publish_pipeline as pipe

        tmp = pathlib.Path(tempfile.mkdtemp(prefix="nc-draft-"))
        path = tmp / "게이트-초안.md"
        path.write_text(
            "---\n"
            'title: "게이트 초안 검산"\n'
            "category: pension\n"
            "publishedAt: 2026-12-02\n"
            "---\n\n"
            "연금저축 한도는 합산 900만원입니다.\n",
            encoding="utf-8",
        )
        fm, body = pipe.parse_markdown(path.read_text(encoding="utf-8"))
        post = pipe.Post(slug="gate-draft", path=path, fm=fm, body=pipe.norm(body))
        report = nc.run_post_object(post, self._args(), [], kind="draft")
        self.assertEqual(report["document"]["id"], "gate-draft")
        self.assertEqual(report["document"]["kind"], "draft")
        self.assertIn("900만원", [f["raw"] for f in report["figures"]])
        self.assertGreaterEqual(report["summary"]["material"], 1)

    def test_발행된_글과_같은_결과(self):
        import argparse

        import publish_pipeline as pipe

        slug = "insurance-parkinson-dopamine-g20"
        path = pipe.POSTS_DIR / f"{slug}.md"
        fm, body = pipe.parse_markdown(path.read_text(encoding="utf-8"))
        post = pipe.Post(slug=slug, path=path, fm=fm, body=pipe.norm(body))
        by_object = nc.run_post_object(post, self._args(), [])
        by_slug = nc.run_post(slug, self._args(), [])
        self.assertEqual(by_object["summary"]["score"], by_slug["summary"]["score"])
        self.assertEqual(by_object["summary"]["counts"], by_slug["summary"]["counts"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
