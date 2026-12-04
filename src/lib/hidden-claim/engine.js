/**
 * 숨은 보험금(미청구 실손) 계산 엔진 — 순수 함수만 둔다.
 *
 * 쓰는 곳
 *  · buffetkimz.com — `src/components/tools/HiddenClaim.tsx` 가 ES 모듈로 직접 import
 *  · 단위 테스트     — `scripts/test_hidden_claim.mjs`
 *
 * 계산 원칙
 *  · 국세청 연말정산 간소화 자료의 의료비는 **실손보험금을 빼기 전** 지출액이다.
 *    소득세법 시행령 제118조의5는 실손의료보험금을 뺀, 근로자가 직접 부담한 의료비만
 *    세액공제 대상으로 본다. 그래서 신고할 때 실손 수령액을 의료비에서 차감한다.
 *    (국세청 예: 의료비 100만원, 실손 70만원 → 공제 대상 30만원)
 *  · 이 도구는 그 역방향이다. 지출 총액에서 (1) 실손이 보장하지 않는 항목과
 *    (2) 이미 받은 보험금과 그 보험금에 딸린 자기부담 몫을 빼서, 아직 보전받지 않은 의료비를 센다.
 *  · 이미 받은 보험금에는 자기부담 몫이 섞여 있다. 100만원을 청구해 80만원을 받았다면
 *    청구한 의료비는 100만원이지 80만원이 아니다. 그래서 받은 돈을 (1 - 자기부담률)로 나눠
 *    청구했던 의료비를 되돌린 뒤 빼야 자기부담 몫을 미청구로 잘못 세지 않는다.
 *  · 연말정산 신고 때 실손 수령액을 이미 의료비에서 뺐다면(reflectReceived), 소득세법대로
 *    지출 총액 자체가 순액이므로 받은 돈을 다시 빼지 않는다.
 *  · 여기서 나오는 금액은 청구 대상이 될 수 있는 의료비이지 지급이 확정된 보험금이 아니다.
 *    실제 지급액은 자기부담률·한도·면책·비급여 구성에 따라 더 적다.
 *
 * 기준(1차 출처)
 *  · 소득세법 제59조의4 제2항·시행령 제118조의5 — 의료비 세액공제 대상(실손의료보험금 제외,
 *    안경·콘택트렌즈 1인당 연 50만원, 미용·성형·건강증진 의약품 제외)
 *  · 국세청 연말정산 안내·상담사례 — 간소화 자료의 의료비에서 실손보험금을 차감하는 예
 *  · 금융위원회 보도자료(2026-05-06·2021-06-29·2018-01-16)·금융감독원 세대별 표(2026-06-03) —
 *    세대별 자기부담률과 통원 최소 공제
 *  · 보험업감독업무시행세칙 [별표 15] 실손의료보험 표준약관 — 통원 정액 공제·처방조제 8천원
 *  · 상법 제662조 — 보험금 청구권의 소멸시효 3년
 *
 * 통신·DOM 코드를 넣지 않는다. 입력값은 브라우저 안에서만 계산된다.
 */

/** 훑는 연수 — 최근 3개년 연말정산 */
export const YEAR_COUNT = 3;

/** 안경·콘택트렌즈 세액공제 한도 — 1인당 연 50만원(소득세법 시행령 제118조의5) */
export const GLASSES_LIMIT = 500000;

/**
 * 세대 프로필.
 *  · selfRate: 급여 중심으로 본 대표 자기부담률(1세대 손보 0%·생보 20%, 유병력자 30%)
 *  · minClaim: 영수증 한 건에서 어차피 돌려받지 못하는 최소 공제액(의원 통원 기준)
 */
