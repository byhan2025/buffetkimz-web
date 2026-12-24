/**
 * '오늘 확인 허브' 데이터 — v5.9.
 *
 * 홈 최상단 허브 블록이 읽는 **한 파일**. 파이프라인(06:20 · 17:00)이 이 파일의 값과
 * `asOf`·`status`를 갱신하고, 화면은 그 값만 그린다. 손으로 숫자를 고칠 때도 **출처와 기준 시각을
 * 함께** 고쳐야 한다(그래야 배지가 거짓말을 하지 않는다).
 *
 * 원칙 (reports/finance-hub-benchmark/00-hub-benchmark.md §6·§7)
 *  · '실시간'·'속보'·'긴급'을 쓰지 않는다. 지표는 전일 종가·최신 고시만 쓰고 **지표마다 기준 시각**을 붙인다.
 *  · 카드 하나 = 한 주장 + 한 근거 + 한 행동. 링크는 도구 1개 + 출처 1개까지.
 *  · 금액은 큰 값 한 번만 두 단위로 병기하고, 퍼센트는 분모를 함께 쓴다.
 *  · AI 요약은 **AI 라벨 · 기준 시각 · 원문 링크** 세 가지가 모두 있을 때만 그린다.
 *  · 이 블록 안에는 상담·가입 CTA를 두지 않는다(비영업 원칙).
 */

/** 지표 칩 하나 — 지표마다 기준 시각과 출처가 다르다는 사실을 지우지 않는다. */
export type Indicator = {
  id: string;
  /** 화면에 쓰는 이름 */
  name: string;
  /** 값 (이미 자릿수·단위를 넣은 문자열) */
  value: string;
  /** 전일 대비 — 부호 포함 */
  change: string;
  direction: "up" | "down" | "flat";
  /** 이 값의 기준 시각 (ISO) */
  asOf: string;
  /** 사람이 읽는 기준 표기 — '장 마감 11. 20.' / '마감 11. 21. 06:00' */
  asOfLabel: string;
  /** 출처 기관·매체 */
  source: string;
  sourceUrl: string;
  /** 계산 근거 한 줄 — 퍼센트의 분모 등 (선택) */
  basis?: string;
  /** 묶음 — 마켓보드의 세 줄(국내 · 해외 · 금리·원자재)을 정한다 (v7.0) */
  group?: "kr" | "global" | "rates";
  /** 최근 흐름 — 스파크라인용 숫자(오래된 순, 마지막 값은 현재 값과 같아야 한다). 없으면 막대 없이 값만 그린다 */
  series?: number[];
  /**
   * 이 지표 값의 상태 — 전체 확인 시각(asOf)과 지표 기준일이 다르다는 사실을 배지로 드러낸다.
   *   latest   최신(당일 확인) · close 최근 종가(마지막 거래일 종가) · delayed 지연(기준일이 여러 날 전)
   *   checking 확인 중 · event 정책 결정값(금통위 같은 일정 값)
   */
  status?: IndicatorStatus;
};

export type IndicatorStatus = "latest" | "close" | "delayed" | "checking" | "event";

export const INDICATOR_STATUS_LABEL: Record<IndicatorStatus, string> = {
  latest: "최신",
  close: "최근 종가",
  delayed: "지연",
  checking: "확인 중",
  event: "최근 결정",
};

export type TodayKind = "확인" | "일정" | "지식";

/**
 * 신뢰 메타데이터 — 허브의 모든 카드가 이 네 시각을 가진다.
 *   publishedAt  원문(1차 출처)이 나온 날
 *   fetchedAt    파이프라인이 실제로 수집한 시각 (= 화면의 '기준')
 *   updatedAt    데이터 파일을 마지막으로 갱신한 시각 (허브 전체)
 *   staleAfter   며칠이 지나면 '지난 정보'로 볼지
 */
export type TodayItem = {
  id: string;
  kind: TodayKind;
  /** 사실문 — 제목만 읽어도 무슨 일인지 알 수 있게 */
  title: string;
  /** 왜 내 돈과 관련 있나 — 1문장, 금액/분모 병기 */
  why: string;
  /** 무엇이 / 언제까지 / 누구에게 — 각 1줄, 최대 3개 */
  points: string[];
  /** 원문(1차 출처) 발행일 — YYYY-MM-DD. 상시 안내 페이지처럼 발행일이 없는 자료는 비운다 */
  publishedAt?: string;
  /** 이 내용을 수집·확인한 시각 (파이프라인이 실제 실행 시각을 적는다) = data_as_of */
  asOf: string;
  /** asOf와 같은 값 — 이름을 풀어 쓴 필드 (수집 시각) */
  fetchedAt: string;
  /** 다음 자동 확인 예정 시각 */
  nextCheckAt: string;
  /** 파이프라인 기록 — 실패한 회차면 failed + lastGoodAsOf */
  status: "ok" | "failed";
  lastGoodAsOf?: string;
  /** 1차 출처 */
  sourceLabel: string;
  sourceUrl: string;
  /** 기한이 있는 항목만 — 골든타임과 같은 D-Day 함수를 쓴다 */
  dueDate?: string;
  /** 도구 1개까지 */
  toolHref?: string;
  toolLabel?: string;
  /** 법령·기준일 (있으면 카드 아래에 붙는다) */
  basis?: string;
};

