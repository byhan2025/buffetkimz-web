/**
 * `engine.js` 의 타입 선언.
 *
 * 엔진은 순수 JS로 두고(단위 테스트가 node에서 바로 import한다), 화면이 읽는 모양만 여기에 적는다.
 * 값은 전부 엔진이 만들고, 화면은 읽기만 한다.
 */

export type GenerationId = "g1d" | "g1l" | "g2" | "g3" | "g4" | "g5" | "chronic";
export type GlassesMode = "none" | "auto" | "manual";
export type InputMode = "total" | "yearly";
export type Grade = "high" | "mid" | "low" | "none";

export type Generation = {
  id: GenerationId;
  label: string;
  short: string;
  purchase: string;
  /** 급여 중심 대표 자기부담률(0~1) */
  selfRate: number;
  /** 영수증 한 건의 최소 공제액(원) */
  minClaim: number;
  note: string;
};

export type HiddenClaimInput = {
  generation?: GenerationId | string;
  mode?: InputMode;
  /** 3개년 합계(원) — mode가 total일 때 */
  total?: number;
  /** 연도별 금액(원, 오래된 해부터) — mode가 yearly일 때 */
  yearly?: number[];
  glassesMode?: GlassesMode;
  /** 직접 입력(원) — glassesMode가 manual일 때 */
  glassesManual?: number;
  /** 3년간 통원·약국 이용 건수 */
  visits?: number;
  /** 이미 받은 실손보험금(원) */
  received?: number;
  /** 연말정산 의료비에 실손 수령액이 이미 반영됐는지 */
  reflectReceived?: boolean;
};

export type NormalizedInput = {
  generation: GenerationId;
  mode: InputMode;
  total: number;
  yearly: number[];
  glassesMode: GlassesMode;
  glassesManual: number;
  visits: number;
  received: number;
  reflectReceived: boolean;
};

export type YearRow = { year: number | null; amount: number };

export type HiddenClaimResult = {
  generation: Generation;
  mode: InputMode;
  byYear: YearRow[];
  /** 국세청 의료비 3개년 합계(원) */
  medical: number;
  glasses: number;
  glassesMode: GlassesMode;
  visits: number;
  small: number;
  smallUnit: number;
  /** 제외·자기부담 공제 합계(안경 + 소액 미달) */
  excluded: number;
  excludedCapped: boolean;
  /** 청구 대상 의료비 = 의료비 - 제외 */
  claimBase: number;
  received: number;
  reflected: boolean;
  selfRate: number;
  /** 이미 받은 보험금에 딸린 자기부담 몫 */
  selfPayOnPayout: number;
  /** 미청구 가능성 금액 */
  unclaimed: number;
  ratioBase: number;
  /** 실손 수령 비율(0~) — 청구 대상이 0이면 null */
  ratio: number | null;
  expectedPayout: number;
  overReceived: boolean;
  /** 받은 보험금과 자기부담 몫을 빼면 남는 금액이 없는지 */
  coveredFully: boolean;
  grade: Grade;
  years: number[];
  currentYear: number | null;
};

export const YEAR_COUNT: number;
export const GLASSES_LIMIT: number;
export const GENERATIONS: Generation[];
export const GENERATION_IDS: GenerationId[];
export const GRADE_CUTOFF: { high: number; mid: number };
export const GRADE_LABEL: Record<Grade, string>;

export function generationById(id?: string): Generation;
export function normalizeInput(input?: HiddenClaimInput): NormalizedInput;
export function taxYears(currentYear: number): number[];
export function computeHiddenClaim(
  input?: HiddenClaimInput,
  options?: { years?: number[]; currentYear?: number },
): HiddenClaimResult;