export const GENERATIONS = [
  {
    id: "g1d",
    label: "1세대 · 손해보험사",
    short: "1세대 손보",
    purchase: "2009. 9. 이전",
    selfRate: 0,
    minClaim: 5000,
    note: "1세대 손해보험사 계약은 자기부담이 없는 상품이 많습니다. 통원은 상품별로 5천~2만원을 정액으로 뺍니다.",
  },
  {
    id: "g1l",
    label: "1세대 · 생명보험사",
    short: "1세대 생보",
    purchase: "2009. 9. 이전",
    selfRate: 0.2,
    minClaim: 5000,
    note: "1세대 생명보험사 계약은 급여·비급여 모두 20%를 자기부담으로 둡니다.",
  },
  {
    id: "g2",
    label: "2세대",
    short: "2세대",
    purchase: "2009. 10. ~ 2017. 3.",
    selfRate: 0.2,
    minClaim: 10000,
    note: "2세대는 표준형 20%·선택형Ⅰ 10%로 갈립니다. 통원 정액 공제(의원 1만·병원 1만 5천·종합 2만원)와 처방조제 8천원이 붙습니다.",
  },
  {
    id: "g3",
    label: "3세대",
    short: "3세대",
    purchase: "2017. 4. ~ 2021. 6.",
    selfRate: 0.2,
    minClaim: 10000,
    note: "3세대는 급여·일반 비급여 20%(선택형Ⅱ는 급여 10%)이고, 도수·주사·MRI는 특약으로 따로 봅니다.",
  },
  {
    id: "g4",
    label: "4세대",
    short: "4세대",
    purchase: "2021. 7. ~ 2026. 5. 5.",
    selfRate: 0.2,
    minClaim: 10000,
    note: "4세대는 급여 20%·비급여 30%이고, 통원은 병·의원 1만원·상급·종합 2만원 이상을 뺍니다.",
  },
  {
    id: "g5",
    label: "5세대",
    short: "5세대",
    purchase: "2026. 5. 6. 이후",
    selfRate: 0.2,
    minClaim: 10000,
    note: "5세대는 급여 20%, 중증 비급여 30%, 비중증 비급여 50%입니다. 통원은 급여도 1만원(병·의원)·2만원(상급·종합) 이상을 뺍니다.",
  },
  {
    id: "chronic",
    label: "유병력자 실손",
    short: "유병력자",
    purchase: "2018. 4. 이후 간편심사",
    selfRate: 0.3,
    minClaim: 20000,
    note: "유병력자 실손은 자기부담이 30%(입원 10만원·통원 2만원 중 큰 금액)이고, 3대 비급여는 보장하지 않습니다.",
  },
];

export const GENERATION_IDS = GENERATIONS.map((g) => g.id);

/** 가능성 등급 경계(원) — 청구 대상 의료비 중 아직 보전받지 않은 금액 기준 */
export const GRADE_CUTOFF = { high: 1000000, mid: 300000 };

const won = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 세대 id → 프로필. 모르는 값이면 4세대(가장 흔한 계약)로 둔다. */
export function generationById(id) {
  return GENERATIONS.find((g) => g.id === id) ?? GENERATIONS[4];
}

/** 입력 정규화 — 화면·테스트 어디서 들어와도 같은 모양으로 만든다. 금액은 원 단위. */
export function normalizeInput(input = {}) {
  const generation = generationById(input.generation).id;
  const mode = input.mode === "yearly" ? "yearly" : "total";
  const yearlyInput = Array.isArray(input.yearly) ? input.yearly : [];
  const yearly = Array.from({ length: YEAR_COUNT }, (_, i) => won(yearlyInput[i]));
  const glassesMode = ["none", "auto", "manual"].includes(input.glassesMode)
    ? input.glassesMode
    : "auto";
  return {
    generation,
    mode,
    total: won(input.total),
    yearly,
    glassesMode,
    glassesManual: won(input.glassesManual),
    visits: clamp(Math.round(won(input.visits)), 0, 600),
    received: won(input.received),
    reflectReceived: Boolean(input.reflectReceived),
  };
}

/** 연도 라벨 — 기준 연도의 앞 세 해(연말정산이 끝난 해)를 쓴다. */
export function taxYears(currentYear) {
  const y = Number(currentYear);
  if (!Number.isFinite(y)) return [];
  return Array.from({ length: YEAR_COUNT }, (_, i) => y - YEAR_COUNT + i);
}

