#!/usr/bin/env node
/**
 * 금융 계산기 자동 검산 테스트 (2026-12-16 외부 감사 대응)
 *
 * 실제 화면이 쓰는 계산 함수를 그대로 불러와 정상값·경계값·예외값을 확인한다.
 *   · 소스(TS/TSX)는 rolldown 으로 .tmp/calc-tests 에 묶어 Node 가 바로 import 한다.
 *   · 기대값은 국세청·법령·공단 공개 기준에서 손으로 계산한 값과 대조한다
 *     (연금계좌 600/900/ISA 10%·300, 카드 25% 문턱·15/30/40%·한도, 4대보험 2026 요율 등).
 *   · 하나라도 실패하면 종료 코드 1. 결과는 reports/buffetkimz-web/audit-20261216/calculator-tests.json 에 남긴다.
 *
 * 실행
 *   node scripts/test_calculators.mjs
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);

const OUT_DIR = path.join(ROOT, ".tmp", "calc-tests");
const REPORT_DIR = path.join(ROOT, "..", "..", "reports", "buffetkimz-web", "audit-20261216");
fs.mkdirSync(OUT_DIR, { recursive: true });

const aliasAt = {
  name: "alias-at",
  resolveId(source) {
    if (!source.startsWith("@/")) return null;
    const base = path.join(ROOT, "src", source.slice(2));
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.mjs`, `${base}.json`]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return base;
  },
};

const ENTRIES = {
  tax: "src/data/tax-rules.ts",
  finance: "src/lib/finance.ts",
  account: "src/lib/account-tax.ts",
  pensionEngine: "src/lib/pension-engine.mjs",
  pensionTax: "src/components/tools/PensionTax.tsx",
  salary: "src/components/tools/utils/SalaryNetCalc.tsx",
  deposit: "src/components/tools/utils/DepositSavingsCalc.tsx",
  loan: "src/components/tools/utils/LoanRepayCalc.tsx",
  severance: "src/components/tools/utils/SeverancePayCalc.tsx",
  dividend: "src/components/tools/utils/DividendTaxCalc.tsx",
  acquisition: "src/components/tools/utils/AcquisitionTaxCalc.tsx",
  brokerage: "src/components/tools/utils/BrokerageFeeCalc.tsx",
  rent: "src/components/tools/utils/RentJeonseCalc.tsx",
  overseas: "src/components/tools/utils/OverseasStockTaxCalc.tsx",
  health: "src/components/tools/utils/HealthPremiumCompare.tsx",
  hourly: "src/components/tools/utils/HourlyWageCalc.tsx",
  annual: "src/components/tools/utils/AnnualLeaveCalc.tsx",
  unemployment: "src/components/tools/utils/UnemploymentCalc.tsx",
  subscription: "src/components/tools/utils/SubscriptionScoreCalc.tsx",
  koreanage: "src/components/tools/utils/KoreanAgePension.tsx",
  freelancer: "src/components/tools/utils/FreelancerTaxCalc.tsx",
  vat: "src/components/tools/utils/VatMarginCalc.tsx",
  today: "src/data/today.ts",
};

const bundle = await rolldown({
  input: ENTRIES,
  plugins: [aliasAt],
  external: ["react", "react/jsx-runtime", "react-dom", "react-dom/client"],
});
await bundle.write({
  dir: OUT_DIR,
  format: "esm",
  entryFileNames: "[name].mjs",
  chunkFileNames: "[name]-[hash].mjs",
});

const load = (name) => import(new URL(`file://${path.join(OUT_DIR, `${name}.mjs`)}`).href);
const M = {};
for (const key of Object.keys(ENTRIES)) M[key] = await load(key);

/* ------------------------------------------------------------------ */
/* 테스트 도구                                                         */
/* ------------------------------------------------------------------ */
const results = [];
let currentSection = "";

function section(name) {
  currentSection = name;
}

function check(name, fn) {
  try {
    const detail = fn();
    results.push({ section: currentSection, name, pass: true, detail: detail === undefined ? "" : String(detail) });
  } catch (err) {
    results.push({ section: currentSection, name, pass: false, detail: err?.message ?? String(err) });
  }
}

function assert(cond, message) {
  if (!cond) throw new Error(message || "단언 실패");
}

function eq(actual, expected, label = "") {
  if (actual !== expected) throw new Error(`${label} 기대 ${expected}, 실제 ${actual}`);
}

function approx(actual, expected, tol, label = "") {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tol) {
    throw new Error(`${label} 기대 ${expected}±${tol}, 실제 ${actual}`);
  }
}

const won = (man) => man * 10000;

/* ------------------------------------------------------------------ */
/* 1. 세율·한도 상수 (2026년, 국세청·법령 기준)                        */
/* ------------------------------------------------------------------ */
section("세율·한도 상수 (tax-rules)");
{
  const T = M.tax;
  check("연금저축 600 / 합산 900 / ISA 추가 10%·최대 300", () => {
    eq(T.PENSION_ACCOUNT.savingsLimit, 600, "연금저축 한도");
    eq(T.PENSION_ACCOUNT.combinedLimit, 900, "합산 한도");
    eq(T.PENSION_ACCOUNT.isaTransferRate, 0.1, "ISA 이전 비율");
    eq(T.PENSION_ACCOUNT.isaTransferMax, 300, "ISA 추가 한도");
  });
  check("공제율 16.5%(총급여 5,500만 이하) / 13.2%(초과), 경계 5,500만", () => {
    eq(T.PENSION_ACCOUNT.creditRateLow, 0.165);
    eq(T.PENSION_ACCOUNT.creditRateHigh, 0.132);
    eq(T.PENSION_ACCOUNT.salaryThreshold, 5500);
    eq(T.TAX_TEXT.creditLow, "16.5%");
    eq(T.TAX_TEXT.creditHigh, "13.2%");
  });
  check("연금 세액공제 최대액 = 900만 × 16.5% = 1,485,000원", () => {
    eq(T.PENSION_MAX_CREDIT_WON, 1485000);
  });
  check("2026 4대보험 요율 — 국민연금 9.5%·건강 7.19%·장기요양 13.14%·고용 1.8%", () => {
    eq(T.SOCIAL_INSURANCE.nationalPension, 0.095);
    eq(T.HEALTH_INSURANCE.rate, 0.0719);
    eq(T.HEALTH_INSURANCE.employeeShare, 0.03595);
    eq(T.HEALTH_INSURANCE.longTermCareRatio, 0.1314);
    eq(T.SOCIAL_INSURANCE.employment, 0.018);
    approx(T.SOCIAL_INSURANCE.employeeShare, 0.0475 + 0.03595 * 1.1314 + 0.009, 1e-9, "근로자 부담 합계");
  });
  check("연금소득공제(소득세법 제47조의2) — 0/350만/700만/1,400만/한도 900만", () => {
    eq(T.pensionIncomeDeductionMan(0), 0);
    eq(T.pensionIncomeDeductionMan(350), 350);
    eq(T.pensionIncomeDeductionMan(700), 490);
    eq(T.pensionIncomeDeductionMan(1400), 630);
    eq(T.pensionIncomeDeductionMan(1500), 640);
    eq(T.pensionIncomeDeductionMan(99999), 900);
  });
  check("사적연금 1,500만 경계·원천징수율(70세 미만 5.5%, 80세 이상 3.3%)", () => {
    eq(T.PRIVATE_PENSION_TAX.annualThreshold, 1500);
    eq(T.PRIVATE_PENSION_TAX.rateUnder70, 0.055);
    eq(T.PRIVATE_PENSION_TAX.rate80, 0.033);
  });
}

