import { useMemo, useState } from "react";
import { withBase } from "@/config/site";
import { PENSION_ACCOUNT, TAX_TEXT } from "@/data/tax-rules";
import { Bar, MoneySlider, Note, ResultStat, RunnerShell, SaveResultCard, Segmented, StickySummary, formatKrw, formatMan } from "./ui";

type Bracket = "low" | "high";

/* 한도·공제율은 `data/tax-rules.ts` 한 곳에서 온다 — 화면 문구와 계산이 어긋나지 않게. */
const RATE: Record<Bracket, number> = {
  low: PENSION_ACCOUNT.creditRateLow,
  high: PENSION_ACCOUNT.creditRateHigh,
};
const PENSION_LIMIT = PENSION_ACCOUNT.savingsLimit; // 만원
const TOTAL_LIMIT = PENSION_ACCOUNT.combinedLimit; // 만원
const ISA_EXTRA_LIMIT = PENSION_ACCOUNT.isaTransferMax; // 만원

export type PensionTaxInput = {
  bracket: Bracket;
  /** 연금저축 납입액(만원) */
  pension: number;
  /** IRP 납입액(만원) */
  irp: number;
  /** ISA 만기 이전액(만원) */
  isa: number;
};

/**
 * 연금계좌 세액공제 계산 — 소득세법 제59조의3.
 *
 *  1) 연금저축은 600만원까지, 연금저축+IRP 합산은 900만원까지 공제 대상이다.
 *     연금저축에 600만원을 넘겨 넣고 IRP는 안 넣으면 넘긴 금액은 공제되지 않는다(IRP가 그 자리를 채울 수 있다).
 *  2) ISA 만기금액을 연금계좌로 옮긴 경우에만 옮긴 금액의 10%(최대 300만원)가 한도에 더해진다.
 *     이전액이 0원이면 추가 한도도 0원이다 — 조건부 최대 1,200만원과 현재 적용 한도를 가른다.
 *  3) 공제율은 총급여 5,500만원 이하 16.5%, 초과 13.2%(지방소득세 포함).
 */
export function calcPensionTax({ bracket, pension, irp, isa }: PensionTaxInput) {
  const rate = RATE[bracket];
  const pensionEligible = Math.min(Math.max(pension, 0), PENSION_LIMIT);
  const irpEligible = Math.min(Math.max(irp, 0), Math.max(TOTAL_LIMIT - pensionEligible, 0));
  const baseEligible = Math.min(pensionEligible + irpEligible, TOTAL_LIMIT);
  const isaExtra = Math.min(Math.floor(Math.max(isa, 0) * PENSION_ACCOUNT.isaTransferRate), ISA_EXTRA_LIMIT);
  const eligible = Math.min(baseEligible + isaExtra, TOTAL_LIMIT + ISA_EXTRA_LIMIT);

  const credit = Math.round(eligible * 10000 * rate);
  const maxCredit = Math.round((TOTAL_LIMIT + ISA_EXTRA_LIMIT) * 10000 * rate);

  const pensionLeft = Math.max(PENSION_LIMIT - pensionEligible, 0);
  const comboLeft = Math.max(TOTAL_LIMIT - baseEligible, 0);
  const isaLeft = Math.max(ISA_EXTRA_LIMIT - isaExtra, 0);
  /** 지금 적용되는 한도 — 기본 900만원 + 이번 ISA 이전액 기준 추가 한도 */
  const appliedLimit = TOTAL_LIMIT + isaExtra;
  /** ISA 이전이 없을 때 실제로 더 채울 수 있는 한도(기본 한도의 남은 몫) */
  const remainingTotal = comboLeft;
  const extraCredit = Math.round(remainingTotal * 10000 * rate);
  /** ISA 만기금액을 더 옮겼을 때 조건부로 늘어나는 한도와 공제액 */
  const isaExtraCredit = Math.round(isaLeft * 10000 * rate);

  return {
    rate,
    appliedRate: rate,
    pensionEligible,
    irpEligible,
    baseEligible,
    isaExtra,
    eligible,
    credit,
    maxCredit,
    appliedLimit,
    maxLimit: TOTAL_LIMIT + ISA_EXTRA_LIMIT,
    pensionLeft,
    comboLeft,
    isaLeft,
    remainingTotal,
    extraCredit,
    isaExtraCredit,
  };
}

