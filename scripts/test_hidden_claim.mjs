#!/usr/bin/env node
/**
 * 숨은 보험금(미청구 실손) 계산 — 엔진 단위 테스트.
 *
 *   node scripts/test_hidden_claim.mjs
 *
 * 검사 항목
 *  1. 세대표 7종(자기부담률·최소 공제)과 실손 엔진 상수의 일치
 *  2. 기본 사례 손계산 — 3단 계산(의료비 → 제외 → 기수령)이 맞는지
 *  3. 0원·초과 수령·제외 항목 경계(빼는 금액 = 의료비, 빼는 금액 > 의료비)
 *  4. 안경·콘택트렌즈 3모드(없음·자동·직접)와 자동값(연 50만원 × 3년)
 *  5. 연도별 입력 합산 = 합계 입력
 *  6. 연말정산에 실손 수령액을 이미 반영한 경우(이중 차감 방지)
 *  7. 가능성 등급 경계(100만·30만원)
 *  8. 입력 정규화(음수·결측·범위 밖·모르는 세대)
 *  9. 연도 라벨과 소멸시효 기준 연도
 * 10. 입력값을 바꾸지 않는지(순수 함수)
 */
import assert from "node:assert/strict";
import {
  GRADE_CUTOFF,
  GENERATIONS,
  GLASSES_LIMIT,
  YEAR_COUNT,
  computeHiddenClaim,
  generationById,
  normalizeInput,
  taxYears,
} from "../src/lib/hidden-claim/engine.js";
import { HOSPITALS, PHARMACY_FIXED, PROFILES } from "../src/lib/silson/engine.js";

let passed = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    failures.push({ name, message: err.message });
  }
}

const man = (n) => n * 10000;
const years2026 = taxYears(2026);
const baseCase = {
  generation: "g4",
  mode: "total",
  total: man(600),
  glassesMode: "auto",
  visits: 36,
  received: man(200),
};

/* 1. 세대표 -------------------------------------------------------------- */
check("세대 7종이 정해진 순서로 있다", () => {
  assert.deepEqual(
    GENERATIONS.map((g) => g.id),
    ["g1d", "g1l", "g2", "g3", "g4", "g5", "chronic"],
  );
  assert.equal(GENERATIONS.length, 7);
});

check("세대별 자기부담률·최소 공제", () => {
  const table = {
    g1d: [0, 5000],
    g1l: [0.2, 5000],
    g2: [0.2, 10000],
    g3: [0.2, 10000],
    g4: [0.2, 10000],
    g5: [0.2, 10000],
    chronic: [0.3, 20000],
  };
  for (const [id, [rate, min]] of Object.entries(table)) {
    const g = generationById(id);
    assert.equal(g.selfRate, rate, `${id} 자기부담률`);
    assert.equal(g.minClaim, min, `${id} 최소 공제`);
  }
});

check("최소 공제가 실손 계산기 통원 공제와 같은 값", () => {
  /* 세대별 통원 최소 공제는 실손 계산기(engine.js)의 의원 기준 값을 따른다 — 두 도구가 갈라지지 않게. */
  assert.equal(generationById("g1d").minClaim, HOSPITALS.clinic.fixed1);
  assert.equal(generationById("g1l").minClaim, HOSPITALS.clinic.fixed1);
  assert.equal(generationById("g2").minClaim, HOSPITALS.clinic.fixed);
  assert.equal(generationById("g3").minClaim, HOSPITALS.clinic.fixed);
  assert.equal(generationById("g4").minClaim, HOSPITALS.clinic.fixed45);
  assert.equal(generationById("g5").minClaim, HOSPITALS.clinic.fixed45);
  assert.equal(PHARMACY_FIXED, 8000);
});