/** 30초 요약 3줄 — 각 줄에 기준 표기를 붙이고, 1차 출처가 있으면 링크를 함께 둔다. */
export type Highlight = { text: string; meta: string; sourceUrl?: string };

/**
 * AI 요약 — label·asOf·sourceUrl이 모두 있어야 화면에 그린다.
 * 하나라도 비면 허브는 AI 요약 없이 나머지만 그린다(빈 칸을 만들지 않는다).
 */
export type AiSummary = {
  label: string;
  asOf: string;
  asOfLabel: string;
  sourceLabel: string;
  sourceUrl: string;
  lines: string[];
  note: string;
};

export type TodayData = {
  /** 허브 전체를 확인한 시각 */
  asOf: string;
  /** 데이터 파일을 마지막으로 갱신한 시각 (= asOf) */
  updatedAt: string;
  /** 화면에 쓰는 갱신 표기 — '11/23 08:25' (그 값을 만든 확인 회차의 실제 실행 시각) */
  updatedAtLabel?: string;
  nextCheckAt: string;
  /** 허브 전체의 파이프라인 기록 — 실패한 회차면 'failed' (카드별 상태는 item.status) */
  status?: "ok" | "failed";
  /** 허브 전체가 실패했을 때 마지막으로 성공한 기준 시각 */
  lastGoodAsOf?: string;
  /** 이 일수를 넘기면 '지난 정보' 라벨 (3일) */
  staleAfterDays: number;
  /**
   * 정기 자동 갱신 파이프라인 연결 여부 (v5.9.2).
   *
   * false면 화면은 '수동 확인'이라고만 말한다 — 아직 06:00·08:20·13:30·19:00 자동 갱신이 붙지 않았는데
   * '하루 네 번 갱신'을 약속하면 그 순간 거짓말이 된다. `scripts/update_today_hub.py`가 실제 실행되면
   * 이 값을 true로 바꾸고, 그때부터 '자동 확인' 문구가 켜진다.
   */
  scheduleConnected: boolean;
  /** 갱신 주기 — 자동 갱신이 연결됐을 때만 화면에 쓴다 */
  cadence: string;
  highlights: Highlight[];
  /** 등락률 분모 등, 스트립 아래 한 줄 */
  stripNote: string;
  indicators: Indicator[];
  items: TodayItem[];
  ai: AiSummary | null;
  /** 대표 도구 — 홈 허브에서 도구로 가는 유일한 큰 버튼 */
  tool: { label: string; cta: string; href: string; note: string };
};

const AS_OF = "2026-12-24T17:00:00+09:00";
const NEXT_CHECK = "2026-12-25T06:20:00+09:00";

/** 등락률 계산 기준 — 퍼센트마다 분모를 다시 쓰지 않고 여기서 한 번 밝힌다. */
const CHANGE_BASIS = "전일 종가 대비";