export default function PensionTax({ compact = false }: { compact?: boolean }) {
  const [bracket, setBracket] = useState<Bracket>("low");
  const [pension, setPension] = useState(200);
  const [irp, setIrp] = useState(100);
  const [isa, setIsa] = useState(0);

  const calc = useMemo(() => calcPensionTax({ bracket, pension, irp, isa }), [bracket, pension, irp, isa]);

  return (
    <RunnerShell
      title="연금저축·IRP 세액공제 계산"
      subtitle="올해 납입액으로 예상 세액공제액과 남은 한도를 계산합니다."
      example="총급여 구간과 납입액(연금저축 200만·IRP 100만)을 바꿔 보세요."
    >
      <div className="grid gap-1 md:grid-cols-2 md:gap-x-8">
        <Segmented
          label="소득 구간"
          value={bracket}
          onChange={setBracket}
          options={[
            { value: "low", label: "총급여 5,500만원 이하" },
            { value: "high", label: "5,500만원 초과" },
          ]}
          hint={`공제율 ${TAX_TEXT.creditLow} 또는 ${TAX_TEXT.creditHigh} (지방소득세 포함).`}
        />
        <MoneySlider label="연금저축 납입액" value={pension} onChange={setPension} min={0} max={1800} step={20} />
        <MoneySlider label="IRP 납입액" value={irp} onChange={setIrp} min={0} max={1800} step={20} />
        <MoneySlider
          label="ISA 만기 이전액"
          value={isa}
          onChange={setIsa}
          min={0}
          max={3000}
          step={100}
          hint={`${PENSION_ACCOUNT.isaTransferRate * 100}% · 최대 ${PENSION_ACCOUNT.isaTransferMax}만원 추가`}
        />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <ResultStat
          label="예상 세액공제액"
          value={formatKrw(calc.credit)}
          tone="brand"
          sub={`공제 대상 ${formatMan(calc.eligible)} × ${(calc.appliedRate * 100).toFixed(1)}%`}
        />
        <ResultStat
          label="지금 적용되는 한도"
          value={formatMan(calc.appliedLimit)}
          sub={
            calc.isaExtra > 0
              ? `연금·IRP 900 + ISA 이전 추가 ${calc.isaExtra}만원 · 조건부 최대 1,200`
              : `연금저축 600 + IRP 300 · ISA 이전 시 최대 1,200`
          }
        />
        <ResultStat
          label="기본 한도까지 더 넣으면"
          value={formatKrw(calc.extraCredit)}
          tone="jade"
          sub={`남은 ${formatMan(calc.remainingTotal)} 기준${calc.isaLeft > 0 ? ` · ISA 전환 시 ${formatMan(calc.isaLeft)} 추가 가능(조건부)` : ""}`}
        />
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-xl border border-line bg-white p-4">
          <p className="text-[12px] font-bold tracking-[0.1em] text-ink-faint">계좌별 진행</p>
          <div className="mt-3 space-y-3.5">
            {[
              { label: "연금저축 (한도 600)", used: calc.pensionEligible, limit: PENSION_LIMIT },
              { label: "연금저축+IRP (한도 900)", used: calc.baseEligible, limit: TOTAL_LIMIT },
              { label: "ISA 이전 추가 (한도 300)", used: calc.isaExtra, limit: ISA_EXTRA_LIMIT },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex justify-between text-[12px]">
                  <span className="text-ink-muted">{row.label}</span>
                  <span className="font-semibold tabular-nums text-ink">
                    {formatMan(row.used)} / {formatMan(row.limit)}
                  </span>
                </div>
                <div className="mt-1">
                  <Bar ratio={row.limit ? row.used / row.limit : 0} tone={row.used >= row.limit ? "jade" : "brand"} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-ink-faint">
            12월 31일까지 입금된 금액만 올해 공제 대상입니다. 연금저축만으로는 600만원까지만 공제되고,
            ISA 만기 이전 추가 한도(이전액의 10%, 최대 300만원)는 실제로 이전한 금액이 있을 때만 붙습니다.
          </p>
        </div>

        <div className="rounded-lg border border-line bg-paper-deep p-4">
          <p className="text-[12px] font-bold tracking-[0.1em] text-[#7a5c17]">계산 전 확인</p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-[#4a4636]">
            <li>· 세액공제는 그해 산출세액을 넘을 수 없습니다.</li>
            <li>· 퇴직금 이전액·계좌 간 이전액·회사 부담금은 공제 대상이 아닙니다.</li>
            <li>· 연금저축 중도 해지 시 공제받은 금액에 기타소득세가 붙습니다.</li>
            <li>· ISA 만기 이전 추가 한도는 전환액의 10%와 300만원 중 작은 금액입니다.</li>
          </ul>
        </div>
      </div>

      {!compact && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full border-collapse text-[12.5px]">
            <caption className="sr-only">납입액별 예상 세액공제액</caption>
            <thead>
              <tr className="border-b border-line bg-paper-deep text-left">
                <th scope="col" className="px-3 py-2.5 font-semibold text-ink-soft">연 납입액</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold text-ink-soft">
                  {TAX_TEXT.creditLow}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold text-ink-soft">
                  {TAX_TEXT.creditHigh}
                </th>
              </tr>
            </thead>
            <tbody>
              {[300, 600, 900, 1200].map((man) => (
                <tr key={man} className="border-b border-line-soft last:border-0">
                  <td className="px-3 py-2.5 font-semibold text-ink">
                    {formatMan(man)}
                    {man === 900 && <span className="ml-1.5 text-[12px] font-normal text-ink-faint">표준 한도</span>}
                    {man === 1200 && <span className="ml-1.5 text-[12px] font-normal text-ink-faint">ISA 이전 포함(조건부)</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-muted">
                    {formatKrw(man * 10000 * PENSION_ACCOUNT.creditRateLow)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-muted">
                    {formatKrw(man * 10000 * PENSION_ACCOUNT.creditRateHigh)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SaveResultCard
        title="연금저축·IRP 세액공제 계산"
        subtitle={`총급여 ${bracket === "low" ? "5,500만원 이하" : "5,500만원 초과"} · 연금저축 ${formatMan(pension)} · IRP ${formatMan(irp)}`}
        rows={[
          { label: "예상 세액공제액", value: formatKrw(calc.credit), sub: `공제 대상 ${formatMan(calc.eligible)} × ${(calc.appliedRate * 100).toFixed(1)}%` },
          { label: "남은 기본 한도", value: formatMan(calc.remainingTotal), sub: calc.isaLeft > 0 ? `ISA 이전 시 조건부 ${formatMan(calc.isaLeft)} 추가` : undefined },
          { label: "기본 한도까지 더 넣으면", value: formatKrw(calc.extraCredit) },
        ]}
        notes={["소득세법 제59조의3 기준. 세액공제는 그해 산출세액을 넘을 수 없습니다.", "12월 31일까지 입금된 금액만 올해 공제 대상입니다."]}
        fileBase="buffetkimz-연금세액공제"
      />

      <StickySummary
        items={[
          { label: "예상 세액공제", value: formatKrw(calc.credit) },
          { label: "남은 한도", value: formatMan(calc.remainingTotal) },
        ]}
      />

      <p className="mt-4">
        <a
          href={withBase("/apps/pension-draw/run")}
          className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-brand-deep underline decoration-brand/30 underline-offset-4"
        >
          받을 때 세금이 궁금하면 — 인출·세금 시뮬레이터 →
        </a>
      </p>

      <Note>
        소득세법 제59조의3 기준(기준일 2026. 12. 16.). 실제 환급액은 산출세액과 다른 공제에 따라 달라지며,
        공제 한도는 연금저축 600만원·연금저축+IRP 900만원이고, ISA 만기 이전액이 있을 때만 전환액의 10%(최대 300만원)가
        조건부로 더해집니다. 한도를 넘는 납입액은 다음 해 이월 공제를 신청할 수 있습니다.
      </Note>
    </RunnerShell>
  );
}