/* ------------------------------------------------------------------ */
/* 2. 연금저축·IRP 세액공제 — ISA 전환금액의 기본 한도 포함 정정        */
/*    소득세법 제59조의3 ③(전환금액은 그 해 연금계좌 납입액에 포함)      */
/*    ④(전환금액의 10%·최대 300만원을 기본 한도 위에 더함)              */
/* ------------------------------------------------------------------ */
section("연금저축·IRP 세액공제 (PensionTax)");
{
  const { calcPensionTax } = M.pensionTax;

  check("사례1 ISA 0원: 연금저축 200 + IRP 100 → 공제대상 300·잔여 600·추가 0", () => {
    const r = calcPensionTax({ bracket: "low", pension: 200, irp: 100, isa: 0 });
    eq(r.baseEligible, 300, "공제 대상");
    eq(r.eligible, 300, "총 공제 대상");
    eq(r.appliedLimit, 900, "지금 적용 한도(ISA 0이면 900)");
    eq(r.remainingTotal, 600, "남은 기본 한도");
    eq(r.credit, 495000, "현재 공제액 16.5%");
    eq(r.extraCredit, 990000, "추가 공제액 16.5%");
    eq(r.isaExtra, 0, "ISA 추가 한도");
    eq(r.maxLimit, 1200, "조건부 최대 한도");
    eq(r.maxCredit, 1980000, "조건부 최대 공제액 1,200만×16.5%");
  });

  check("총급여 5,500만 초과(13.2%): 396,000원 / 추가 792,000원", () => {
    const r = calcPensionTax({ bracket: "high", pension: 200, irp: 100, isa: 0 });
    eq(r.credit, 396000);
    eq(r.extraCredit, 792000);
    eq(r.appliedLimit, 900);
  });

  check("ISA 0원·음수면 추가 한도 0 (1,200만원 고정 출력 오류 방지)", () => {
    for (const isa of [0, -100]) {
      const r = calcPensionTax({ bracket: "low", pension: 200, irp: 100, isa });
      eq(r.isaExtra, 0, `isa ${isa}`);
      eq(r.eligible, 300, `isa ${isa} 공제대상`);
    }
  });

  check("사례2 ISA→IRP 1,000만: 기본 900 + 추가 100 = 1,000만·잔여 0·165만원", () => {
    const r = calcPensionTax({ bracket: "low", pension: 200, irp: 100, isa: 1000, isaTarget: "irp" });
    eq(r.pensionEligible, 200, "연금저축 인정분");
    eq(r.irpEligible, 700, "IRP 인정분(직접 100 + 전환 1,000 중 700)");
    eq(r.baseEligible, 900, "기본 공제 대상");
    eq(r.isaExtra, 100, "전환 추가분(10%)");
    eq(r.appliedLimit, 1000, "지금 적용 한도");
    eq(r.eligible, 1000, "총 공제 대상");
    eq(r.remainingTotal, 0, "남은 기본 한도");
    eq(r.credit, 1650000, "세액공제 1,000만×16.5%");
    eq(r.isaInBase, 600, "전환액 중 기본 한도에 들어간 몫");
    eq(r.isaDropped, 400, "전환액 중 한도에 막힌 몫");
    eq(r.isaLeft, 200, "추가 한도 여유");
    eq(r.isaExtraCredit, 330000, "ISA 추가 여유의 공제액");
  });

  check("사례2 13.2%: 1,000만 × 13.2% = 1,320,000원", () => {
    const r = calcPensionTax({ bracket: "high", pension: 200, irp: 100, isa: 1000, isaTarget: "irp" });
    eq(r.eligible, 1000);
    eq(r.credit, 1320000);
  });

  check("사례3 ISA→IRP 3,000만(그 외 0): 기본 900 + 추가 300 = 1,200만·198만원", () => {
    const r = calcPensionTax({ bracket: "low", pension: 0, irp: 0, isa: 3000, isaTarget: "irp" });
    eq(r.baseEligible, 900, "기본 900(전환액이 기본 한도를 채움)");
    eq(r.isaExtra, 300, "추가 300");
    eq(r.eligible, 1200, "총 1,200만");
    eq(r.appliedLimit, 1200);
    eq(r.remainingTotal, 0);
    eq(r.credit, 1980000, "1,200만×16.5%");
    eq(r.isaLeft, 0);
    eq(r.isaDropped, 2100, "전환액 중 한도에 막힌 몫");
  });

  check("사례4 ISA→연금저축 1,000만: 연금저축 600 상한 → 기본 600·총 700만·잔여 300", () => {
    const r = calcPensionTax({ bracket: "low", pension: 200, irp: 0, isa: 1000, isaTarget: "pension" });
    eq(r.pensionEligible, 600, "연금저축 단독 한도 600에서 멈춤");
    eq(r.baseEligible, 600);
    eq(r.isaExtra, 100);
    eq(r.eligible, 700, "총 700만");
    eq(r.remainingTotal, 300, "IRP 여분 300");
    eq(r.credit, 1155000, "700만×16.5%");
    eq(r.isaDropped, 600, "600만 상한에 막힌 전환액");
  });

  check("같은 전환액이라도 받는 계좌에 따라 공제대상이 갈린다(IRP 1,000 vs 연금저축 800)", () => {
    const toIrp = calcPensionTax({ bracket: "low", pension: 200, irp: 100, isa: 1000, isaTarget: "irp" });
    const toPension = calcPensionTax({ bracket: "low", pension: 200, irp: 100, isa: 1000, isaTarget: "pension" });
    eq(toIrp.eligible, 1000);
    eq(toPension.pensionEligible, 600);
    eq(toPension.irpEligible, 100);
    eq(toPension.eligible, 800, "600 + IRP 100 + 추가 100");
    eq(toIrp.credit - toPension.credit, 330000, "계좌 선택 차이 33만원");
  });

  check("사례4 연금저축으로만 3,000만 전환 → 600 + 300 = 900만(글 isa-pension-300과 같은 결론)", () => {
    const r = calcPensionTax({ bracket: "low", pension: 0, irp: 0, isa: 3000, isaTarget: "pension" });
    eq(r.pensionEligible, 600, "연금저축 600 상한");
    eq(r.baseEligible, 600);
    eq(r.isaExtra, 300);
    eq(r.eligible, 900, "연금저축으로만 옮기면 900만에 그침");
    eq(r.remainingTotal, 300, "IRP로 채울 자리");
    eq(r.credit, 1485000);
  });

  check("연금저축 700만 + ISA→연금저축 1,000만 → 600 + 100 = 700만", () => {
    const r = calcPensionTax({ bracket: "low", pension: 700, irp: 0, isa: 1000, isaTarget: "pension" });
    eq(r.pensionEligible, 600);
    eq(r.eligible, 700);
    eq(r.isaDropped, 1000, "연금저축 자리가 없어 전환액 전부 미인정");
  });

  check("연금저축 0·IRP 200 + ISA→연금저축 1,000 → 600 + 200 + 100 = 900만", () => {
    const r = calcPensionTax({ bracket: "low", pension: 0, irp: 200, isa: 1000, isaTarget: "pension" });
    eq(r.pensionEligible, 600);
    eq(r.irpEligible, 200);
    eq(r.baseEligible, 800);
    eq(r.eligible, 900);
    eq(r.remainingTotal, 100);
  });

  check("전환액만으로 기본 한도 채우기: 0/0/ISA→IRP 1,200만 → 900 + 120 = 1,020만", () => {
    const r = calcPensionTax({ bracket: "low", pension: 0, irp: 0, isa: 1200, isaTarget: "irp" });
    eq(r.baseEligible, 900);
    eq(r.isaExtra, 120);
    eq(r.eligible, 1020);
    eq(r.credit, 1683000);
  });

  check("전환 2,000만 → 추가 200 / 3,000만 → 300 / 5,000만도 300에서 멈춤", () => {
    eq(calcPensionTax({ bracket: "low", pension: 0, irp: 0, isa: 2000 }).isaExtra, 200);
    eq(calcPensionTax({ bracket: "low", pension: 0, irp: 0, isa: 3000 }).isaExtra, 300);
    const cap = calcPensionTax({ bracket: "high", pension: 0, irp: 0, isa: 5000 });
    eq(cap.isaExtra, 300);
    eq(cap.eligible, 1200);
    eq(cap.credit, 1584000, "1,200만×13.2%");
  });

  check("연금저축 700만·IRP 0원 → 연금저축분은 600만까지만 공제", () => {
    const r = calcPensionTax({ bracket: "low", pension: 700, irp: 0, isa: 0 });
    eq(r.pensionEligible, 600);
    eq(r.baseEligible, 600);
    eq(r.credit, 990000);
    eq(r.remainingTotal, 300);
  });

  check("연금저축 700만 + IRP 200만 → 600 + 200 = 800만, 남은 100만", () => {
    const r = calcPensionTax({ bracket: "low", pension: 700, irp: 200, isa: 0 });
    eq(r.pensionEligible, 600);
    eq(r.irpEligible, 200);
    eq(r.baseEligible, 800);
    eq(r.remainingTotal, 100);
    eq(r.extraCredit, 165000);
  });

  check("연금저축 0 + IRP 900만 → 900만 공제(최대 1,485,000원)", () => {
    const r = calcPensionTax({ bracket: "low", pension: 0, irp: 900, isa: 0 });
    eq(r.baseEligible, 900);
    eq(r.credit, 1485000);
    eq(r.remainingTotal, 0);
  });

  check("납입 0원 → 공제 0, 남은 한도 900만(16.5% 1,485,000 / 13.2% 1,188,000)", () => {
    const low = calcPensionTax({ bracket: "low", pension: 0, irp: 0, isa: 0 });
    const high = calcPensionTax({ bracket: "high", pension: 0, irp: 0, isa: 0 });
    eq(low.credit, 0);
    eq(low.remainingTotal, 900);
    eq(low.extraCredit, 1485000);
    eq(high.extraCredit, 1188000);
  });

  check("경계값: 음수 납입·전환은 0으로 보고, 한도 초과 납입은 900만에서 멈춤", () => {
    const minus = calcPensionTax({ bracket: "low", pension: -100, irp: -100, isa: -100 });
    eq(minus.eligible, 0, "음수 공제대상");
    eq(minus.credit, 0, "음수 공제액");
    eq(minus.remainingTotal, 900, "남은 한도는 그대로 900");
    const over = calcPensionTax({ bracket: "low", pension: 1000, irp: 1000, isa: 0 });
    eq(over.baseEligible, 900);
    eq(over.credit, 1485000);
    eq(over.remainingTotal, 0);
  });

  check("직접 납입 합계가 연 1,800만원을 넘으면 경고값(overAnnualDeposit)이 선다", () => {
    eq(calcPensionTax({ bracket: "low", pension: 900, irp: 900, isa: 0 }).overAnnualDeposit, 0);
    eq(calcPensionTax({ bracket: "low", pension: 1800, irp: 1800, isa: 0 }).overAnnualDeposit, 1800);
    eq(calcPensionTax({ bracket: "low", pension: 1800, irp: 0, isa: 3000 }).overAnnualDeposit, 0, "ISA 전환액은 1,800만원 한도와 별도");
  });

  check("UI: 일반 납입과 전환액이 분리 입력이고, 받는 계좌 선택·연도 경계 안내가 있다", () => {
    const src = fs.readFileSync(path.join(ROOT, "src/components/tools/PensionTax.tsx"), "utf8");
    for (const need of [
      "연금저축 직접 납입액",
      "IRP 직접 납입액",
      "ISA 만기 전환액",
      "전환받는 계좌",
      "위 두 납입액에 더하지 말고 여기에만 적습니다",
      "60일 이내",
      "넣은 날이 속한 해에 계산",
      "나눠 넣으면 300만원 추가 한도를 두 해가 나눠",
    ]) {
      assert(src.includes(need), `문구 없음: ${need}`);
    }
    assert(!src.includes("이미 위 금액"), "중복 입력 안내 문구를 쓰지 않는다");
  });
}