check("자기부담률이 실손 계산기 프로필과 같은 값", () => {
  const byId = Object.fromEntries(PROFILES.map((p) => [p.id, p]));
  assert.equal(generationById("g1d").selfRate, byId.gen1d.selfRate);
  assert.equal(generationById("g1l").selfRate, byId.gen1l.selfRate);
  assert.equal(generationById("g2").selfRate, byId.gen2.standard);
  assert.equal(generationById("g3").selfRate, byId.gen3.standard);
  /* 4·5세대는 급여 20% (비급여 30·50%는 화면의 세대 설명에 적는다) */
  assert.equal(generationById("g4").selfRate, 0.2);
  assert.equal(generationById("g5").selfRate, 0.2);
  /* 유병력자 30% — 금융위원회 2018-01-16 보도자료 */
  assert.equal(generationById("chronic").selfRate, 0.3);
});

check("안경 한도는 1인당 연 50만원", () => {
  assert.equal(GLASSES_LIMIT, 500000);
  assert.equal(YEAR_COUNT, 3);
});

/* 2. 기본 사례 ----------------------------------------------------------- */
check("기본 사례 — 3단 계산이 손계산과 같다", () => {
  const r = computeHiddenClaim(baseCase, { years: years2026, currentYear: 2026 });
  assert.equal(r.medical, man(600));
  assert.equal(r.glasses, man(150)); // 50만 × 3년
  assert.equal(r.small, man(36)); // 36건 × 1만원
  assert.equal(r.excluded, man(186));
  assert.equal(r.claimBase, man(414));
  assert.equal(r.grossClaimed ?? 0, 0); // 엔진은 grossClaimed를 밖으로 내보내지 않는다
  assert.equal(r.selfPayOnPayout, man(50)); // 200만 ÷ 0.8 = 250만 → 자기부담 50만
  assert.equal(r.unclaimed, man(164)); // 414 - 250
  assert.equal(r.expectedPayout, 1312000); // 164만 × 0.8
  assert.equal(r.grade, "high");
  assert.ok(Math.abs(r.ratio - 200 / 414) < 1e-9);
});

check("3단 계산이 항등식으로 맞는다", () => {
  const r = computeHiddenClaim(baseCase, { years: years2026, currentYear: 2026 });
  /* 의료비 - (제외 + 받은 보험금의 자기부담 몫) - 받은 보험금 = 미청구 */
  assert.equal(
    r.medical - (r.excluded + r.selfPayOnPayout) - r.received,
    r.unclaimed,
  );
});

/* 3. 경계 ---------------------------------------------------------------- */
check("0원 — 의료비가 없으면 확인 전", () => {
  const r = computeHiddenClaim(
    { total: 0, glassesMode: "auto", visits: 36, received: 0 },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.excluded, 0);
  assert.equal(r.excludedCapped, false);
  assert.equal(r.claimBase, 0);
  assert.equal(r.unclaimed, 0);
  assert.equal(r.ratio, null);
  assert.equal(r.grade, "none");
  assert.equal(r.expectedPayout, 0);
});

check("초과 수령 — 받은 보험금이 의료비보다 크면 0원이고 표시가 선다", () => {
  const r = computeHiddenClaim(
    {
      generation: "g4",
      total: man(100),
      glassesMode: "none",
      visits: 0,
      received: man(500),
    },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.claimBase, man(100));
  assert.equal(r.unclaimed, 0);
  assert.equal(r.overReceived, true);
  assert.equal(r.grade, "low");
  assert.ok(r.ratio > 1);
});

check("자기부담까지 더하면 넘지만 받은 돈은 의료비보다 적은 경우 — 초과 수령이 아니라 다 보전", () => {
  const r = computeHiddenClaim(
    {
      generation: "g4",
      total: man(220),
      glassesMode: "none",
      visits: 0,
      received: man(200),
    },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.claimBase, man(220));
  assert.equal(r.selfPayOnPayout, man(50));
  assert.equal(r.unclaimed, 0);
  assert.equal(r.overReceived, false);
  assert.equal(r.coveredFully, true);
});