export const today: TodayData = {
  asOf: AS_OF,
  updatedAt: AS_OF,
  nextCheckAt: NEXT_CHECK,
  status: "ok",
  staleAfterDays: 3,
  scheduleConnected: true,
  updatedAtLabel: "12/24 17:00",
  cadence: "하루 두 번(06:20 · 17:00) 자동 확인",
  stripNote: `등락률은 ${CHANGE_BASIS}입니다. 지표마다 마지막 확인 시각이 다르고, 값은 참고용입니다.`,

  highlights: [
    { text: "12월 24일 코스피는 전일보다 22.99포인트(0.44%) 오른 5,246.43에 마감해 이틀 연속 상승했습니다. 5,293.32에 출발해 장중 5,297.60까지 오른 뒤 5,230.48까지 밀렸지만 기관이 1조 5,442억 원 순매수하며 지수 상승을 이끌었습니다. 외국인과 개인은 각각 3,930억 원, 1조 1,824억 원 순매도했습니다. 코스닥은 3.30포인트(0.45%) 내린 737.23으로 3거래일 연속 하락했습니다. 서울환시 원/달러는 15시 30분 기준 3.5원 내린 1,335.4원에 주간 거래를 마쳤습니다.", meta: "12. 24. 15:30 마감 · 한국거래소·서울환시·연합뉴스" },
    { text: "국고채 3년물은 0.7bp 내린 연 3.456%, 10년물은 1.8bp 내린 연 3.642%로 마감했습니다. 금융위원회는 새도약기금의 대부업권 연체채권 매입가를 장부가액과 기존 매입가(미상환 원금잔액 평균 5%)의 중간 수준으로 올리기로 했습니다. 한빛자산관리대부·제니스자산관리대부·진영자산관리대부 3곳은 총 1조 원(약 16만 건) 규모의 채권을 매각하겠다고 밝혔습니다. 개인연체채권 매입펀드는 2029년 말까지 3년 연장하고, 새도약기금에 매각한 물량만큼만 신규 개인연체채권을 살 수 있는 쿼터제를 도입합니다.", meta: "12. 24. · 금융위원회·금융투자협회·연합뉴스·연합인포맥스" },
    { text: "재정경제부는 2027년 1월 개인투자용 국채를 2,800억 원(3년물 이표채 30억 원, 3년물 복리채 70억 원, 5년물 500억 원, 10년물 1,800억 원, 20년물 400억 원) 발행한다고 밝혔습니다. 청약은 1월 11~15일입니다. 12월 24일 미국 증시는 오후 1시(미국 동부)에 조기 폐장하고 25일은 성탄절로 한국과 미국 증시가 모두 쉽니다. 도널드 트럼프 미국 대통령은 대중 반도체 수출통제 강화법안에 대해 대규모 무역전쟁을 초래할 수 있다며 거부권 행사 가능성을 열어 두었고, 서명 또는 거부권 시한은 1월 1일입니다.", meta: "12. 24. 17:00 기준 · 재정경제부·미 의회 기록·월스트리트저널·연합뉴스" },
  ],

  indicators: [
    {
      id: "kospi",
      status: "latest",
      name: "코스피",
      value: "5,246.43",
      change: "+0.44%",
      direction: "up",
      asOf: "2026-12-24T15:30:00+09:00",
      asOfLabel: "장 마감 12. 24.",
      source: "한국거래소(연합뉴스·시장 흐름 수집)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261224123251008",
      basis: "전일 종가 5,223.44 대비 22.99포인트(+0.44%) 상승 마감 · 5,293.32에 출발해 장중 5,297.60까지 오른 뒤 5,230.48까지 밀렸습니다 · 기관 1조 5,442억 원 순매수(금융투자 6,003억 원·사모 5,568억 원·투신 2,717억 원), 외국인 3,930억 원·개인 1조 1,824억 원 순매도 · 코스피200 선물시장에서 외국인 2,470억 원 순매도 · 거래대금 10조 3,798억 원(12월 하루 평균 약 16조 원) · 유가증권시장 상승 368종목·하락 490종목 · IT서비스 3.04%·통신 1.90%·증권 1.69% 강세, 금속 -2.92%·기계·장비 -1.40%·제약 -1.33% 약세 · 삼성전자 +1.60%, SK하이닉스 +0.08%, 현대차 +3.16%",
      group: "kr",
      series: [5260.88, 5351.09, 5064.32, 5131.24, 5010.04, 5039.69, 5153.66, 5150.48, 5290.34, 5173.41, 5223.44, 5246.43],
    },
    {
      id: "kosdaq",
      status: "latest",
      name: "코스닥",
      value: "737.23",
      change: "-0.45%",
      direction: "down",
      asOf: "2026-12-24T15:30:00+09:00",
      asOfLabel: "장 마감 12. 24.",
      source: "한국거래소(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261224123251008",
      basis: "전일 종가 740.53 대비 3.30포인트(-0.45%) 하락 마감 · 746.56에 출발해 장중 748.84까지 올랐다가 733.91까지 밀렸습니다 · 외국인 338억 원·개인 588억 원 순매수, 기관 507억 원 순매도 · 거래대금 7조 1,017억 원 · 3거래일 연속 하락 · 보로노이 -3.30%, 에이비엘바이오 -3.28%, 휴젤 -3.21% 약세, 레인보우로보틱스 +2.10%, 로보티즈 +1.92% 강세 · 신규 상장 제논 +185.63%",
      group: "kr",
      series: [724.63, 733.78, 707.88, 734.17, 740.52, 732.52, 743.46, 746.92, 759.19, 744.27, 740.53, 737.23],
    },
    {
      id: "usdkrw",
      status: "latest",
      name: "원/달러",
      value: "1,335.4",
      change: "-3.5원",
      direction: "down",
      asOf: "2026-12-24T15:30:00+09:00",
      asOfLabel: "서울환시 마감 12. 24.",
      source: "서울외환시장(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261224123251008",
      basis: "전일 종가 1,338.9원 대비 3.5원 내린 1,335.4원(15시 30분 주간 거래 종가) · 12월 21일 1,332.4원, 22일 1,339.3원, 23일 1,338.9원으로 1,330원대에서 등락했습니다 · 일부 보도는 내림 폭을 3.6원으로 표기했으나 전일 종가 1,338.9원과의 차이는 3.5원입니다",
      group: "kr",
      series: [1320.2, 1319.9, 1321.2, 1327.7, 1344.4, 1350, 1344.8, 1338.1, 1332.4, 1339.3, 1338.9, 1335.4],
    },
    {
      id: "sp500",
      status: "close",
      name: "S&P500",
      value: "7,378.44",
      change: "+0.82%",
      direction: "up",
      asOf: "2026-12-24T06:00:00+09:00",
      asOfLabel: "마감 12. 24. 06:00",
      source: "S&P 500(Yahoo Finance·CNBC·MarketWatch·RTTNews)",
      sourceUrl: "https://finance.yahoo.com/quote/%5EGSPC/",
      basis: "12월 23일(현지) 정규장 마감 7,378.44(+60.37포인트, +0.82%) · 장중 7,301.82~7,380.31 · 다우산업 50,106.46(+325.23포인트, +0.65%), 나스닥종합 25,028.96(+282.98포인트, +1.14%), 러셀2000 2,688.78(+0.45%) · 미국과 중국이 부산 합의 무역휴전을 1월 10일에서 7월 10일까지 6개월 연장했다고 재무부와 무역대표부가 발표했습니다 · CNBC·MarketWatch·RTTNews·Yahoo Finance 값이 일치합니다",
      group: "global",
      series: [7257.08, 7258.07, 7046.57, 7066.17, 6984.58, 6893.46, 6974.08, 7196.6, 7301.33, 7349.16, 7318.07, 7378.44],
    },
    {
      id: "nasdaq",
      status: "close",
      name: "나스닥",
      value: "25,028.96",
      change: "+1.14%",
      direction: "up",
      asOf: "2026-12-24T06:00:00+09:00",
      asOfLabel: "마감 12. 24. 06:00",
      source: "Nasdaq Composite(Yahoo Finance·CNBC·MarketWatch·RTTNews)",
      sourceUrl: "https://finance.yahoo.com/quote/%5EIXIC/",
      basis: "12월 23일(현지) 정규장 마감 25,028.96(+282.98포인트, +1.14%) · 한 달 만의 최고 종가 · 필라델피아 반도체지수(SOX) 9,831.26(+168.63포인트, +1.75%), 장중 9,499.32~9,857.63 · 엔비디아가 4%대 상승하며 전날 4.60% 하락을 되돌렸고 브로드컴도 3% 가까이 올랐습니다 · S&P 글로벌은 12월 22일 엔비디아 장기 신용등급을 AA에서 AA-로 낮추고 전망을 부정적으로 제시했습니다",
      group: "global",
      series: [24026.1, 24063.38, 23334.34, 23587.96, 23308.75, 23106.43, 23448.5, 24420.18, 24888.18, 25017.28, 24745.98, 25028.96],
    },
    {
      id: "vix",
      status: "close",
      name: "VIX",
      value: "15.75",
      change: "-9.22%",
      direction: "down",
      asOf: "2026-12-24T06:00:00+09:00",
      asOfLabel: "마감 12. 24. 06:00",
      source: "Cboe 변동성지수(Cboe·Yahoo Finance·MetaCap)",
      sourceUrl: "https://www.cboe.com/us/indices/dashboard/VIX/",
      basis: "12월 23일(현지) 마감 15.75(-1.60포인트, -9.22%) · 전일 17.35에서 내렸습니다 · 장중 15.75~17.50 · 제공처에 따라 15.68~15.83으로 표시해 소수점 둘째 자리에서 갈립니다",
      group: "global",
      series: [23.28, 21.59, 20.73, 26.23, 23.32, 25.4, 23.77, 20.38, 17.39, 17.01, 17.35, 15.75],
    },
    {
      id: "us10y",
      status: "close",
      name: "미 국채 10년",
      value: "5.03%",
      change: "+0.01%p",
      direction: "up",
      asOf: "2026-12-24T06:00:00+09:00",
      asOfLabel: "마감 12. 24. 06:00",
      source: "미국 국채 10년물(미 재무부·CNBC)",
      sourceUrl: "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&field_tdr_date_value=2026",
      basis: "12월 23일(현지) 미 재무부 일일 국채수익률 5.03%(전일 5.02% 대비 0.01%p 상승) · 2년 4.86%(+0.01%p), 5년 4.87%, 30년 5.42% · CNBC는 10년물 5.02%, 2년물 4.863%, 30년물 5.415%로 보도해 제공처마다 소수점 셋째 자리에서 갈립니다 · 2년물과 10년물의 금리 차이는 0.17%p입니다",
      group: "rates",
      series: [5.006, 5.024, 4.94, 4.93, 4.9, 4.84, 4.895, 4.989, 4.98, 5.02, 5.02, 5.03],
    },
    {
      id: "ktb3y",
      status: "latest",
      name: "국고채 3년",
      value: "3.456%",
      change: "-0.7bp",
      direction: "down",
      asOf: "2026-12-24T16:00:00+09:00",
      asOfLabel: "12. 24. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스·연합인포맥스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261224142451008",
      basis: "전일 3.463% 대비 0.7bp 하락 · 4월 23일(3.458%) 이후 8개월 만의 최저치를 이어갔습니다 · 기준금리 3.25%와의 차이는 0.206%p입니다 · 2년 3.563%(+0.4bp), 5년 3.543%(-1.4bp), 10년 3.642%(-1.8bp), 20년 3.870%(-0.5bp), 30년 3.853%(-0.9bp), 50년 3.818%(-0.6bp) · 외국인은 3년 국채선물 1,050계약 순매도, 10년 국채선물 853계약 순매수 · 미래대응기금의 회사채 등 크레딧물 수급 기대가 강세 요인으로 꼽혔습니다",
      group: "rates",
      series: [3.622, 3.685, 3.674, 3.693, 3.739, 3.704, 3.682, 3.555, 3.51, 3.543, 3.475, 3.463, 3.456],
    },
    {
      id: "ktb10y",
      status: "latest",
      name: "국고채 10년",
      value: "3.642%",
      change: "-1.8bp",
      direction: "down",
      asOf: "2026-12-24T16:00:00+09:00",
      asOfLabel: "12. 24. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스·연합인포맥스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261224142451008",
      basis: "전일 3.660% 대비 1.8bp 하락 · 3년물과의 금리 차이는 0.186%p입니다 · 20년 3.870%(-0.5bp), 30년 3.853%(-0.9bp), 50년 3.818%(-0.6bp) · 무보증 3년 회사채 AA- 4.143%(-0.7bp), CD 91일물 3.420%(보합) · 이날 국고채 금리는 오전에 대체로 오르다 오후 들어 하락 전환했습니다",
      group: "rates",
      series: [3.79, 3.832, 3.841, 3.86, 3.93, 3.878, 3.843, 3.642, 3.645, 3.677, 3.651, 3.66, 3.642],
    },
    {
      id: "base-rate",
      status: "event",
      name: "기준금리",
      value: "3.25%",
      change: "+0.25%p",
      direction: "up",
      asOf: "2026-11-26T10:00:00+09:00",
      asOfLabel: "11. 26. 금통위",
      source: "한국은행",
      sourceUrl: "https://www.bok.or.kr/portal/bbs/P0000559/view.do?depth=200690&menuNo=200690&nttId=11067084&oldMenuNo=201150&programType=newsData&relate=Y",
      basis: "7월 2.75%·8월 3.00%에 이은 올해 세 번째 인상(누적 0.75%p) · 금통위원 5명 찬성, 황건일·이수형 위원은 3.00% 동결 소수의견 · 6개월 뒤 금리 전망은 21개 점 중 3.75%가 7개·3.50%가 8개·3.25%가 6개로 중간값이 3.50%입니다 · 올해·내년 성장률 전망 3.9%·4.1%, 소비자물가 2.7%·2.4%",
      group: "rates",
      series: [2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.75, 3.0, 3.0, 3.0, 3.0, 3.25],
    },
  ],

  items: [
    {
      id: "week-ahead-1123",
      kind: "일정",
      title: "12월 28일이 결산배당 마지막 매수일, 30일이 올해 마지막 거래일입니다",
      why: "배당기준일을 12월 31일로 둔 종목은 28일까지 사야 결산배당을 받습니다. 해외주식 양도세는 미국 현지 12월 29일 매도분이 2026년 귀속 마지막이고, 연금저축·IRP 900만 원 세액공제 납입은 31일까지입니다.",
      points: [
        "국내 증시 — 25일 성탄절 휴장, 28일 결산배당 마지막 매수일, 29일 배당락일, 30일 올해 마지막 거래일, 31일 연말 휴장. 새해 첫 거래일은 2027년 1월 4일 오전 10시입니다",
        "해외주식 양도세 — 미국 현지 12월 29일 매도분이 국내 결제일 12월 31일로 잡혀 2026년 귀속 마지막입니다. 한국시간으로는 12월 30일 오전 9시 50분(토스증권 기준, 증권사마다 다름)까지입니다",
        "미국 증시 — 24일 오후 1시(미국 동부) 조기 폐장, 25일 성탄절 휴장. 채권시장은 24일 오후 2시에 닫고 31일에도 오후 2시에 조기 폐장합니다",
      ],
      publishedAt: "2026-12-17",
      asOf: "2026-12-24T17:00:00+09:00",
      fetchedAt: "2026-12-24T17:00:00+09:00",
      nextCheckAt: "2026-12-25T06:20:00+09:00",
      status: "ok",
      sourceLabel: "한국거래소 연말 시장 일정·토스증권 공지·NYSE (2026. 12. 23. 확인)",
      sourceUrl: "https://www.etoday.co.kr/news/view/2664649",
      toolHref: "/calendar",
      toolLabel: "골든타임 12월 보기",
      basis: "배당락일 12월 29일은 12월 31일을 배당기준일로 정한 기업에 적용되며, 배당기준일을 연초로 옮긴 기업은 해당 공시를 따라야 합니다. 해외주식 양도세는 국내 결제일을 기준으로 귀속 연도를 정하고 증권사별 마감 시각이 다릅니다",
    },
    {
      id: "unclaimed-pension-1710",
      kind: "확인",
      title: "몰라서 못 찾은 퇴직연금이 아직 1,710억원 남아 있습니다",
      why: "회사가 갑자기 문을 닫아 퇴직연금을 받지 못한 7만 6,108명의 적립금 1,710억 3,000만원이 퇴직연금사업자에 그대로 보관돼 있습니다. 한 사람당 평균 약 225만원꼴입니다.",
      points: [
        "무엇이 — 고용노동부·금융위원회·금감원이 퇴직연금사업자·협회와 함께 12월부터 미청구 퇴직연금 찾아주기 캠페인을 시작했습니다. 우편, 문자, 카카오 알림톡 같은 모바일 전자고지로 보유 사실과 수령 방법을 알려 줍니다",
        "확인 — 금융결제원 계좌정보통합관리서비스(payinfo.or.kr)에서 금융정보조회, 미청구퇴직연금조회, 본인인증 순서로 내 보유 여부와 관리 사업자를 언제든 조회할 수 있습니다",
        "수령 — 퇴직연금사업자 35곳 중 30곳이 비대면 청구를 받습니다. 사업자 홈페이지나 앱에서 신청하고 증빙서류를 온라인으로 내면 은행에 가지 않아도 되고, 나머지 5곳은 2027년 6월까지 도입합니다",
      ],
      publishedAt: "2026-12-01",
      asOf: "2026-12-24T17:00:00+09:00",
      fetchedAt: "2026-12-24T17:00:00+09:00",
      nextCheckAt: "2026-12-25T06:20:00+09:00",
      status: "ok",
      sourceLabel: "금융위원회·고용노동부·금융감독원 보도자료 (2026. 12. 1.)",
      sourceUrl: "https://www.fsc.go.kr/no010101/88279",
      basis: "적립금과 인원은 2026년 9월 말 기준입니다. 2026년 1~9월에 461억 3,000만원(6,868명)을 환급했고, 남은 적립금은 2025년 말 1,602억 4,000만원보다 107억 9,000만원 늘었습니다. 2027년 6월부터는 상속인 금융거래조회 서비스에서도 퇴직연금 가입 여부를 볼 수 있게 준비 중입니다",
    },
    {
      id: "pension-limit-2026",
      kind: "일정",
      title: "12월 31일까지 넣은 연금저축·IRP만 올해 세액공제를 받습니다",
      why: "900만원을 채우면 최대 148만 5,000원(공제율 16.5%, 지방소득세 포함)만큼 세금이 줄어듭니다. 1,000만원을 넣어도 공제는 900만원까지입니다.",
      points: [
        "무엇이 — 연금저축 600만원, IRP를 합쳐 900만원까지 공제 대상입니다",
        "누구에게 — 총급여에 따라 공제율이 16.5%와 13.2%로 갈립니다",
        "확인 — 금융사 마감 시각을 피해 12월 29~30일에 이체를 마칩니다",
      ],
      publishedAt: "2026-07-01",
      asOf: "2026-12-24T17:00:00+09:00",
      fetchedAt: "2026-12-24T17:00:00+09:00",
      nextCheckAt: "2026-12-25T06:20:00+09:00",
      status: "ok",
      sourceLabel: "소득세법 제59조의3 (연금계좌세액공제)",
      sourceUrl: "https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1032880515",
      dueDate: "2026-12-31",
      basis: "세액공제는 산출세액에서 빼는 방식이라, 세액이 적은 해에는 한도만큼 세금이 줄지 않습니다",
    },
    {
      id: "silson-switch-2026",
      kind: "일정",
      title: "11월 23일부터 1·2세대 실손 전환·선택형 할인 신청이 시작됐습니다",
      why: "1세대 계약자는 전환하면 월 17만 6,982원이 2만 1,620원이 됩니다(연 212만 4,000원 → 25만 9,000원, 60대 여성·6개 손보사 예시).",
      points: [
        "무엇이 — 5세대로 바꾸면 3년간 5세대 보험료의 50% 할인, 계약을 그대로 두면 고른 항목만 빼고 최대 37% 할인",
        "언제까지 — 계약전환 할인 신청은 2027년 5월 22일까지, 선택형 할인 특약은 기한 없음. 청약철회는 전환 후 3개월은 조건 없이, 3~6개월은 보험사고가 없을 때만 할 수 있습니다",
        "누구에게 — 2013년 3월 이전 가입·재가입 조건이 없는 실손 계약",
      ],
      publishedAt: "2026-11-19",
      asOf: "2026-12-24T17:00:00+09:00",
      fetchedAt: "2026-12-24T17:00:00+09:00",
      nextCheckAt: "2026-12-25T06:20:00+09:00",
      status: "ok",
      sourceLabel: "금융위원회 보도자료 (2026. 11. 19.)",
      sourceUrl: "https://www.fsc.go.kr/no010101/88173",
      dueDate: "2027-05-22",
      toolHref: "/apps/silson-compare/run",
      toolLabel: "내 실손 세대 비교 열기",
      basis: "철회하면 50% 할인은 다시 받을 수 없고, 재전환은 심사 대상입니다. 보장·할인율은 보험사와 선택 조건에 따라 다릅니다",
    },
  ],

  ai: {
    label: "AI 정리",
    asOf: "2026-12-24T17:00:00+09:00",
    asOfLabel: "기준 12. 24. 17:00",
    sourceLabel: "한국거래소 · 서울환시 · 금융위원회 · 재정경제부 · 한국은행 · 연합뉴스 (12. 24. 17:00 확인)",
    sourceUrl: "https://www.yna.co.kr/view/AKR20261224123251008",
    lines: [
      "시장: 12월 24일 코스피는 22.99포인트(0.44%) 오른 5,246.43, 코스닥은 3.30포인트(0.45%) 내린 737.23에 마감했습니다. 유가증권시장에서 기관이 1조 5,442억 원 순매수했고 외국인 3,930억 원·개인 1조 1,824억 원 순매도했습니다. 삼성전자는 1.60%, SK하이닉스는 0.08% 올랐고 현대차는 3.16% 상승했습니다. 서울환시 원/달러는 15시 30분 기준 3.5원 내린 1,335.4원에 주간 거래를 마쳤습니다. 12월 23일(현지) 뉴욕증시는 S&P500 7,378.44(0.82% 상승), 나스닥종합 25,028.96(1.14% 상승), 다우산업 50,106.46(0.65% 상승)으로 마감했고, 12월 24일 미국 증시는 오후 1시(미국 동부)에 조기 폐장합니다.",
      "금리·정책: 국고채 3년물은 0.7bp 내린 연 3.456%, 10년물은 1.8bp 내린 연 3.642%로 마감했고 2년물은 0.4bp 오른 3.563%였습니다. 금융위원회는 새도약기금 대부업권 채권 매입가를 장부가액과 기존 매입가의 중간 수준으로 올리고, 개인연체채권 매입펀드를 2029년 말까지 연장하며, 새도약기금에 매각한 물량만큼만 신규 개인연체채권을 매입하는 쿼터제를 도입하기로 했습니다. 재정경제부는 2027년 1월 개인투자용 국채 2,800억 원 발행 계획을 발표했습니다(청약 1월 11~15일). 한국은행 12월 소비자심리지수는 102.0으로 전월보다 1.1포인트 내렸고, 은행연합회는 대출모집인 5만 9천여 명의 개인정보가 외부 침해로 유출됐다고 밝혔습니다.",
      "세계·AI·일정: 도널드 트럼프 미국 대통령은 대중 반도체 수출통제 강화법안이 대규모 무역전쟁을 초래할 수 있다며 거부권 행사 가능성을 열어 두었고, 서명 또는 거부권 시한은 1월 1일입니다. 미·중은 내년 1월 10일 만료되는 무역휴전을 7월 10일까지 6개월 연장하기로 했습니다. 뉴욕타임스는 스페이스X가 내년 2,500억 달러(약 334조 5,000억 원)어치의 엔비디아 AI 칩을 구매할 전망이라고 보도했습니다. 25일은 성탄절로 한국과 미국 증시가 모두 쉬며, 28일 결산배당 마지막 매수일, 29일 배당락과 미국 주식 2026년 귀속 마지막 매도일(한국시간 12월 30일 오전 9시 50분), 30일 국내 마지막 거래일, 31일 연금저축·IRP 납입 마감입니다.",
    ],
    note: "AI가 정리한 요약이며 원문과 다를 수 있습니다. 판단의 근거는 원문 출처로 확인하세요.",
  },

  tool: {
    label: "연금·IRP 세액공제 계산기",
    cta: "올해 세액공제액 계산하기",
    href: "/apps/pension-tax/run",
    note: "남은 한도와 예상 환급액을 브라우저에서 계산합니다 · 소득세법 제59조의3 기준",
  },
};