/* ------------------------------------------------------------------ */
/* 3. 신용카드 등 소득공제                                             */
/* ------------------------------------------------------------------ */
section("신용카드 등 소득공제 (CreditCardDeduction)");
{
  const T = M.tax;
  const base = { salaryMan: 6000, children: 0, card: 0, debit: 0, culture: 0, market: 0, transport: 0 };
  check("총급여 25% 문턱 — 총급여 6,000만·카드 1,600만·체크 400만 → 135만원", () => {
    const r = T.creditCardDeduction({ ...base, card: 1600, debit: 400 });
    eq(r.threshold, 1500);
    eq(r.used, 2000);
    eq(r.overThreshold, 500);
    eq(r.deduction, 135);
    eq(r.total, 135);
    eq(r.baseLimit, 300);
  });
  check("총급여 25% 이하 사용 → 공제 0", () => {
    const r = T.creditCardDeduction({ ...base, card: 1000 });
    eq(r.overThreshold, 0);
    eq(r.deduction, 0);
    eq(r.total, 0);
  });
  check("0원 사용 → 공제 0", () => {
    const r = T.creditCardDeduction({ ...base, salaryMan: 0 });
    eq(r.threshold, 0);
    eq(r.total, 0);
  });
  check("기본 한도 300만 + 추가 한도(전통시장) — 초과분 350만 중 추가 50만 반영", () => {
    const r = T.creditCardDeduction({ ...base, card: 2500, market: 500 });
    eq(r.deduction, 350);
    eq(r.baseDeduction, 300);
    eq(r.extraDeduction, 50);
    eq(r.total, 350);
  });
  check("총급여 7,000만 경계 — 7,000만 이하 300만, 초과 250만(기본 한도)", () => {
    eq(T.creditCardBaseLimit(7000, 0), 300);
    eq(T.creditCardBaseLimit(7001, 0), 250);
    eq(T.creditCardBaseLimit(6000, 1), 350);
    eq(T.creditCardBaseLimit(6000, 2), 400);
    eq(T.creditCardExtraLimit(7000), 300);
    eq(T.creditCardExtraLimit(7001), 200);
  });
  check("총급여 7,000만 초과 시 문화체육은 신용카드 사용분으로 합산", () => {
    const low = T.creditCardDeduction({ ...base, salaryMan: 7000, card: 3000, culture: 500 });
    const high = T.creditCardDeduction({ ...base, salaryMan: 7001, card: 3000, culture: 500 });
    eq(low.cultureCounted, true);
    eq(high.cultureCounted, false);
    eq(low.deduction, 337.5);
    /* 7,000만 초과: 문화체육 500만이 카드 사용분에 합산돼 기준선(1,750.3만)을 카드로 먼저 채우고 262.5만이 남는다 */
    eq(high.deduction, 262.5);
  });
  check("직불·현금 30% / 전통시장·대중교통 40% 공제율", () => {
    const r = T.creditCardDeduction({ ...base, salaryMan: 4000, debit: 1500 });
    eq(r.threshold, 1000);
    eq(r.deduction, 500 * 0.3);
    eq(r.total, 150);
  });
}