/**
 * 계산.
 * @param {object} input  normalizeInput이 받는 모양
 * @param {{years?: number[], currentYear?: number}} [options]
 */
export function computeHiddenClaim(input = {}, options = {}) {
  const v = normalizeInput(input);
  const gen = generationById(v.generation);
  const years = Array.isArray(options.years) ? options.years.slice(0, YEAR_COUNT) : [];
  const currentYear = Number.isFinite(Number(options.currentYear))
    ? Number(options.currentYear)
    : years.length
      ? years[years.length - 1] + 1
      : null;

  const byYear = Array.from({ length: YEAR_COUNT }, (_, i) => ({
    year: years[i] ?? null,
    amount: v.mode === "yearly" ? v.yearly[i] : 0,
  }));
  const medical =
    v.mode === "yearly" ? v.yearly.reduce((a, b) => a + b, 0) : v.total;

  /* (1) 실손이 보장하지 않는 항목 */
  const glasses =
    v.glassesMode === "none"
      ? 0
      : v.glassesMode === "manual"
        ? v.glassesManual
        : GLASSES_LIMIT * YEAR_COUNT;

  /* (2) 청구 기준 미달 소액 — 영수증 한 건의 최소 공제 × 이용 건수 */
  const small = v.visits * gen.minClaim;

  const excludedRaw = glasses + small;
  const excluded = Math.min(excludedRaw, medical);
  /* 의료비가 0원이면 '확인 전'이지, 제외 항목이 넘친 상태가 아니다 */
  const excludedCapped = medical > 0 && excludedRaw > medical;
  const claimBase = Math.max(0, medical - excluded);

  /* (3) 이미 받은 보험금과 그에 딸린 자기부담 몫 */
  const received = v.received;
  const selfRate = gen.selfRate;
  const grossClaimed = selfRate >= 1 ? received : received / (1 - selfRate);
  const selfPayOnPayout = Math.max(0, Math.round(grossClaimed - received));
  const receivedVoid = v.reflectReceived;

  const unclaimed = Math.max(
    0,
    Math.round(claimBase - grossClaimed + (receivedVoid ? received : 0)),
  );
  const ratioBase = claimBase + (receivedVoid ? received : 0);
  const ratio = ratioBase > 0 ? received / ratioBase : null;

  /* 청구하면 받을 수 있었던 금액(추정) — 미청구 의료비에 (1 - 자기부담률)을 곱한다 */
  const expectedPayout = Math.round(unclaimed * (1 - selfRate));
  /* 실제 수령액이 3년 의료비보다 큰 경우 — 3년 밖 지출이거나 자료에 없는 지출.
     연말정산에 이미 반영한 자료는 의료비가 이미 순액이라 이 비교가 성립하지 않는다. */
  const overReceived = !receivedVoid && received > 0 && received > claimBase + 1;
  /* 받은 보험금과 자기부담 몫을 빼면 남는 금액이 없는 경우 */
  const coveredFully = !receivedVoid && received > 0 && unclaimed === 0;

  const grade =
    medical <= 0
      ? "none"
      : unclaimed >= GRADE_CUTOFF.high
        ? "high"
        : unclaimed >= GRADE_CUTOFF.mid
          ? "mid"
          : "low";

  return {
    generation: gen,
    mode: v.mode,
    byYear,
    medical,
    glasses,
    glassesMode: v.glassesMode,
    visits: v.visits,
    small,
    smallUnit: gen.minClaim,
    excluded,
    excludedCapped,
    claimBase,
    received,
    reflected: receivedVoid,
    selfRate,
    selfPayOnPayout,
    unclaimed,
    ratioBase,
    ratio,
    expectedPayout,
    overReceived,
    coveredFully,
    grade,
    years,
    currentYear,
  };
}

/** 가능성 등급의 표기 — 화면과 테스트가 같은 이름을 쓴다 */
export const GRADE_LABEL = {
  high: "높음",
  mid: "보통",
  low: "낮음",
  none: "확인 전",
};