check("제외 항목 = 의료비 — 청구 대상 0원", () => {
  const r = computeHiddenClaim(
    {
      total: man(100),
      glassesMode: "manual",
      glassesManual: man(100),
      visits: 0,
      received: 0,
    },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.excluded, man(100));
  assert.equal(r.excludedCapped, false);
  assert.equal(r.claimBase, 0);
  assert.equal(r.unclaimed, 0);
  assert.equal(r.ratio, null);
  assert.equal(r.grade, "low");
});

check("제외 항목 > 의료비 — 음수로 가지 않고 상한 표시", () => {
  const r = computeHiddenClaim(
    {
      total: man(100),
      glassesMode: "manual",
      glassesManual: man(150),
      visits: 0,
      received: 0,
    },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.excluded, man(100));
  assert.equal(r.excludedCapped, true);
  assert.equal(r.claimBase, 0);
  assert.equal(r.unclaimed, 0);
});

check("이미 반영한 자료에는 초과 수령 표시를 달지 않는다", () => {
  const r = computeHiddenClaim(
    {
      generation: "g4",
      total: man(600),
      glassesMode: "none",
      visits: 36,
      received: man(500),
      reflectReceived: true,
    },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.overReceived, false);
  assert.ok(r.unclaimed > 0);
  assert.ok(r.ratio < 1);
});

check("미청구는 받은 금액이 늘수록 줄어들고 0 밑으로 내려가지 않는다", () => {
  let prev = Infinity;
  for (const received of [0, man(50), man(200), man(414), man(500), man(2000)]) {
    const r = computeHiddenClaim(
      { ...baseCase, received },
      { years: years2026, currentYear: 2026 },
    );
    assert.ok(r.unclaimed >= 0, `${received}원: 음수`);
    assert.ok(r.unclaimed <= prev, `${received}원: 증가`);
    prev = r.unclaimed;
  }
});

/* 4. 안경 3모드 ---------------------------------------------------------- */
check("안경 없음은 0원", () => {
  const r = computeHiddenClaim(
    { ...baseCase, glassesMode: "none" },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.glasses, 0);
  assert.equal(r.claimBase, man(414) + man(150));
});

check("안경 자동은 연 50만원 × 3년", () => {
  const r = computeHiddenClaim(
    { ...baseCase, glassesMode: "auto" },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.glasses, GLASSES_LIMIT * YEAR_COUNT);
});

check("안경 직접 입력은 넣은 값 그대로", () => {
  const r = computeHiddenClaim(
    { ...baseCase, glassesMode: "manual", glassesManual: 320000 },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.glasses, 320000);
});

/* 5. 연도별 입력 --------------------------------------------------------- */
check("연도별 입력 합산 = 합계 입력", () => {
  const yearly = computeHiddenClaim(
    { ...baseCase, mode: "yearly", yearly: [man(100), man(200), man(300)] },
    { years: years2026, currentYear: 2026 },
  );
  const total = computeHiddenClaim(baseCase, { years: years2026, currentYear: 2026 });
  assert.equal(yearly.medical, man(600));
  assert.equal(yearly.unclaimed, total.unclaimed);
  assert.deepEqual(
    yearly.byYear.map((y) => [y.year, y.amount]),
    [
      [2023, man(100)],
      [2024, man(200)],
      [2025, man(300)],
    ],
  );
});

check("연도별 3칸이 모자라면 0으로 채운다", () => {
  const r = computeHiddenClaim(
    { ...baseCase, mode: "yearly", yearly: [man(120)] },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.medical, man(120));
  assert.deepEqual(r.byYear.map((y) => y.amount), [man(120), 0, 0]);
});

