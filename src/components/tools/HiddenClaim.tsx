import { useMemo, useState } from "react";
import { site, withBase } from "@/config/site";
import {
  GENERATIONS,
  GRADE_LABEL,
  computeHiddenClaim,
  taxYears,
  type GenerationId,
} from "@/lib/hidden-claim/engine";
import {
  Note,
  RunnerShell,
  SaveResultCard,
  StickySummary,
  Toggle,
  formatKrw,
  formatMan,
} from "./ui";

/**
 * 숨은 보험금(미청구 실손) 계산기 — 2026-12-04.
 *
 * 3개년 연말정산 의료비에서 (1) 실손이 보장하지 않는 항목과 (2) 이미 받은 보험금을 빼
 * 아직 보전받지 않은 의료비를 센다. 산식은 `@/lib/hidden-claim/engine` 하나만 쓴다.
 *
 * 화면 원칙
 *  · 결과는 판정이 아니라 확인할 금액이다. 등급(높음·보통·낮음)은 금액 구간일 뿐이고,
 *    지급 여부는 약관·기청구 이력·영수증이 정한다는 문장을 결과 카드 안에 고정한다.
 *  · 입력값은 이 브라우저 탭 안에서만 계산한다 — 저장·전송하지 않는다.
 *  · 금액 입력은 만 원 단위, 계산은 원 단위(엔진).
 */

const BASE_YEAR = Number(site.baseDate.slice(0, 4)) || 2026;
const YEARS = taxYears(BASE_YEAR);
const OLDEST = YEARS[0];

const man = (v: number) => Math.round(v * 10000);
/** 결과 금액 — 1만원 미만은 원 단위로, 0은 0원으로 적는다 */
const wonLabel = (v: number) => {
  if (v <= 0) return "0원";
  return v < 10000 ? formatKrw(v) : formatMan(Math.round(v / 10000));
};

function parseMan(text: string): number {
  const n = Number(text.replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function NumberField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label htmlFor={id} className="block py-2">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[13.5px] font-semibold text-ink">{label}</span>
        {hint && <span className="text-[11.5px] text-ink-faint">{hint}</span>}
      </span>
      <span className="mt-1.5 flex items-center gap-1.5">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value === 0 ? "" : value.toLocaleString("ko-KR")}
          placeholder="0"
          onChange={(e) => onChange(parseMan(e.target.value))}
          className="min-h-[44px] w-full rounded-xl border border-line bg-white px-3 text-right text-[15px] font-semibold tabular-nums text-ink"
        />
        <span className="shrink-0 text-[12.5px] text-ink-muted">만원</span>
      </span>
    </label>
  );
}

const GRADE_TONE: Record<string, string> = {
  high: "border-[#b1637a]/40 bg-[#b1637a]/10 text-[#8a4257]",
  mid: "border-[#b98a2e]/40 bg-[#b98a2e]/10 text-[#7a5c17]",
  low: "border-line bg-paper-deep text-ink-muted",
  none: "border-line bg-paper-deep text-ink-muted",
};

const GRADE_SENTENCE: Record<string, string> = {
  high: "청구 대상 의료비 가운데 보전받지 않은 몫이 큽니다. 병원별 영수증과 청구 이력을 맞춰 보세요.",
  mid: "확인해 볼 만한 금액입니다. 남은 금액이 큰 해부터 영수증을 모아 보세요.",
  low: "남은 금액이 크지 않습니다. 비급여 지출이 많았던 해가 있다면 그 해만 따로 확인해 보세요.",
  none: "국세청 의료비를 넣으면 계산됩니다.",
};

const pct = (v: number) => `${(Math.round(v * 1000) / 10).toFixed(1).replace(/\.0$/, "")}%`;