/* ------------------------------------------------------------------ */
/* 4. 월 실수령액 (SalaryNetCalc)                                       */
/* ------------------------------------------------------------------ */
section("세전 연봉 → 월 실수령액 (SalaryNetCalc)");
{
  const calc = M.salary.calcSalaryNet;
  check("연봉 4,800만·비과세 식대 20만 — 4대보험·실수령액", () => {
    const r = calc(4800, 1, 20);
    eq(r.monthlyGross, 4000000);
    eq(r.taxableMonthly, 3800000);
    eq(r.pension, 180500);
    eq(r.health, 136610);
    eq(r.care, 17950);
    eq(r.employ, 34200);
    eq(r.insurance, 369260);
    eq(r.net, 3436740);
  });
  check("국민연금 기준소득월액 상한 659만 — 연봉 1.2억이면 연금은 상한에서 멈춤", () => {
    const r = calc(12000, 1, 20);
    eq(r.pension, 313020);
    eq(r.health, 352310);
    eq(r.care, 46290);
    eq(r.employ, 88200);
  });
  check("연봉 0원 → NaN 없이 0원대", () => {
    const r = calc(0, 1, 20);
    assert(Number.isFinite(r.net) && r.net <= 0, `net ${r.net}`);
    eq(r.insurance, 0);
    eq(r.tax, 0);
  });
  check("부양가족 1명→2명: 인적공제 150만원 증가로 세금 감소", () => {
    const one = calc(4800, 1, 20);
    const two = calc(4800, 2, 20);
    assert(two.tax < one.tax, `1명 ${one.tax} / 2명 ${two.tax}`);
    eq(two.personal, 3000000);
  });
}

/* ------------------------------------------------------------------ */
/* 5. 예금·적금 (DepositSavingsCalc)                                    */
/* ------------------------------------------------------------------ */
section("예금·적금 세후 (DepositSavingsCalc)");
{
  const calc = M.deposit.calcDepositSavings;
  check("예금 1,000만·연 3.2%·12개월 단리·일반과세 → 이자 32만, 세금 49,280원", () => {
    const r = calc("deposit", 1000, 12, 3.2, "simple", "general");
    eq(r.interest, 320000);
    eq(r.taxAmount, 49280);
    eq(r.netInterest, 270720);
    eq(r.netTotal, 10270720);
  });
  check("적금 월 1,000만·연 3.2%·12개월 단리 → 이자 208만원", () => {
    const r = calc("savings", 1000, 12, 3.2, "simple", "general");
    eq(r.totalPrincipal, 120000000);
    approx(r.interest, 2080000, 0.01);
    approx(r.taxAmount, 320320, 0.01);
  });
  check("세금우대 9.9% / 비과세 0% / 경계 0개월", () => {
    const pref = calc("deposit", 1000, 12, 3.2, "simple", "preferred");
    eq(pref.taxAmount, 31680);
    const exempt = calc("deposit", 1000, 12, 3.2, "simple", "exempt");
    eq(exempt.taxAmount, 0);
    const zero = calc("deposit", 1000, 0, 3.2, "simple", "general");
    eq(zero.interest, 0);
    eq(zero.netTotal, zero.totalPrincipal);
  });
  check("예금 월복리 12개월 ≈ 원금×(1+i)^12", () => {
    const r = calc("deposit", 1000, 12, 3.2, "monthly", "exempt");
    const i = 3.2 / 100 / 12;
    approx(r.interest, 10000000 * (Math.pow(1 + i, 12) - 1), 0.01);
  });
}

/* ------------------------------------------------------------------ */
/* 6. 대출 상환 (LoanRepayCalc)                                         */
/* ------------------------------------------------------------------ */
section("대출 원리금 상환 (LoanRepayCalc)");
{
  const { schedule } = M.loan;
  check("3억·4.5%·30년 원리금균등 — 월 약 1,520,056원·총이자 약 2억 4,722만원", () => {
    const r = schedule(300000000, 4.5, 360, 0, "equal");
    const i = 0.045 / 12;
    const pmt = (300000000 * i) / (1 - Math.pow(1 + i, -360));
    approx(r.first, pmt, 0.01);
    approx(r.first, 1520055.93, 0.01);
    approx(r.totalInterest, 247220134.61, 1);
    approx(r.rows[359].balance, 0, 0.01);
  });
  check("원금균등 — 원금 합계 = 대출금, 원금 3억·월 원금 833,333원", () => {
    const r = schedule(300000000, 4.5, 360, 0, "principal");
    const principalSum = r.rows.reduce((n, row) => n + row.principal, 0);
    approx(principalSum, 300000000, 1);
    approx(r.first, 300000000 / 360 + 300000000 * (0.045 / 12), 0.01);
    eq(r.last < r.first, true);
  });
  check("만기일시 — 거치와 같은 이자, 마지막 달에 원금 전액", () => {
    const r = schedule(300000000, 4.5, 360, 0, "bullet");
    approx(r.rows[359].principal, 300000000, 0.01);
    approx(r.totalInterest, 300000000 * (0.045 / 12) * 360, 0.01);
  });
  check("2년 거치(24개월) — 거치 중에는 이자만, 원금 0", () => {
    const r = schedule(300000000, 4.5, 360, 24, "equal");
    approx(r.rows[0].principal, 0, 1e-6);
    approx(r.rows[0].payment, 300000000 * (0.045 / 12), 0.01);
    assert(r.rows[24].principal > 0, "거치 후 원금 상환");
  });
  check("금리 0% — 원금 ÷ 개월수, 총이자 0", () => {
    const r = schedule(12000000, 0, 12, 0, "equal");
    approx(r.first, 1000000, 0.001);
    approx(r.totalInterest, 0, 1e-6);
  });
}

/* ------------------------------------------------------------------ */
/* 7. 퇴직금 (SeverancePayCalc)                                         */
/* ------------------------------------------------------------------ */
section("퇴직금 (SeverancePayCalc)");
{
  const calc = M.severance.calcSeverancePay;
  check("2021-01-01 입사·2026-11-21 퇴사, 월 400만·상여 800만 → 통상임금이 커 퇴직금 27,069,017.5원", () => {
    const r = calc("2021-01-01", "2026-11-21", 400, 800, 0);
    eq(r.error, null);
    eq(r.serviceDays, 2151);
    eq(r.periodDays, 92);
    eq(r.wageTotal, 14000000);
    eq(r.appliedBasis, "통상임금");
    approx(r.severance, 27069017.5, 0.01);
  });
  check("1년 미만(2026-01-01~2026-12-01) → 퇴직금 0", () => {
    const r = calc("2026-01-01", "2026-12-01", 400, 0, 0);
    eq(r.eligible, false);
    eq(r.severance, 0);
  });
  check("퇴사일이 입사일보다 빠르면 오류 메시지", () => {
    const r = calc("2025-05-01", "2024-05-01", 400, 0, 0);
    assert(typeof r.error === "string" && r.error.length > 0, "오류 반환");
  });
}

/* ------------------------------------------------------------------ */
/* 8. 배당·이자 소득세 (DividendTaxCalc)                                */
/* ------------------------------------------------------------------ */
section("배당·이자 소득세 (DividendTaxCalc)");
{
  const calc = M.dividend.calcDividendTax;
  check("이자 500·국내배당 800·해외배당 300, 해외 15% → 원천징수 2,452,000원, 2,000만 이하 추가세 0", () => {
    const r = calc(500, 800, 300, 15, "24");
    eq(r.total, 1600);
    eq(r.domesticTax, 2002000);
    eq(r.foreignTax, 450000);
    eq(r.withheld, 2452000);
    eq(r.over, 0);
    eq(r.extraTax, 0);
  });
  check("2,000만 초과(2,500만)·한계세율 24% → 초과 500만에 11% = 550,000원", () => {
    const r = calc(1200, 1000, 300, 15, "24");
    eq(r.over, 500);
    approx(r.extraRate, 11, 1e-9);
    eq(r.extraTax, 550000);
  });
  check("한계세율 15% → 16.5% − 15.4% = 1.1%p, 추가세 55,000원", () => {
    const r = calc(1200, 1000, 300, 15, "15");
    approx(r.extraRate, 1.1, 1e-9);
    eq(r.extraTax, 55000);
  });
}

