import { useMemo, useState } from "react";
import { withBase } from "@/config/site";
import { PENSION_ACCOUNT, TAX_TEXT } from "@/data/tax-rules";
import { Bar, MoneySlider, Note, ResultStat, RunnerShell, SaveResultCard, Segmented, StickySummary, formatKrw, formatMan } from "./ui";

type Bracket = "low" | "high";
/** ISA 만기 전환금액을 받는 계좌 — 연금저축 600만원 한도와 연금저축·IRP 합산 900만원 한도가 갈린다. */
export type IsaTarget = "irp" | "pension";

/* 한도·공제율은 `data/tax-rules.ts` 한 곳에서 온다 — 화면 문구와 계산이 어긋나지 않게. */
const RATE: Record<Bracket, number> = {
  low: PENSION_ACCOUNT.creditRateLow,
  high: PENSION_ACCOUNT.creditRateHigh,
};
const PENSION_LIMIT = PENSION_ACCOUNT.savingsLimit; // 만원
const TOTAL_LIMIT = PENSION_ACCOUNT.combinedLimit; // 만원
const ISA_EXTRA_LIMIT = PENSION_ACCOUNT.isaTransferMax; // 만원
const ISA_EXTRA_RATE = PENSION_ACCOUNT.isaTransferRate;
const DEPOSIT_LIMIT = PENSION_ACCOUNT.annualDepositLimit; // 만원

export type PensionTaxInput = {
  bracket: Bracket;
  /** 연금저축 직접 납입액(만원) — ISA 전환액은 넣지 않는다 */
  pension: number;
  /** IRP 직접 납입액(만원) — ISA 전환액은 넣지 않는다 */
  irp: number;
  /** 같은 해 적격 ISA 만기 전환금액(만원) */
  isa: number;
  /** 전환금액을 받은 계좌 — 기본값 IRP */
  isaTarget?: IsaTarget;
};

/**
 * 연금계좌 세액공제 계산 — 소득세법 제59조의3.
 *
 *  ① 연금계좌 납입액의 15%(총급여 5,500만원 초과 12%)를 산출세액에서 공제한다. 단서는 두 겹이다.
 *     · 연금저축계좌에 납입한 금액이 연 600만원을 넘으면 그 초과분은 없는 것으로 한다.
 *     · 연금저축계좌 납입액 중 600만원 이내 금액과 퇴직연금계좌(IRP) 납입액을 합한 금액이
 *       연 900만원을 넘으면 그 초과분은 없는 것으로 한다. (연금저축만 쓰면 600, IRP를 더하면 900)
 *  ③ ISA 계약기간이 만료되어 잔액을 연금계좌로 납입한 금액(전환금액)은 **납입한 날이 속하는
 *     과세기간의 연금계좌 납입액에 포함**한다. 그래서 전환금액도 위 600·900 한도를 먼저 채운다.
 *     (2026-12-16 회의실 지적 반영 — 이전 판은 전환액을 기본 한도 밖으로 두어 공제 대상을 작게 냈다.)
 *  ④ 전환금액이 있으면 ① 단서에도 불구하고, 전환금액의 10% 또는 300만원 중 적은 금액을
 *     ① 단서로 인정된 금액에 **더한 금액**까지만 인정한다. 그래서 최대 공제 대상은 900 + 300 = 1,200만원.
 *     이 추가분은 공제대상 금액이지 세액이 아니다 — 공제율을 곱해야 실제 세액이 된다.
 *  ⑥ 적격 전환은 ISA 최초 계약일부터 3년이 지난 뒤(조특법 제91조의18 ⑪) 만기일부터 60일 이내에
 *     납입한 금액이고(시행령 제118조의2 ③), 실제로 넣은 날이 속한 과세연도에 계산된다.
 *     12월과 1월에 걸쳐 나눠 넣으면 300만원 한도를 두 해가 나눠 쓰고 직전 과세기간 적용분을 뺀다.
 */