export default function HiddenClaim({ compact = false }: { compact?: boolean }) {
  const [generation, setGeneration] = useState<GenerationId>("g4");
  const [mode, setMode] = useState<"total" | "yearly">("total");
  const [total, setTotal] = useState(600);
  const [yearly, setYearly] = useState<number[]>([120, 220, 260]);
  const [glassesMode, setGlassesMode] = useState<"none" | "auto" | "manual">("auto");
  const [glassesManual, setGlassesManual] = useState(150);
  const [visits, setVisits] = useState(36);
  const [received, setReceived] = useState(200);
  const [reflect, setReflect] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "done" | "failed">("idle");

  const calc = useMemo(
    () =>
      computeHiddenClaim(
        {
          generation,
          mode,
          total: man(total),
          yearly: yearly.map(man),
          glassesMode,
          glassesManual: man(glassesManual),
          visits,
          received: man(received),
          reflectReceived: reflect,
        },
        { years: YEARS, currentYear: BASE_YEAR },
      ),
    [generation, mode, total, yearly, glassesMode, glassesManual, visits, received, reflect],
  );

  const gen = calc.generation;
  const rateLabel = pct(calc.selfRate);
  const empty = calc.medical <= 0;
  const ratioText = calc.ratio === null ? "—" : pct(calc.ratio);
  const sideLabel = calc.grade === "none" ? "확인 전" : `가능성 ${GRADE_LABEL[calc.grade]}`;
  const yearText =
    mode === "yearly"
      ? YEARS.map((y) => `${y}년`).join(" · ")
      : `최근 3개년(${YEARS[0]}~${YEARS[YEARS.length - 1]})`;

  const summary = [
    "숨은 보험금 계산 결과",
    `국세청 의료비 ${yearText} · ${wonLabel(calc.medical)}`,
    `제외·자기부담 공제 ${wonLabel(calc.excluded)} (안경 ${wonLabel(calc.glasses)} · 소액 미달 ${wonLabel(calc.small)}${calc.selfPayOnPayout > 0 ? ` · 받은 보험금의 자기부담 ${wonLabel(calc.selfPayOnPayout)}` : ""})`,
    `기수령 실손보험금 ${wonLabel(calc.received)}${calc.reflected ? " (연말정산에 반영됨)" : ""}`,
    `미청구 가능성 금액 ${wonLabel(calc.unclaimed)} (${sideLabel})`,
    `실손 수령 비율 ${ratioText} · 실손 세대 ${gen.short}`,
    "지급이 확정된 금액이 아닌 참고용 추정치입니다. 약관·기청구 여부·영수증을 확인한 뒤 청구를 검토하세요.",
    `기준일 ${site.baseDateLabel} · buffetkimz 계산 도구`,
  ].join("\n");

  async function copySummary() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(summary);
      setCopyState("done");
    } catch {
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("idle"), 2600);
  }

  return (
    <RunnerShell
      title="숨은 보험금 계산"
      subtitle={`연말정산 3개년 의료비로 아직 보전받지 않은 실손을 셉니다. ${yearText} 자료가 기준입니다.`}
      example="의료비 600만원 · 안경 150만원(자동) · 통원·약국 36건 · 받은 보험금 200만원(가상)으로 시작합니다."
    >
      <div data-hidden-claim="runner">
        {/* ── 1. 세대 ─────────────────────────────────────────── */}
        <fieldset className="py-1">
          <legend className="text-[13.5px] font-semibold text-ink">내 실손 세대</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {GENERATIONS.map((g) => {
              const active = g.id === generation;
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setGeneration(g.id)}
                  className={
                    "min-h-[44px] rounded-full px-3.5 text-[12.5px] font-semibold transition-colors " +
                    (active
                      ? "bg-brand text-white shadow-[0_6px_16px_-12px_rgba(15,53,80,0.9)]"
                      : "border border-line bg-white text-ink-soft hover:border-brand/40 hover:text-brand")
                  }
                >
                  {g.short}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">
            증권의 최초 가입일이 {gen.purchase}에 해당하면 {gen.label}입니다. {gen.note}
          </p>
        </fieldset>

        {/* ── 2. 의료비 ───────────────────────────────────────── */}
        <div className="mt-5 rounded-xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[13.5px] font-bold text-ink">국세청 연말정산 의료비</p>
            <div className="flex gap-1.5">
              {(
                [
                  { id: "total", label: "3개년 합계" },
                  { id: "yearly", label: "연도별 입력" },
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={mode === o.id}
                  onClick={() => setMode(o.id)}
                  className={
                    "min-h-[44px] rounded-full px-3 text-[12.5px] font-semibold transition-colors " +
                    (mode === o.id
                      ? "bg-brand text-white"
                      : "border border-line bg-white text-ink-soft hover:border-brand/40 hover:text-brand")
                  }
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {mode === "total" ? (
            <div className="mt-2 md:max-w-[380px]">
              <NumberField
                id="hc-total"
                label="3년 의료비 합계"
                hint={`${YEARS[0]}~${YEARS[YEARS.length - 1]}`}
                value={total}
                onChange={setTotal}
              />
            </div>
          ) : (
            <div className="mt-1 grid gap-1 sm:grid-cols-3 sm:gap-x-4">
              {YEARS.map((y, i) => (
                <NumberField
                  key={y}
                  id={`hc-year-${y}`}
                  label={`${y}년 의료비`}
                  value={yearly[i]}
                  onChange={(v) => setYearly((prev) => prev.map((old, j) => (j === i ? v : old)))}
                />
              ))}
            </div>
          )}

          <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">
            국세청 연말정산 간소화 자료의 의료비 지출 총액입니다. 근로자 본인과 부양가족 의료비가 함께 들어
            있으니, 식구가 여럿이면 계약자별로 나눠 볼 때 금액이 달라집니다.
          </p>
        </div>

        {/* ── 3. 제외 항목 ────────────────────────────────────── */}
        <div className="mt-3 rounded-xl border border-line bg-white p-4">
          <p className="text-[13.5px] font-bold text-ink">실손이 보장하지 않는 항목</p>

          <div className="mt-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[13px] font-semibold text-ink">안경·콘택트렌즈</p>
              <div className="flex gap-1.5">
                {(
                  [
                    { id: "none", label: "없음" },
                    { id: "auto", label: "자동" },
                    { id: "manual", label: "직접 입력" },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={glassesMode === o.id}
                    onClick={() => setGlassesMode(o.id)}
                    className={
                      "min-h-[44px] rounded-full px-3 text-[12px] font-semibold transition-colors " +
                      (glassesMode === o.id
                        ? "bg-brand text-white"
                        : "border border-line bg-white text-ink-soft hover:border-brand/40 hover:text-brand")
                    }
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            {glassesMode === "manual" && (
              <div className="mt-1 grid gap-1 sm:grid-cols-2 sm:gap-x-4">
                <NumberField
                  id="hc-glasses"
                  label="3년 안경·콘택트렌즈"
                  value={glassesManual}
                  onChange={setGlassesManual}
                />
              </div>
            )}
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-faint">
              안경·콘택트렌즈는 세액공제 대상(1인 연 50만원 한도)이지만 실손은 보장하지 않습니다. 자동은 한
              사람이 3년에 걸쳐 연 50만원씩 쓴 것으로 보고 {formatMan(150)}을 빼며, 간소화 자료에 적힌
              금액을 알면 직접 입력이 더 정확합니다.
            </p>
          </div>

          <div className="mt-3 border-t border-line-soft pt-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[13px] font-semibold text-ink">청구 기준 미달 소액</p>
              <p className="text-[12.5px] font-bold tabular-nums text-brand">
                {formatKrw(calc.small)}
              </p>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="hc-visits"
                type="range"
                min={0}
                max={180}
                step={6}
                value={visits}
                onChange={(e) => setVisits(Number(e.target.value))}
                aria-label="3년간 통원·약국 이용 건수"
                className="range w-full"
              />
              <output htmlFor="hc-visits" className="w-[52px] shrink-0 text-right text-[12.5px] font-semibold tabular-nums text-ink">
                {visits}건
              </output>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-faint">
              {gen.short}는 영수증 한 건에서 최소 {formatKrw(gen.minClaim)}을 빼고 지급합니다. 그보다 적은
              영수증은 청구해도 받을 것이 없습니다. 3년간 통원·약국 이용을 {visits}건으로 보면{" "}
              {wonLabel(calc.small)}을 뺍니다.
            </p>
          </div>

          <div className="mt-3 border-t border-line-soft pt-3">
            <Toggle
              label="연말정산 때 받은 실손보험금을 이미 의료비에서 뺐어요"
              description="소득세법 시행령에 따라 신고할 때 실손 수령액을 차감합니다. 이미 뺀 자료라면 여기서 또 빼지 않습니다."
              checked={reflect}
              onChange={setReflect}
            />
          </div>
        </div>

        {/* ── 4. 이미 받은 보험금 ─────────────────────────────── */}
        <div className="mt-3 rounded-xl border border-line bg-white p-4">
          <div className="md:max-w-[380px]">
            <NumberField
              id="hc-received"
              label="이미 받은 실손보험금 합계"
              hint="3년간"
              value={received}
              onChange={setReceived}
            />
          </div>
          <p className="text-[12px] leading-relaxed text-ink-faint">
            보험사 앱의 청구 이력이나 계좌 입금 내역으로 확인합니다. 3년 밖 진료로 받은 보험금이 섞여 있으면
            이 금액을 빼고 넣으세요.
          </p>
        </div>

        {/* ── 결과 ────────────────────────────────────────────── */}
        <div
          className="mt-5 rounded-xl border border-line bg-white p-4 md:p-5"
          aria-live="polite"
          data-hidden-claim="result"
        >
          {empty ? (
            <div data-hidden-claim="empty">
              <p className="text-[12px] font-semibold text-ink-faint">입력 부족</p>
              <p className="mt-1.5 text-[15px] font-bold leading-relaxed text-ink">
                국세청 의료비를 넣으면 미청구 가능성 금액이 계산됩니다.
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">
                연말정산 간소화 자료의 의료비 지출 총액을 그대로 옮겨 적으면 됩니다. 다른 칸은 예시값으로
                두어도 계산됩니다.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold tracking-[0.02em] text-ink-faint">
                    미청구 가능성 금액 · 3개년
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <p
                      className="text-[30px] font-extrabold leading-none tracking-[-0.04em] tabular-nums text-brand md:text-[38px]"
                      data-hc-unclaimed={calc.unclaimed}
                    >
                      {wonLabel(calc.unclaimed)}
                    </p>
                    <span
                      className={
                        "rounded-full border px-2.5 py-[3px] text-[12px] font-bold " +
                        (GRADE_TONE[calc.grade] ?? GRADE_TONE.low)
                      }
                      data-hc-grade={calc.grade}
                    >
                      {sideLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">
                    아직 보전받지 않은 의료비입니다. 실제 지급액은 자기부담률과 한도만큼 더 적습니다.
                  </p>
                </div>
              </div>

              <p className="mt-3 border-l-2 border-[#b1637a] bg-[#b1637a]/[0.06] px-3 py-2 text-[12px] leading-[1.7] text-[#6f3c4c]">
                지급이 확정된 금액이 아닌 참고용 추정치입니다. 약관·기청구 여부·영수증을 확인한 뒤 청구를
                검토하세요.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-3">
                <div className="rounded-xl border border-line-soft bg-paper px-3 py-2.5">
                  <p className="text-[11.5px] text-ink-faint">실손 수령 비율</p>
                  <p className="mt-0.5 text-[19px] font-extrabold tabular-nums tracking-[-0.03em] text-ink" data-hc-ratio={calc.ratio ?? ""}>
                    {ratioText}
                  </p>
                  <p className="text-[11.5px] text-ink-faint">
                    청구 대상 {wonLabel(calc.ratioBase)} 중
                  </p>
                </div>
                <div className="rounded-xl border border-line-soft bg-paper px-3 py-2.5">
                  <p className="text-[11.5px] text-ink-faint">청구 대상</p>
                  <p className="mt-0.5 text-[19px] font-extrabold tabular-nums tracking-[-0.03em] text-ink">
                    {wonLabel(calc.claimBase)}
                  </p>
                  <p className="text-[11.5px] text-ink-faint">제외 항목을 뺀 의료비</p>
                </div>
                <div className="col-span-2 rounded-xl border border-line-soft bg-paper px-3 py-2.5 md:col-span-1">
                  <p className="text-[11.5px] text-ink-faint">청구 시 예상 수령액(추정)</p>
                  <p className="mt-0.5 text-[19px] font-extrabold tabular-nums tracking-[-0.03em] text-jade">
                    {wonLabel(calc.expectedPayout)}
                  </p>
                  <p className="text-[11.5px] text-ink-faint">
                    {calc.selfRate === 0
                      ? "자기부담 0% 상품 기준 · 한도·면책 미반영"
                      : `자기부담 ${rateLabel}를 뺀 값 · 한도·면책 미반영`}
                  </p>
                </div>
              </div>

              {/* 3단 계산 흐름 */}
              <ol className="mt-4 overflow-hidden rounded-xl border border-line" data-hidden-claim="flow">
                <li className="flex items-baseline justify-between gap-3 border-b border-line-soft px-3 py-2.5">
                  <span className="text-[12.5px] text-ink-muted">
                    국세청 의료비
                    <span className="ml-1.5 text-[11.5px] text-ink-faint">{yearText}</span>
                  </span>
                  <span className="shrink-0 text-[14px] font-bold tabular-nums text-ink">
                    {wonLabel(calc.medical)}
                  </span>
                </li>
                <li className="border-b border-line-soft px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[12.5px] text-ink-muted">제외·자기부담 공제</span>
                    <span className="shrink-0 text-[14px] font-bold tabular-nums text-ink">
                      − {wonLabel(calc.excluded + calc.selfPayOnPayout)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
                    안경·콘택트렌즈 {wonLabel(calc.glasses)} + 소액 미달 {wonLabel(calc.small)}
                    {calc.selfPayOnPayout > 0
                      ? ` + 받은 보험금의 자기부담 ${wonLabel(calc.selfPayOnPayout)}`
                      : ""}
                  </p>
                </li>
                <li className="flex items-baseline justify-between gap-3 border-b border-line-soft px-3 py-2.5">
                  <span className="text-[12.5px] text-ink-muted">
                    기수령 실손보험금
                    {calc.reflected && (
                      <span className="ml-1.5 text-[11.5px] text-ink-faint">연말정산에 이미 반영</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[14px] font-bold tabular-nums text-ink">
                    − {wonLabel(calc.reflected ? 0 : calc.received)}
                  </span>
                </li>
                <li className="flex items-baseline justify-between gap-3 bg-paper-deep px-3 py-3">
                  <span className="text-[12.5px] font-bold text-ink">미청구 가능성 금액</span>
                  <span className="shrink-0 text-[16px] font-extrabold tabular-nums text-brand">
                    {wonLabel(calc.unclaimed)}
                  </span>
                </li>
              </ol>

              <p className="mt-2.5 text-[13px] leading-[1.7] text-ink-soft">{GRADE_SENTENCE[calc.grade]}</p>

              {calc.overReceived && (
                <p className="mt-2 rounded-lg bg-paper-deep px-3 py-2 text-[12px] leading-relaxed text-ink-muted">
                  받은 보험금이 3년 의료비보다 많습니다. 연말정산 자료에 없는 지출(영수증을 내지 않은 비급여
                  등)이 있었거나, 3년 밖 진료로 받은 보험금이 섞였을 수 있습니다.
                </p>
              )}
              {calc.coveredFully && (
                <p className="mt-2 rounded-lg bg-paper-deep px-3 py-2 text-[12px] leading-relaxed text-ink-muted">
                  받은 보험금과 그에 딸린 자기부담을 빼면 남는 금액이 없습니다. 청구하지 않은 영수증이 더
                  있거나 비급여 지출이 많았다면 그 금액부터 확인해 보세요.
                </p>
              )}
              {calc.excludedCapped && (
                <p className="mt-2 rounded-lg bg-paper-deep px-3 py-2 text-[12px] leading-relaxed text-ink-muted">
                  빼는 금액이 의료비보다 큽니다. 의료비 총액과 안경 금액을 한 번 더 확인해 주세요.
                </p>
              )}
              {calc.ratio !== null && calc.ratio > 1 && (
                <p className="mt-2 rounded-lg bg-paper-deep px-3 py-2 text-[12px] leading-relaxed text-ink-muted">
                  수령 비율이 100%를 넘습니다. 이미 받은 보험금 가운데 3년 밖 진료분을 빼고 넣으면 비율이
                  낮아집니다.
                </p>
              )}

              {/* 다음 행동 */}
              <div className="mt-4 rounded-xl bg-paper-deep px-3.5 py-3">
                <p className="text-[12px] font-bold text-ink">청구 전에 확인할 세 가지</p>
                <ul className="mt-1.5 space-y-2 text-[12.5px] leading-[1.7] text-ink-soft">
                  <li>
                    <b className="font-semibold text-ink">{OLDEST}년 진료분부터 봅니다.</b> 실손보험금 청구권은
                    진료일로부터 3년입니다(상법 제662조). {OLDEST}년분은 {OLDEST + 3}년 안에 시효가 차례로
                    끝납니다.
                  </li>
                  <li>
                    <b className="font-semibold text-ink">병원별 영수증과 진료비 세부내역서를 모읍니다.</b>{" "}
                    비급여 항목은 세부내역서에 나옵니다. 실손24에서 청구 이력과 진료 내역을 함께 확인할 수
                    있습니다.
                  </li>
                  <li>
                    <b className="font-semibold text-ink">기청구·면책 항목을 가려냅니다.</b> {gen.label}의{" "}
                    {calc.selfRate === 0 ? "통원 한도" : `자기부담 ${rateLabel}와 통원 한도`}, 면책 조항을
                    약관에서 확인합니다. 이미 청구한 건은 보험사 앱의 청구 이력에 남습니다.
                  </li>
                </ul>
              </div>

              <SaveResultCard
                title="숨은 보험금 계산"
                subtitle={`${yearText} · ${gen.short} · 의료비 ${wonLabel(calc.medical)}`}
                rows={[
                  { label: "미청구 가능성 금액", value: wonLabel(calc.unclaimed), sub: sideLabel },
                  { label: "실손 수령 비율", value: ratioText, sub: `청구 대상 ${wonLabel(calc.ratioBase)}` },
                  {
                    label: "청구 시 예상 수령액(추정)",
                    value: wonLabel(calc.expectedPayout),
                    sub: calc.selfRate === 0 ? "자기부담 0% 상품 기준" : `자기부담 ${rateLabel} 반영`,
                  },
                  { label: "기수령 실손보험금", value: wonLabel(calc.received) },
                ]}
                notes={[
                  "지급이 확정된 금액이 아닌 참고용 추정치입니다. 약관·기청구 여부·영수증으로 확인하세요.",
                  `국세청 의료비 ${wonLabel(calc.medical)}에서 안경 ${wonLabel(calc.glasses)}, 소액 미달 ${wonLabel(calc.small)}을 뺐습니다.`,
                ]}
                fileBase="buffetkimz-숨은보험금"
              />

              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={copySummary}
                  className="btn btn-secondary btn-sm"
                  data-hc-copy
                >
                  결과 요약 복사
                </button>
                <span className="text-[12px] leading-relaxed text-ink-faint" aria-live="polite">
                  {copyState === "done"
                    ? "요약을 복사했습니다. 상담 메모에 붙여 넣으세요."
                    : copyState === "failed"
                      ? "이 브라우저에서는 복사가 막혀 있습니다. 화면 숫자를 옮겨 적으세요."
                      : "세 줄 요약을 문자나 메모에 붙일 수 있게 복사합니다."}
                </span>
              </div>

              <p className="mt-3 border-t border-line-soft pt-2.5 text-[12px] leading-relaxed text-ink-faint">
                계산은 이 브라우저 안에서만 하고, 입력한 의료비와 보험금은 서버로 보내지 않습니다. 결과는
                약관·증권·영수증으로 다시 확인하세요.
              </p>
            </>
          )}
        </div>

        {/* ── 다음 도구 ───────────────────────────────────────── */}
        {!compact && (
          <div className="mt-4 grid gap-2 md:grid-cols-3">
            <a
              href={withBase("/apps/silson-compare/run")}
              className="rounded-xl border border-line bg-white px-3.5 py-3 transition-colors hover:border-brand/40"
            >
              <p className="text-[12px] font-semibold text-ink-muted">병원비 한 건이라면</p>
              <p className="mt-0.5 text-[13.5px] font-bold text-ink">세대별 실손 계산기</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-faint">
                이 세대의 예상 보험금과 자기부담을 항목별로 계산합니다.
              </p>
            </a>
            <a
              href={withBase("/apps/disclosure-consent/run")}
              className="rounded-xl border border-line bg-white px-3.5 py-3 transition-colors hover:border-brand/40"
            >
              <p className="text-[12px] font-semibold text-ink-muted">진료자료를 받기 전에</p>
              <p className="mt-0.5 text-[13.5px] font-bold text-ink">진료자료 활용 동의서</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-faint">
                목적·항목·보관기간을 적은 동의서와 확인증을 만듭니다.
              </p>
            </a>
            <a
              href={site.contact.url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-line bg-white px-3.5 py-3 transition-colors hover:border-brand/40"
            >
              <p className="text-[12px] font-semibold text-ink-muted">청구 이력과 함께</p>
              <p className="mt-0.5 text-[13.5px] font-bold text-ink">1:1 상담문의</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-faint">
                의료비와 받은 보험금을 놓고 남은 청구를 확인합니다.
              </p>
            </a>
          </div>
        )}

        {/* ── 세대별 기준표 ───────────────────────────────────── */}
        {!compact && (
          <details className="mt-4 rounded-xl border border-line bg-white open:pb-3">
            <summary className="flex min-h-[44px] cursor-pointer list-none flex-wrap items-center gap-2 px-3.5 text-[13px] font-semibold text-ink">
              세대별 최소 공제와 자기부담률
              <span className="text-[12px] font-normal text-ink-faint">
                계산에 쓴 값 — 약관과 다르면 약관이 우선입니다
              </span>
            </summary>
            <div className="-mx-1 overflow-x-auto px-1">
              <table className="w-full min-w-[420px] border-collapse text-[12.5px]">
                <caption className="sr-only">실손 세대별 판매 시기, 대표 자기부담률, 통원 최소 공제</caption>
                <thead>
                  <tr className="border-y border-line bg-paper-deep text-left">
                    <th scope="col" className="px-2.5 py-2 font-semibold text-ink-soft">세대</th>
                    <th scope="col" className="px-2.5 py-2 font-semibold text-ink-soft">가입 시기</th>
                    <th scope="col" className="px-2.5 py-2 text-right font-semibold text-ink-soft">자기부담</th>
                    <th scope="col" className="px-2.5 py-2 text-right font-semibold text-ink-soft">통원 최소 공제</th>
                  </tr>
                </thead>
                <tbody>
                  {GENERATIONS.map((g) => (
                    <tr key={g.id} className="border-b border-line-soft last:border-0">
                      <td className="px-2.5 py-2 font-semibold text-ink">{g.short}</td>
                      <td className="px-2.5 py-2 text-ink-muted">{g.purchase}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-ink-muted">{pct(g.selfRate)}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-ink-muted">
                        {formatKrw(g.minClaim)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 px-3.5 text-[12px] leading-relaxed text-ink-faint">
              자기부담률은 급여 항목 기준입니다. 2세대 선택형Ⅰ은 10%, 3세대 선택형Ⅱ는 급여 10%, 4세대
              비급여 30%, 5세대 비중증 비급여 50%로 더 높아집니다. 최소 공제는 의원 통원 기준이며, 병원
              1만 5천원·종합 2만원(2·3세대)처럼 등급에 따라 달라집니다.
            </p>
          </details>
        )}

        <StickySummary
          items={[
            { label: "미청구 가능성", value: wonLabel(calc.unclaimed) },
            { label: "수령 비율", value: ratioText },
          ]}
          note={`${gen.short} · ${site.baseDateLabel} 기준 · 참고용 추정치`}
        />
      </div>

      <Note>
        국세청 연말정산 간소화 자료의 의료비에서 실손보험금을 빼는 것은 소득세법 시행령 제118조의5의
        세액공제 규정입니다. 이 도구는 그 방향을 뒤집어, 아직 보전받지 않은 의료비를 셉니다. 실제 지급은
        약관의 지급 조건·자기부담률·한도·면책과 보험사 심사로 정해집니다.
      </Note>
    </RunnerShell>
  );
}