/* ------------------------------------------------------------------ */
/* 9. 주택 취득세 (AcquisitionTaxCalc)                                  */
/* ------------------------------------------------------------------ */
section("주택 취득세 (AcquisitionTaxCalc)");
{
  const calc = M.acquisition.calcAcquisitionTax;
  check("6억 이하 1% — 6억: 취득세 600만·교육세 60만·합계 660만", () => {
    const r = calc(60000, 1, "yes", "no", "no");
    eq(r.rate, 0.01);
    eq(r.acqTax, 6000000);
    eq(r.eduTax, 600000);
    eq(r.total, 6600000);
  });
  check("6억~9억 누진 — 8억: 2.3333%, 취득세 18,666,400원", () => {
    const r = calc(80000, 1, "yes", "no", "no");
    approx(r.rate, 0.023333, 1e-6);
    eq(r.acqTax, 18666400);
    eq(r.eduTax, 1866640);
  });
  check("9억 경계·9억 초과 3% — 9억 2,700만·12억 3,600만", () => {
    approx(calc(90000, 1, "yes", "no", "no").rate, 0.03, 1e-9);
    eq(calc(90000, 1, "yes", "no", "no").acqTax, 27000000);
    eq(calc(120000, 1, "yes", "no", "no").acqTax, 36000000);
  });
  check("조정 2주택 8% 중과·85㎡ 초과 농특세 0.6% — 8억: 6,400만 + 320만 + 480만", () => {
    const r = calc(80000, 2, "yes", "yes", "no");
    eq(r.rate, 0.08);
    eq(r.acqTax, 64000000);
    eq(r.eduTax, 3200000);
    eq(r.farmTax, 4800000);
    eq(r.total, 72000000);
  });
  check("생애최초 12억 이하 200만원 감면 / 12억 초과 감면 없음", () => {
    const ok = calc(80000, 1, "yes", "no", "yes");
    eq(ok.eligible, true);
    eq(ok.relief, 2000000);
    const over = calc(130000, 1, "yes", "no", "yes");
    eq(over.eligible, false);
    eq(over.relief, 0);
  });
  check("0원 → 0", () => {
    eq(calc(0, 1, "yes", "no", "no").total, 0);
  });
}

/* ------------------------------------------------------------------ */
/* 10. 부동산 중개보수 (BrokerageFeeCalc)                               */
/* ------------------------------------------------------------------ */
section("부동산 중개보수 (BrokerageFeeCalc)");
{
  const calc = M.brokerage.calcBrokerageFee;
  check("주택 매매 5억 — 0.4% = 200만원, 부가세 10% 20만원, 합계 220만원", () => {
    const r = calc("sale", "house", 50000, 0, 0, "general");
    eq(r.baseWon, 500000000);
    eq(r.rate, 0.004);
    eq(r.fee, 2000000);
    eq(r.vatAmount, 200000);
    eq(r.total, 2200000);
  });
  check("주택 매매 1억 9,000만 — 0.5%(한도 80만원) 95만원이 한도에서 잘림", () => {
    const r = calc("sale", "house", 19000, 0, 0, "none");
    approx(r.raw, 950000, 1e-6);
    eq(r.cap, 800000);
    eq(r.fee, 800000);
    eq(r.capApplied, true);
  });
  check("경계: 매매 정확히 2억 → 0.4% 구간(80만원), 4,900만 → 0.6%가 한도 25만원에서 잘림", () => {
    const at2 = calc("sale", "house", 20000, 0, 0, "none");
    eq(at2.rate, 0.004);
    eq(at2.fee, 800000);
    eq(at2.capApplied, false);
    const under = calc("sale", "house", 4900, 0, 0, "none");
    eq(under.rate, 0.006);
    approx(under.raw, 294000, 1e-6);
    eq(under.fee, 250000);
    eq(under.capApplied, true);
  });
  check("주택 임대차 1억·월세 60만 — 환산 1억 6,000만원, 0.3% = 480,000원", () => {
    const r = calc("lease", "house", 0, 10000, 60, "general");
    eq(r.baseWon, 160000000);
    eq(r.converted, "보증금 + 월세×100");
    eq(r.rate, 0.003);
    eq(r.fee, 480000);
    eq(r.total, 528000);
  });
  check("소액 임대차(보증금 1,000만·월세 30만): 환산보증금 3,100만원(×70)", () => {
    const r = calc("lease", "house", 0, 1000, 30, "none");
    eq(r.baseWon, 31000000);
    eq(r.rate, 0.005);
    eq(r.fee, 155000);
  });
}

/* ------------------------------------------------------------------ */
/* 11. 전세·월세 비교 (RentJeonseCalc)                                   */
/* ------------------------------------------------------------------ */
section("전세·월세 주거비 비교 (RentJeonseCalc)");
{
  const calc = M.rent.calcRentJeonse;
  check("전세 3억·월세 보증금 3,000·월세 60 → 전환율 2.67%, 월세가 유리", () => {
    const r = calc(30000, 3000, 60, 3.5, 80, 5, 3, "include", 2.5);
    eq(r.gap, 27000);
    approx(r.conversion, 2.6666667, 1e-6);
    eq(r.equivalentJeonse, 17400);
    eq(r.loanAmount, 24000);
    eq(r.equity, 6000);
    eq(r.jeonseCost, 1020);
    eq(r.rentCost, 810);
    eq(r.diff, -210);
    eq(r.cheaper, "월세");
    eq(r.breakEvenRent, 77.5);
    eq(r.legalCap, 4.5);
  });
  check("기회비용 제외 — jeonseCost = 대출이자 840만, rentCost = 720만", () => {
    const r = calc(30000, 3000, 60, 3.5, 80, 5, 3, "exclude", 2.5);
    eq(r.jeonseCost, 840);
    eq(r.rentCost, 720);
    eq(r.diff, -120);
  });
  check("월세보증금이 전세보증금보다 크면 invalid, 0으로 나누지 않는다", () => {
    const r = calc(20000, 25000, 50, 3.5, 80, 5, 3, "include", 2.5);
    eq(r.invalid, true);
    eq(r.gap, 0);
    eq(r.conversion, 0);
    assert(Number.isFinite(r.equivalentJeonse), "equivalentJeonse finite");
  });
  check("기준금리 2.5% → 전환율 상한 4.5%, 기준금리 9% → 10% 상한", () => {
    eq(calc(30000, 3000, 60, 3.5, 80, 5, 3, "include", 2.5).legalCap, 4.5);
    eq(calc(30000, 3000, 60, 3.5, 80, 5, 3, "include", 9).legalCap, 10);
  });
}

/* ------------------------------------------------------------------ */
/* 12. 해외주식 양도세 (OverseasStockTaxCalc)                            */
/* ------------------------------------------------------------------ */
section("해외주식 양도세 (OverseasStockTaxCalc)");
{
  const calc = M.overseas.calcOverseasStockTax;
  check("이익 1,200·손실 300 → 순 900만, 기본공제 250만, 과세 650만, 세금 1,430,000원", () => {
    const r = calc(1200, 300, 0);
    eq(r.net, 9000000);
    eq(r.deductionUsed, 2500000);
    eq(r.taxable, 6500000);
    eq(r.tax.income, 1300000);
    eq(r.tax.local, 130000);
    eq(r.tax.total, 1430000);
    eq(r.saving, 660000);
  });
  check("손실이 이익보다 커도 과세 0·세금 0(음수 없음)", () => {
    const r = calc(200, 500, 0);
    eq(r.net, -3000000);
    eq(r.taxable, 0);
    eq(r.tax.total, 0);
    eq(r.remainingDeduction, 2500000);
  });
  check("250만원 이하 차익 → 세금 0", () => {
    const r = calc(250, 0, 0);
    eq(r.taxable, 0);
    eq(r.tax.total, 0);
    eq(r.deductionUsed, 2500000);
  });
}