export function calcPensionTax({ bracket, pension, irp, isa, isaTarget = "irp" }: PensionTaxInput) {
  const rate = RATE[bracket];
  const isaAmount = Math.max(isa, 0);

  /* ③ 전환금액은 받은 계좌의 납입액으로 더한다 — 연금저축으로 받으면 600만원 한도에,
     IRP로 받으면 합산 900만원 한도에 걸린다. */
  const pensionDeposit = Math.max(pension, 0) + (isaTarget === "pension" ? isaAmount : 0);
  const irpDeposit = Math.max(irp, 0) + (isaTarget === "irp" ? isaAmount : 0);

  /* ① 단서 — 연금저축 600만원, 연금저축 인정분 + IRP 합산 900만원 */
  const pensionEligible = Math.min(pensionDeposit, PENSION_LIMIT);
  const irpEligible = Math.min(irpDeposit, Math.max(TOTAL_LIMIT - pensionEligible, 0));
  const baseEligible = pensionEligible + irpEligible;

  /* ④ 전환금액의 10%(최대 300만원)를 기본 한도 위에 더한다 */
  const isaExtra = Math.min(isaAmount * ISA_EXTRA_RATE, ISA_EXTRA_LIMIT);
  const eligible = baseEligible + isaExtra;

  const credit = Math.round(eligible * 10000 * rate);
  const maxCredit = Math.round((TOTAL_LIMIT + ISA_EXTRA_LIMIT) * 10000 * rate);

  /** 연금저축 600만원 중 아직 비어 있는 몫 */
  const pensionLeft = Math.max(PENSION_LIMIT - pensionEligible, 0);
  /** 기본 한도(900만원) 중 아직 비어 있는 몫 — 연금저축이 차면 IRP만 채울 수 있다 */
  const comboLeft = Math.max(TOTAL_LIMIT - baseEligible, 0);
  /** ISA 전환 추가 한도(300만원) 중 아직 비어 있는 몫 */
  const isaLeft = Math.max(ISA_EXTRA_LIMIT - isaExtra, 0);
  /** 지금 적용되는 공제 대상 한도 — 기본 900만원 + 이번 전환액의 10% */
  const appliedLimit = TOTAL_LIMIT + isaExtra;
  const remainingTotal = comboLeft;
  const extraCredit = Math.round(remainingTotal * 10000 * rate);
  const isaExtraCredit = Math.round(isaLeft * 10000 * rate);
  /** 전환액 가운데 기본 한도(600·900)에 실제로 들어간 몫과, 한도에 막혀 빠진 몫 */
  const directPensionRoom = Math.max(PENSION_LIMIT - Math.max(pension, 0), 0);
  const directIrpRoom = Math.max(TOTAL_LIMIT - Math.min(Math.max(pension, 0), PENSION_LIMIT) - Math.max(irp, 0), 0);
  const isaInBase = isaTarget === "pension" ? Math.min(isaAmount, directPensionRoom) : Math.min(isaAmount, directIrpRoom);
  const isaDropped = Math.max(isaAmount - isaInBase, 0);
  /** 직접 납입 합계가 연 1,800만원 납입 한도를 넘는가(ISA 전환액은 이 한도와 별도) */
  const overAnnualDeposit = Math.max(Math.max(pension, 0) + Math.max(irp, 0) - DEPOSIT_LIMIT, 0);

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
    isaAmount,
    isaTarget,
    isaInBase,
    isaDropped,
    overAnnualDeposit,
    pensionDeposit,
    irpDeposit,
  };
}