/** 두 ISO 시각이 서울 날짜로 며칠 차이인지 (앞이 더 이르면 양수) */
function seoulDayDiff(laterIso: string, earlierIso: string): number {
  const day = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return Math.round((Date.parse(day(laterIso)) - Date.parse(day(earlierIso))) / 86400000);
}

/**
 * 지표 하나의 상태 — 명시한 status가 있으면 그대로, 없으면 전체 확인 시각과 지표 기준일을 비교해 정한다.
 *   · 전체 확인이 실패했으면 '확인 중'
 *   · 기준일이 2일 이상 앞서면 '지연'
 *   · 같은 날 오전 9시 전이면 '최근 종가', 그 밖의 당일 값은 '최신'
 */
export function indicatorStatusOf(ind: Indicator, data: TodayData = today): IndicatorStatus {
  if (ind.status) return ind.status;
  if (data.status === "failed" || !ind.asOf) return "checking";
  const diff = seoulDayDiff(data.asOf, ind.asOf);
  if (diff >= 2) return "delayed";
  if (diff <= 0) {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", hour12: false }).format(new Date(ind.asOf)),
    );
    return hour < 9 ? "close" : "latest";
  }
  return "close";
}

/** 지표 기준일이 전체 확인 시각보다 며칠 앞서는지(서울 날짜 기준) */
export function indicatorLagDays(ind: Indicator, data: TodayData = today): number {
  return Math.max(0, seoulDayDiff(data.asOf, ind.asOf));
}