/* ------------------------------------------------------------------ */
/* 13. 건보료 직장 vs 지역 (HealthPremiumCompare)                        */
/* ------------------------------------------------------------------ */
section("건보료 직장 vs 지역 (HealthPremiumCompare)");
{
  const calc = M.health.calcHealthPremium;
  check("월보수 500만 — 직장인 부담: 건보 179,750 + 장기요양 23,619.15 = 203,369.15원", () => {
    const r = calc(5000000, 3600, 1200, 45000);
    eq(r.workHealth, 359500);
    eq(r.workSelf, 179750);
    approx(r.workLtc, 23619.15, 0.01);
    approx(r.workTotal, 203369.15, 0.01);
    eq(r.incomeMonth, 3500000);
    approx(r.incomePart, 251650, 0.01);
    eq(r.ps.score, 731);
    approx(r.propertyPart, 154606.5, 0.01);
    approx(r.regionTotal, 459638.6041, 0.01);
    eq(r.diff > 0, true);
  });
  check("재산 1억 이하 → 재산점수 0(공제), 1억 초과분부터 등급", () => {
    eq(M.health.propertyScore(100000000).score, 0);
    eq(M.health.propertyScore(50000000).score, 0);
    eq(M.health.propertyScore(100000000 + 4500000).score, 22); // 450만원 이하 1등급 22점
    eq(M.health.propertyScore(100000000 + 4500001).score, 44);
  });
  check("임의계속가입 = 퇴직 전 보험료 100% 부담(건보+장기요양)", () => {
    const r = calc(5000000, 3600, 1200, 45000);
    approx(r.optional, 359500 + 359500 * 0.1314, 0.01);
  });
}

/* ------------------------------------------------------------------ */
/* 14. 주휴수당·시급 (HourlyWageCalc)                                    */
/* ------------------------------------------------------------------ */
section("주휴수당 포함 월급 (HourlyWageCalc)");
{
  const calc = M.hourly.calcHourlyWage;
  check("최저시급 10,320원·8시간·5일 — 주휴 8시간, 월 209시간, 월급 2,156,880원", () => {
    const r = calc(10320, 8, 5, "full");
    eq(r.weekHours, 40);
    eq(r.eligible, true);
    eq(r.holidayHours, 8);
    eq(r.monthHours, 209);
    eq(r.monthly, 2156880);
    eq(r.annual, 25882560);
    eq(r.belowMinimum, false);
  });
  check("주 15시간 미만 → 주휴수당 없음", () => {
    const under = calc(10320, 2.8, 5, "full");
    eq(under.weekHours, 14);
    eq(under.eligible, false);
    eq(under.holidayHours, 0);
    const at = calc(10320, 3, 5, "full");
    eq(at.eligible, true);
  });
  check("최저임금 미만 — 10,000원 → belowMinimum true, 차액 안내", () => {
    const r = calc(10000, 8, 5, "full");
    eq(r.belowMinimum, true);
    eq(r.minimumGap, 320 * 209);
  });
}

/* ------------------------------------------------------------------ */
/* 15. 연차 (AnnualLeaveCalc)                                          */
/* ------------------------------------------------------------------ */
section("연차 일수·수당 (AnnualLeaveCalc)");
{
  const calc = M.annual.calcAnnualLeave;
  check("2021-01-01 입사·2026-12-16 기준 — 5년차 17일, 미사용 17일 수당", () => {
    const r = calc("2021-01-01", "2026-12-16", 3000000, 0, 40);
    eq(r.years, 5);
    eq(r.baseDays, 17);
    eq(r.days, 17);
    eq(r.unused, 17);
    approx(r.pay, 17 * (3000000 / 209) * 8, 0.01);
  });
  check("1년 미만 — 월 1일씩 최대 11일", () => {
    const r = calc("2026-01-16", "2026-12-16", 3000000, 0, 40);
    eq(r.years, 0);
    eq(r.baseDays, 11);
  });
  check("1년차 15일·3년차 16일·25일 상한", () => {
    eq(calc("2025-12-16", "2026-12-16", 3000000, 0, 40).baseDays, 15);
    eq(calc("2023-12-16", "2026-12-16", 3000000, 0, 40).baseDays, 16);
    assert(calc("2000-01-01", "2026-12-16", 3000000, 0, 40).baseDays === 25, "25일 상한");
  });
  check("주 20시간 근무 → 비례 삭감(0.5) · 퇴사일이 입사일보다 앞서면 null", () => {
    approx(calc("2021-01-01", "2026-12-16", 3000000, 0, 20).days, 8.5, 0.01);
    eq(calc("2026-06-01", "2026-01-01", 3000000, 0, 40), null);
  });
}

/* ------------------------------------------------------------------ */
/* 16. 실업급여 (UnemploymentCalc)                                      */
/* ------------------------------------------------------------------ */
section("실업급여(구직급여) (UnemploymentCalc)");
{
  const calc = M.unemployment.calcUnemployment;
  check("월 300만·40세·5년·8시간 — 하한 66,048원, 210일, 총 13,870,080원", () => {
    const r = calc(3000000, 40, 5, 8, "no");
    eq(r.lower, 66048);
    eq(r.upper, 68100);
    eq(r.daily, 66048);
    eq(r.isLower, true);
    eq(r.days, 210);
    eq(r.total, 13870080);
  });
  check("월 500만 — 상한 68,100원, 50세 이상은 240일", () => {
    const r = calc(5000000, 55, 5, 8, "no");
    eq(r.daily, 68100);
    eq(r.baseDay, 113500);
    eq(r.over50, true);
    eq(r.days, 240);
    eq(r.total, 68100 * 240);
    /* 하루 7시간이면 상한이 시간 비례(68,100×7/8=59,587원)로 내려가 60% 금액이 상한에 걸린다 */
    const partTime = calc(60000000, 55, 5, 7, "no");
    eq(partTime.upper, Math.floor(68100 * (7 / 8)));
    eq(partTime.isUpper, true);
    eq(partTime.daily, partTime.upper);
  });
  check("장애인은 나이와 무관하게 50세 이상 구간", () => {
    const r = calc(3000000, 30, 5, 8, "yes");
    eq(r.over50, true);
    eq(r.days, 240);
  });
}

/* ------------------------------------------------------------------ */
/* 17. 청약 가점 (SubscriptionScoreCalc)                                */
/* ------------------------------------------------------------------ */
section("청약 가점 (SubscriptionScoreCalc)");
{
  const calc = M.subscription.calcSubscriptionScore;
  check("무주택 5년·부양 3명·통장 5년·배우자 있음 → 41점", () => {
    const r = calc(5, "no", 3, 5, 1);
    eq(r.noHouseScore, 12);
    eq(r.depScore, 20);
    eq(r.ownAccount, 7);
    eq(r.spouseAdd, 2);
    eq(r.accountScore, 9);
    eq(r.total, 41);
  });
  check("유주택 무주택 점수 0 · 무주택 0년 2점 · 15년 이상 32점 상한", () => {
    eq(calc(5, "yes", 3, 5, 1).noHouseScore, 0);
    eq(calc(0, "no", 0, 0, 0).noHouseScore, 2);
    eq(calc(20, "no", 0, 0, 0).noHouseScore, 32);
  });
  check("부양가족 35점 상한·통장 17점 상한·배우자 3점 상한", () => {
    eq(calc(0, "no", 10, 0, 0).depScore, 35);
    eq(calc(0, "no", 0, 30, 0).accountScore, 17);
    eq(calc(0, "no", 0, 30, 5).spouseAdd, 3);
  });
}