export default function PensionTax({ compact = false }: { compact?: boolean }) {
  const [bracket, setBracket] = useState<Bracket>("low");
  const [pension, setPension] = useState(200);
  const [irp, setIrp] = useState(100);
  const [isa, setIsa] = useState(0);
  const [isaTarget, setIsaTarget] = useState<IsaTarget>("irp");

  const calc = useMemo(() => calcPensionTax({ bracket, pension, irp, isa, isaTarget }), [bracket, pension, irp, isa, isaTarget]);
  /* 같은 전환액을 반대 계좌로 받았을 때 — 연금저축 600만원 한도에 걸리는지 바로 보이게 */
  const alt = useMemo(
    () => calcPensionTax({ bracket, pension, irp, isa, isaTarget: isaTarget === "irp" ? "pension" : "irp" }),
    [bracket, pension, irp, isa, isaTarget],
  );
  const targetLabel: Record<IsaTarget, string> = { irp: "IRP", pension: "연금저축" };
  const targetPhrase: Record<IsaTarget, string> = { irp: "IRP로 받을 때", pension: "연금저축으로 받을 때" };
  const rateLabel = (calc.rate * 100).toFixed(1);

  return (
    <RunnerShell
      title="연금저축·IRP 세액공제 계산"
      subtitle="올해 납입액으로 예상 세액공제액과 남은 한도를 계산합니다."
      example="예: 연금저축 200만·IRP 100만에 ISA 만기 1,000만원을 IRP로 옮기면 공제 대상 1,000만원이 됩니다."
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
        <MoneySlider
          label="연금저축 직접 납입액"
          value={pension}
          onChange={setPension}
          min={0}
          max={1800}
          step={20}
          hint="내 돈으로 넣은 금액"
        />
        <MoneySlider
          label="IRP 직접 납입액"
          value={irp}
          onChange={setIrp}
          min={0}
          max={1800}
          step={20}
          hint="퇴직금 이전액은 빼고"
        />
        <div>
          <MoneySlider
            label="ISA 만기 전환액"
            value={isa}
            onChange={setIsa}
            min={0}
            max={3000}
            step={100}
            hint={`${ISA_EXTRA_RATE * 100}% · 최대 ${ISA_EXTRA_LIMIT}만원 추가`}
          />
          <Segmented
            label="전환받는 계좌"
            value={isaTarget}
            onChange={setIsaTarget}
            options={[
              { value: "irp", label: "IRP" },
              { value: "pension", label: "연금저축" },
            ]}
            hint="위 두 납입액에 더하지 말고 여기에만 적습니다."
          />
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <ResultStat
          label="예상 세액공제액"
          value={formatKrw(calc.credit)}
          tone="brand"
          sub={`공제 대상 ${formatMan(calc.eligible)} × ${rateLabel}%`}
        />
        <ResultStat
          label="공제 대상 금액"
          value={formatMan(calc.eligible)}
          sub={
            calc.isaExtra > 0
              ? `기본 ${formatMan(calc.baseEligible)} + ISA 전환 추가 ${formatMan(calc.isaExtra)}`
              : `기본 한도 ${formatMan(TOTAL_LIMIT)} 안에서만`
          }
        />
        <ResultStat
          label="남은 기본 한도"
          value={formatMan(calc.remainingTotal)}
          tone="jade"
          sub={`더 넣으면 ${formatKrw(calc.extraCredit)}${
            calc.pensionLeft === 0 && calc.remainingTotal > 0
              ? " · 연금저축은 찼고 IRP로만 가능"
              : calc.isaLeft > 0
                ? ` · ISA 전환 시 ${formatMan(calc.isaLeft)} 추가 가능`
                : ""
          }`}
        />
      </div>

      {calc.overAnnualDeposit > 0 && (
        <p className="mt-3 rounded-xl border border-line bg-[#fdf6e8] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#7a5c17]">
          직접 납입 합계가 계좌 납입 한도(연 {formatMan(DEPOSIT_LIMIT)})를 {formatMan(calc.overAnnualDeposit)} 넘습니다. 넘는 금액은
          계좌에 넣을 수 없으니 납입액을 다시 확인하세요. ISA 전환액은 이 한도와 별도입니다.
        </p>
      )}

      {calc.isaAmount > 0 && (
        <div className="mt-3 rounded-xl border border-line bg-white p-4">
          <p className="text-[12px] font-bold tracking-[0.1em] text-ink-faint">전환받는 계좌에 따라</p>
          <div className="mt-2 space-y-1.5">
            {([
              { key: "irp" as IsaTarget, r: isaTarget === "irp" ? calc : alt, note: "합산 900만원 한도" },
              { key: "pension" as IsaTarget, r: isaTarget === "pension" ? calc : alt, note: "연금저축 600만원 한도" },
            ]).map((row) => (
              <div
                key={row.key}
                className={
                  "flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg px-2.5 py-2 text-[12.5px] " +
                  (row.key === isaTarget ? "bg-paper-deep font-semibold text-ink" : "text-ink-muted")
                }
              >
                <span>
                  {targetPhrase[row.key]}
                  <span className="ml-1.5 text-[12px] font-normal text-ink-faint">{row.note}</span>
                </span>
                <span className="tabular-nums">
                  공제 대상 {formatMan(row.r.eligible)} · 세액공제 {formatKrw(row.r.credit)}
                </span>
              </div>
            ))}
          </div>
          {isaTarget === "pension" && calc.isaDropped > 0 && (
            <p className="mt-2 text-[12px] leading-relaxed text-[#7a5c17]">
              연금저축 계좌 한도(600만원)를 넘는 전환액 {formatMan(calc.isaDropped)}은 공제 대상에서 빠집니다. 같은 금액을 IRP로
              받으면 공제 대상이 {formatMan(alt.eligible)}이 됩니다.
            </p>
          )}
          {isaTarget === "irp" && alt.eligible < calc.eligible && (
            <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">
              같은 전환액을 연금저축으로 받으면 공제 대상이 {formatMan(alt.eligible)}으로 줄어듭니다.
            </p>
          )}
        </div>
      )}

      <div className="mt-5 grid gap-3 md:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-xl border border-line bg-white p-4">
          <p className="text-[12px] font-bold tracking-[0.1em] text-ink-faint">계좌별 진행</p>
          <div className="mt-3 space-y-3.5">
            {[
              { label: "연금저축 (한도 600)", used: calc.pensionEligible, limit: PENSION_LIMIT },
              { label: "연금저축+IRP (한도 900)", used: calc.baseEligible, limit: TOTAL_LIMIT },
              { label: "ISA 전환 추가 (한도 300)", used: calc.isaExtra, limit: ISA_EXTRA_LIMIT },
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
            ISA 만기 전환액은 전환받은 해의 연금계좌 납입액에 들어가 위 600·900 한도를 먼저 채우고, 그 위에 전환액의 10%(최대
            300만원)가 공제 대상으로 더해집니다. 12월 31일까지 입금된 금액만 올해분입니다.
          </p>
        </div>

        <div className="rounded-lg border border-line bg-paper-deep p-4">
          <p className="text-[12px] font-bold tracking-[0.1em] text-[#7a5c17]">계산 전 확인</p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-[#4a4636]">
            <li>· 적격 전환은 ISA 최초 가입 3년이 지난 뒤, 만기일부터 60일 이내에 잔액을 넣은 경우만 해당합니다.</li>
            <li>· 실제로 돈을 넣은 날이 속한 해에 계산됩니다 — 12월 말 만기라도 1월에 넣으면 다음 해 공제입니다.</li>
            <li>· 12월과 1월에 나눠 넣으면 300만원 추가 한도를 두 해가 나눠 씁니다.</li>
            <li>· 직접 납입은 계좌 합산 연 {formatMan(DEPOSIT_LIMIT)}까지이고, ISA 전환액은 이 한도와 별도입니다.</li>
            <li>· 세액공제는 그해 산출세액을 넘을 수 없습니다.</li>
            <li>· 퇴직금 이전액·계좌 간 이전액·회사 부담금은 공제 대상이 아닙니다.</li>
          </ul>
        </div>
      </div>

      {!compact && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full border-collapse text-[12.5px]">
            <caption className="sr-only">납입액별 예상 세액공제액</caption>
            <thead>
              <tr className="border-b border-line bg-paper-deep text-left">
                <th scope="col" className="px-3 py-2.5 font-semibold text-ink-soft">연 공제 대상</th>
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
                    {man === 1200 && <span className="ml-1.5 text-[12px] font-normal text-ink-faint">ISA 전환 추가분 포함</span>}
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
        subtitle={`총급여 ${bracket === "low" ? "5,500만원 이하" : "5,500만원 초과"} · 연금저축 ${formatMan(pension)}${
          calc.isaAmount > 0 ? ` · IRP ${formatMan(irp)} · ISA ${formatMan(calc.isaAmount)} ${targetLabel[isaTarget]} 전환` : ` · IRP ${formatMan(irp)}`
        }`}
        rows={[
          { label: "공제 대상 금액", value: formatMan(calc.eligible), sub: calc.isaExtra > 0 ? `기본 ${formatMan(calc.baseEligible)} + ISA 전환 추가 ${formatMan(calc.isaExtra)}` : undefined },
          { label: "예상 세액공제액", value: formatKrw(calc.credit), sub: `공제 대상 ${formatMan(calc.eligible)} × ${rateLabel}%` },
          { label: "남은 기본 한도", value: formatMan(calc.remainingTotal), sub: calc.isaLeft > 0 ? `ISA 이전 시 조건부 ${formatMan(calc.isaLeft)} 추가` : undefined },
        ]}
        notes={[
          "소득세법 제59조의3 기준. 세액공제는 그해 산출세액을 넘을 수 없습니다.",
          "ISA 전환금액은 받은 해의 연금계좌 납입액에 포함되고, 그 10%(최대 300만원)가 한도에 더해집니다.",
        ]}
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
        소득세법 제59조의3(제1·3·4항) 기준(기준일 2026. 12. 16.). 연금저축 600만원·연금저축+IRP 900만원 한도에 ISA 만기
        전환금액이 포함되고, 전환금액의 10%(최대 300만원)가 그 위에 더해집니다. 그래서 ISA 전환을 더하면 공제 대상은 최대
        1,200만원까지 늘어납니다. 실제 환급액은 산출세액과 다른 공제에 따라 달라지며, 한도를 넘겨 넣은 금액은 다음 해에
        그해 납입액으로 전환 신청해 공제받을 수 있습니다.
      </Note>
    </RunnerShell>
  );
}