/** '2026. 11. 21. 14:00' — 화면에 쓰는 기준 시각 표기 (24시간제) */
export function hubStamp(value: string | Date = today.asOf): string {
  const d = value instanceof Date ? value : new Date(value);
  const ymd = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  })
    .format(d)
    .replace(/\s/g, " ")
    .replace(/\.$/, "");
  const hhmm = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(d)
    .replace(/^24/, "00");
  return `${ymd}. ${hhmm}`;
}

/**
 * 허브 아래 고지 — 자동 갱신이 연결됐는지에 따라 말이 달라진다 (v5.9.2).
 *
 * 연결 전에는 '수동 확인'임을 숨기지 않는다. 연결 뒤에는 등록된 네 회차(06:00·08:20·13:30·19:00)를 그대로 말한다.
 */
export function hubNotice(data: Pick<TodayData, "asOf" | "scheduleConnected"> = today): string {
  if (!data.scheduleConnected) {
    return `이 사이트의 금융 정보는 아직 정기 자동 갱신에 연결되지 않았습니다. ${hubStamp(
      data.asOf
    )} 수동 확인 값이고, 정기 자동 갱신 연결 준비 중입니다. 카드마다 마지막 확인 시각을 함께 표시합니다.`;
  }
  return "이 사이트의 금융 정보는 하루 두 번(06:20 · 17:00) 자동으로 확인해 갱신합니다. 카드마다 마지막 확인 시각을 함께 표시합니다.";
}

/**
 * 화면 상단 한 줄 (v5.9.2 · v9.4.0 문구 분리)
 *   연결 전 — '2026. 11. 21. 14:00 수동 확인'
 *   연결 뒤 — '지표 확인 2026. 11. 21. 14:00 · 하루 두 번(06:20 · 17:00) 자동 확인'
 *
 * v9.4.0(2026-11-24 전수 감사 W10) — 이 시각은 **지표를 확인한 시각**이지 콘텐츠 기준일이 아니다.
 *   같은 화면의 '기준일 2026. 11. 24.'(글·도구 기준일)와 나란히 놓이면 기준일이 두 개로 갈라져 보인다.
 *   그래서 여기서만 '기준'을 쓰지 않고 '지표 확인'으로 밝힌다 — '기준일'은 글·도구의 확인 날짜 전용.
 */
export function hubBasisLine(data: TodayData = today): string {
  const stamp = hubStamp(data.asOf);
  if (!data.scheduleConnected) return `${stamp} 수동 확인`;
  return `지표 확인 ${stamp} · ${data.cadence}`;
}