/* ------------------------------------------------------------------ */
/* 18. 출생연도별 국민연금 나이 (KoreanAgePension)                        */
/* ------------------------------------------------------------------ */
section("출생연도별 연금 나이 (KoreanAgePension)");
{
  const calc = M.koreanage.calcKoreanAgePension;
  const base = { y: 2026, m: 12, d: 16 };
  check("1990년생 — 지급 개시 65세, 2055-08-23, 조기 55세 2045-08-23", () => {
    const r = calc({ y: 1990, m: 8, d: 23 }, base, "0");
    eq(r.start.age, 65);
    eq(r.pensionDate.y, 2055);
    eq(r.pensionDate.m, 8);
    eq(r.pensionDate.d, 23);
    eq(r.earlyStart.y, 2050);
    eq(r.reduction, 0);
  });
  check("5년 조기 수령 — 감액률 30%(연 6%), 적용일 5년 앞당김", () => {
    const r = calc({ y: 1990, m: 8, d: 23 }, base, "5");
    eq(r.reduction, 30);
    eq(r.appliedDate.y, 2050);
  });
  check("출생일 없음 → null", () => {
    eq(calc(null, base, "0"), null);
  });
}

/* ------------------------------------------------------------------ */
/* 19. 프리랜서 3.3% (FreelancerTaxCalc)                                 */
/* ------------------------------------------------------------------ */
section("프리랜서 3.3% (FreelancerTaxCalc)");
{
  const { fromGross, toGross } = M.freelancer;
  check("세전 3,000,000원 → 소득세 90,000·지방세 9,000·실수령 2,901,000원", () => {
    const r = fromGross(3000000);
    eq(r.incomeTax, 90000);
    eq(r.localTax, 9000);
    eq(r.net, 2901000);
  });
  check("소액부징수 — 원천징수 소득세 1,000원 미만이면 0 (세전 33,333원)", () => {
    eq(fromGross(33333).incomeTax, 0);
    eq(fromGross(33333).localTax, 0);
    eq(fromGross(33334).incomeTax, 1000);
  });
  check("세후 2,901,000원 역산 → 실수령이 정확히 맞는 세전(2,999,998~3,000,000원)", () => {
    const r = toGross(2901000);
    eq(r.net, 2901000);
    assert(r.gross >= 2999998 && r.gross <= 3000000, `gross ${r.gross}`);
  });
  check("0원 → 0", () => {
    eq(fromGross(0).net, 0);
  });
}

/* ------------------------------------------------------------------ */
/* 20. 부가세·마진·할인 (VatMarginCalc)                                  */
/* ------------------------------------------------------------------ */
section("부가세·마진·할인 (VatMarginCalc)");
{
  const { calcVat, calcMargin, calcDiscount } = M.vat;
  check("공급가 1,000,000원 → 부가세 100,000원·합계 1,100,000원", () => {
    const r = calcVat(1000000, "supply");
    eq(r.supply, 1000000);
    eq(r.tax, 100000);
    eq(r.total, 1100000);
  });
  check("합계 1,100,000원 → 공급가 1,000,000원 분리", () => {
    const r = calcVat(1100000, "total");
    eq(r.supply, 1000000);
    eq(r.tax, 100000);
  });
  check("매입 7만·판매 10만(부가세 포함) → 매출이익 27,273원·낼 부가세 2,727원", () => {
    const r = calcMargin(70000, 100000, "included");
    eq(r.buySupply, 63636);
    eq(r.sellSupply, 90909);
    eq(r.profit, 27273);
    eq(r.vatPayable, 2727);
  });
  check("부가세 별도 7만/10만 → 이익 30,000·낼 부가세 3,000원", () => {
    const r = calcMargin(70000, 100000, "excluded");
    eq(r.profit, 30000);
    eq(r.vatPayable, 3000);
  });
  check("정가 5만·10%+5% 중복할인 → 최종 42,750원·총 할인율 14.5%", () => {
    const r = calcDiscount(50000, 10, 5);
    eq(r.afterFirst, 45000);
    eq(r.finalPrice, 42750);
    eq(r.saved, 7250);
    approx(r.totalRate, 14.5, 1e-9);
  });
}

/* ------------------------------------------------------------------ */
/* 21. 금융 공통 함수 (finance.ts) — 은퇴·복리                          */
/* ------------------------------------------------------------------ */
section("은퇴·복리 계산 (lib/finance)");
{
  const F = M.finance;
  check("거치식 미래가치 1억·5%·10년 = 1억 6,288만", () => {
    approx(F.futureValue(100, 0.05, 10), 100 * Math.pow(1.05, 10), 1e-9);
  });
  check("적립식 미래가치 — r=0이면 월납입×개월", () => {
    eq(F.futureValueOfDeposits(100, 0, 12), 1200);
    eq(F.futureValueOfDeposits(100, 0.04, 0), 0);
  });
  check("은퇴 예시(45세→65세, 국민 120·DC 8,000·개인 5,000·월 50) — 오늘 가치 월 269.23만원", () => {
    const r = F.retirementProjection(F.RETIREMENT_EXAMPLE);
    approx(r.real.total, 269.234, 0.01);
    approx(r.nominal.total, 441.17, 0.5);
    approx(r.gap, 19.234, 0.05);
    assert(r.real.total < r.nominal.total, "물가 반영");
  });
  check("복리 예시(원금 1,000·월 50·20년·5%·수수료 0.3%) — 원금 합계 13,000만원, 세후 평가액 20,731만원", () => {
    const r = F.compoundProjection(F.COMPOUND_EXAMPLE);
    eq(r.principal, 13000);
    approx(r.gross, 22138.4, 1);
    approx(r.net, 20731.1, 1);
    assert(r.net < r.gross && r.gross > r.principal, "세금·수수료 차감");
  });
  check("적립금 균등 인출 — 0 이하 입력은 0", () => {
    eq(F.annuityMonthly(0, 0.04, 12), 0);
    eq(F.annuityMonthly(1000, 0.04, 0), 0);
    assert(F.annuityMonthly(1000, 0.04, 120) > 0, "양수");
  });
}

/* ------------------------------------------------------------------ */
/* 22. 4대 계좌 세후 비교 (lib/account-tax)                             */
/* ------------------------------------------------------------------ */
section("4대 계좌 세후 비교 (lib/account-tax)");
{
  const A = M.account;
  const input = {
    principal: 5000, years: 10, ratePct: 5, asset: "global", payout: "pension",
    payoutYears: 10, age: "55", isaType: "general", distYieldPct: 2, creditOn: true, creditRatePct: 16.5,
  };
  check("5,000만·10년·5% — 평가액 8,144.47만원, 일반계좌 세금 = 수익×15.4%", () => {
    const r = A.compareAccounts(input);
    const general = r.rows.find((row) => row.key === "general");
    eq(r.rows.length, 4);
    approx(r.value, 8144.47, 0.1);
    approx(general.tax, r.gain * 0.154, 0.01);
    eq(general.rate, 0.154);
  });
  check("ISA 비과세 200만 초과분 9.9% — 일반형 세율 구조", () => {
    const r = A.compareAccounts(input);
    const isa = r.rows.find((row) => row.key === "isa");
    approx(isa.tax, Math.max(0, r.gain - 200) * 0.099, 0.01);
  });
  check("세액공제 끄기 → 연금계좌 credit 0, 켜기 → credit 양수", () => {
    const off = A.compareAccounts({ ...input, creditOn: false });
    const on = A.compareAccounts(input);
    eq(off.rows.find((row) => row.key === "pension").credit, 0);
    assert(on.rows.find((row) => row.key === "pension").credit > 0, "credit on");
  });
  check("0원·0년 방어 — NaN 없이 동작", () => {
    const r = A.compareAccounts({ ...input, principal: 0, years: 0 });
    assert(Number.isFinite(r.value) && r.rows.every((row) => Number.isFinite(row.net)), "finite");
  });
}