/* 6. 실손 수령액을 이미 반영한 경우 -------------------------------------- */
check("이미 반영 — 받은 돈을 다시 빼지 않고 자기부담 몫만 뺀다", () => {
  const r = computeHiddenClaim(
    { ...baseCase, reflectReceived: true },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(r.reflected, true);
  assert.equal(r.unclaimed, man(414) - man(50));
  assert.equal(r.ratioBase, man(414) + man(200));
  assert.ok(Math.abs(r.ratio - man(200) / (man(414) + man(200))) < 1e-9);
});

check("이미 반영 + 자기부담 0%(1세대 손보) — 받은 돈만큼만 달라진다", () => {
  const a = computeHiddenClaim(
    { ...baseCase, generation: "g1d", reflectReceived: false },
    { years: years2026, currentYear: 2026 },
  );
  const b = computeHiddenClaim(
    { ...baseCase, generation: "g1d", reflectReceived: true },
    { years: years2026, currentYear: 2026 },
  );
  assert.equal(a.selfPayOnPayout, 0);
  assert.equal(a.claimBase, man(432)); // 1세대는 최소 공제 5천원 → 36건 = 18만원
  assert.equal(b.unclaimed, a.claimBase);
  assert.equal(a.unclaimed, a.claimBase - man(200));
});

/* 7. 등급 경계 ----------------------------------------------------------- */
check("가능성 등급 경계", () => {
  const at = (unclaimed) =>
    computeHiddenClaim(
      {
        generation: "g4",
        total: unclaimed,
        glassesMode: "none",
        visits: 0,
        received: 0,
      },
      { years: years2026, currentYear: 2026 },
    ).grade;
  assert.equal(at(GRADE_CUTOFF.high), "high");
  assert.equal(at(GRADE_CUTOFF.high - 1), "mid");
  assert.equal(at(GRADE_CUTOFF.mid), "mid");
  assert.equal(at(GRADE_CUTOFF.mid - 1), "low");
  assert.equal(at(1), "low");
});

/* 8. 정규화 -------------------------------------------------------------- */
check("음수·결측·모르는 값 정리", () => {
  const n = normalizeInput({
    generation: "없는세대",
    mode: "???",
    total: -500,
    glassesMode: "???",
    visits: 9999,
    received: Number.NaN,
    yearly: [man(10), undefined, "30000"],
  });
  assert.equal(n.generation, "g4");
  assert.equal(n.mode, "total");
  assert.equal(n.total, 0);
  assert.equal(n.glassesMode, "auto");
  assert.equal(n.visits, 600);
  assert.equal(n.received, 0);
  assert.deepEqual(n.yearly, [man(10), 0, 30000]);

  const none = normalizeInput();
  assert.equal(none.generation, "g4");
  assert.equal(none.mode, "total");
  assert.equal(none.total, 0);
  assert.equal(none.reflectReceived, false);
});

/* 9. 연도 --------------------------------------------------------------- */
check("연말정산 3개년 라벨과 기준 연도", () => {
  assert.deepEqual(taxYears(2026), [2023, 2024, 2025]);
  assert.deepEqual(taxYears(2027), [2024, 2025, 2026]);
  const r = computeHiddenClaim(baseCase, { years: taxYears(2026), currentYear: 2026 });
  assert.equal(r.currentYear, 2026);
  assert.deepEqual(r.years, [2023, 2024, 2025]);
});

/* 10. 순수 함수 ---------------------------------------------------------- */
check("입력 객체를 바꾸지 않는다", () => {
  const input = { ...baseCase, yearly: [1, 2, 3] };
  const snapshot = JSON.stringify(input);
  computeHiddenClaim(input, { years: years2026, currentYear: 2026 });
  assert.equal(JSON.stringify(input), snapshot);
});

/* 결과 ------------------------------------------------------------------ */
if (failures.length) {
  console.error(`\n숨은 보험금 엔진 테스트 — 실패 ${failures.length}건 / 통과 ${passed}건`);
  for (const f of failures) console.error(`  FAIL ${f.name}\n       ${f.message}`);
  process.exit(1);
}
console.log(`숨은 보험금 엔진 테스트 — ${passed}건 전부 통과`);