/* ------------------------------------------------------------------ */
/* 23. 연금 인출·세금 엔진 (pension-engine)                             */
/* ------------------------------------------------------------------ */
section("연금 인출·세금 (lib/pension-engine)");
{
  const E = M.pensionEngine;
  check("원천징수율 — 65세 5.5%, 70세 4.4%, 80세 3.3%, 종신계약 3.63%", () => {
    eq(E.withholdingRate(65).totalRate, 0.055);
    eq(E.withholdingRate(70).totalRate, 0.044);
    eq(E.withholdingRate(80).totalRate, 0.033);
    approx(E.withholdingRate(65, { lifelong: true }).totalRate, 0.033, 1e-6);
  });
  check("연금소득공제 — 350만 전액, 700만 490만, 1,400만 630만, 1,500만 640만, 상한 900만", () => {
    eq(E.pensionIncomeDeduction(3500000), 3500000);
    eq(E.pensionIncomeDeduction(7000000), 4900000);
    eq(E.pensionIncomeDeduction(14000000), 6300000);
    eq(E.pensionIncomeDeduction(15000000), 6400000);
    eq(E.pensionIncomeDeduction(100000000), 9000000);
  });
  check("종합소득세 — 과세표준 300만(6%) 18만, 세액공제 13만, 지방세 포함 55,000원", () => {
    const r = E.comprehensivePensionTax({ taxablePrivate: 10000000, age: 65 });
    eq(r.taxBase, 3000000);
    eq(r.calculated, 180000);
    eq(r.credit, 130000);
    eq(r.decided, 50000);
    eq(r.localTax, 5000);
    eq(r.totalTax, 55000);
  });
  check("1,500만 이하 사적연금 — 원천징수(2,475,000원)와 종합과세(55,000원)를 모두 비교", () => {
    const r = E.compareRoutes({ privatePension: 10000000, age: 65 });
    eq(r.threshold.status, "below");
    const w = r.options.find((o) => o.key === "withholding");
    const c = r.options.find((o) => o.key === "comprehensive");
    eq(w.tax, 247500);
    eq(c.tax, 55000);
    eq(r.winner, "comprehensive");
  });
  check("1,500만 초과(2,000만) — 종합과세와 16.5% 분리과세(3,300,000원) 비교", () => {
    const r = E.compareRoutes({ privatePension: 20000000, age: 65 });
    eq(r.threshold.status, "above");
    const sep = r.options.find((o) => o.key === "separate15");
    eq(sep.tax, 3300000);
    assert(r.options.some((o) => o.key === "comprehensive"), "종합과세 선택지");
    eq(r.winner, "comprehensive");
  });
  check("사적연금 0원 → 세금 0", () => {
    const r = E.compareRoutes({ privatePension: 0, age: 65 });
    eq(r.options.every((o) => o.tax === 0), true);
  });
}

/* ------------------------------------------------------------------ */
/* 24. 오늘의 시장 지표 상태·스파크라인 (today.ts, P0)                   */
/* ------------------------------------------------------------------ */
section("시장 지표 상태·기준일 (data/today)");
{
  const T = M.today;
  const num = (s) => Number(String(s).replace(/[^0-9.\-]/g, ""));
  check("모든 지표 스파크라인 끝값 = 화면 현재값 (코스피 5,039.69 포함)", () => {
    for (const ind of T.today.indicators) {
      if (!ind.series || ind.series.length === 0) continue;
      approx(ind.series[ind.series.length - 1], num(ind.value), Math.max(0.01, Math.abs(num(ind.value)) * 1e-6), ind.id);
    }
  });
  check("코스피·코스닥 스파크라인은 시장 데이터의 실제 최근 종가(12/16 끝값)", () => {
    const kospi = T.today.indicators.find((i) => i.id === "kospi");
    const kosdaq = T.today.indicators.find((i) => i.id === "kosdaq");
    eq(kospi.series.length, 11);
    approx(kospi.series[kospi.series.length - 2], 5010.04, 1e-9, "코스피 전일");
    approx(kospi.series[kospi.series.length - 1], 5039.69, 1e-9, "코스피 오늘");
    approx(kosdaq.series[kosdaq.series.length - 2], 740.52, 1e-9, "코스닥 전일");
    approx(kosdaq.series[kosdaq.series.length - 1], 732.52, 1e-9, "코스닥 오늘");
  });
  check("상태 — 코스피·코스닥·원/달러 최신, 미국 지표 최근 종가, 국고채 3·10년 지연, 기준금리 최근 결정", () => {
    const s = Object.fromEntries(T.today.indicators.map((i) => [i.id, i.status]));
    eq(s.kospi, "latest");
    eq(s.kosdaq, "latest");
    eq(s.usdkrw, "latest");
    eq(s.sp500, "close");
    eq(s.nasdaq, "close");
    eq(s.vix, "close");
    eq(s.us10y, "close");
    eq(s.ktb3y, "delayed");
    eq(s.ktb10y, "delayed");
    eq(s["base-rate"], "event");
  });
  check("국고채 3·10년 지연 일수 5일, 기준일 12. 11. 최종호가 / 전체 확인 12/16 17:00과 분리", () => {
    const ktb = T.today.indicators.find((i) => i.id === "ktb3y");
    eq(T.indicatorLagDays(ktb), 5);
    eq(ktb.asOfLabel, "12. 11. 최종호가");
    eq(T.today.asOf, "2026-12-16T17:00:00+09:00");
    eq(T.INDICATOR_STATUS_LABEL.delayed, "지연");
    eq(T.INDICATOR_STATUS_LABEL.checking, "확인 중");
  });
  check("상태 미지정 지표 — 실패 회차면 확인 중, 2일 이상 앞선 기준일이면 지연으로 판정", () => {
    const fake = { id: "x", name: "x", value: "1", change: "0", direction: "flat", asOf: "2026-12-16T15:30:00+09:00", asOfLabel: "x", source: "x", sourceUrl: "x" };
    eq(T.indicatorStatusOf(fake), "latest");
    eq(T.indicatorStatusOf({ ...fake, asOf: "2026-12-16T06:00:00+09:00" }), "close");
    eq(T.indicatorStatusOf({ ...fake, asOf: "2026-12-11T16:00:00+09:00" }), "delayed");
    eq(T.indicatorStatusOf(fake, { ...T.today, status: "failed" }), "checking");
  });
}

/* ------------------------------------------------------------------ */
/* 결과 출력                                                           */
/* ------------------------------------------------------------------ */
const pass = results.filter((r) => r.pass).length;
const fail = results.length - pass;
const sections = [...new Set(results.map((r) => r.section))];

let lastSection = "";
for (const r of results) {
  if (r.section !== lastSection) {
    console.log(`\n■ ${r.section}`);
    lastSection = r.section;
  }
  console.log(`  ${r.pass ? "PASS" : "FAIL"} ${r.name}${r.detail && !r.pass ? `  — ${r.detail}` : ""}`);
}
console.log(`\n${"=".repeat(64)}`);
console.log(`금융 계산기 검산: ${pass}/${results.length} PASS · ${fail} FAIL · ${sections.length}개 영역`);
console.log("=".repeat(64));

fs.mkdirSync(REPORT_DIR, { recursive: true });
const report = {
  generatedAt: new Date().toISOString(),
  total: results.length,
  pass,
  fail,
  sections: sections.length,
  results,
};
fs.writeFileSync(path.join(REPORT_DIR, "calculator-tests.json"), JSON.stringify(report, null, 2));
console.log(`리포트: ${path.relative(ROOT, path.join(REPORT_DIR, "calculator-tests.json"))}`);
if (fail > 0) process.exit(1);
