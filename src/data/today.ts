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

const AS_OF = "2026-12-23T06:20:00+09:00";
const NEXT_CHECK = "2026-12-23T17:00:00+09:00";

/** 등락률 계산 기준 — 퍼센트마다 분모를 다시 쓰지 않고 여기서 한 번 밝힌다. */
const CHANGE_BASIS = "전일 종가 대비";

export const today: TodayData = {
  asOf: AS_OF,
  updatedAt: AS_OF,
  nextCheckAt: NEXT_CHECK,
  status: "ok",
  staleAfterDays: 3,
  scheduleConnected: true,
  updatedAtLabel: "12/23 06:20",
  cadence: "하루 두 번(06:20 · 17:00) 자동 확인",
  stripNote: `등락률은 ${CHANGE_BASIS}입니다. 지표마다 마지막 확인 시각이 다르고, 값은 참고용입니다.`,

  highlights: [
    { text: "12월 22일(현지) 뉴욕증시는 S&P500이 31.09포인트(-0.42%) 내린 7,318.07, 나스닥이 271.30포인트(-1.08%) 내린 24,745.98로 마감해 4거래일 연속 상승을 마쳤습니다. 필라델피아 반도체지수(SOX)는 462.98포인트(-4.57%) 내린 9,662.64였고, 엔비디아는 4.60% 내린 134.93달러에 마감했습니다. 미 국채 10년물 금리는 5.02%로 전일과 같았고 VIX는 17.35(+2.06%)로 올랐습니다. 12월 컨퍼런스보드 소비자신뢰지수는 92.2로 전달(102.4)보다 10.2포인트 내렸습니다. 서울환시 원/달러는 12월 22일 1,339.3원(+6.9원)으로 마감했습니다.", meta: "12. 23. 06:00 마감 · 뉴욕증시·미 재무부·Cboe·서울환시·CNBC·AP" },
    { text: "12월 23일(수) 오전 10시 정부가 제2차 공공기관 지방이전 계획을, 11시 한국은행이 금융안정보고서(최근 금리상승이 금융시스템 안정에 미치는 영향)를 발표합니다. 밤 10시 30분에는 미국 11월 PCE 물가와 3분기 GDP 확정치, 11월 내구재 주문이 나옵니다. 24일 새벽 6시 한국은행 12월 소비자동향조사가 이어지고, 25일은 성탄절로 한국과 미국 증시가 모두 쉬며, 연금저축·IRP 합산 900만 원 세액공제 납입은 12월 31일까지 마쳐야 합니다.", meta: "12. 23. 06:20 기준 · 국토교통부·한국은행·미 BEA·연합뉴스" },
    { text: "미국 상원과 하원이 통과한 수출통제현대화법(S. 6088)은 한국시간 12월 23일 06시 기준 백악관 송부와 트럼프 대통령의 서명·거부권 행사가 확인되지 않았습니다. 중국 상무부는 22일 서명되면 단호히 대응하겠다고 밝혔고, 유럽연합과 일본 등 동맹국도 반도체 제조장비 통제 확대에 우려를 보냈습니다. S&P 글로벌은 22일 엔비디아의 장기 신용등급을 AA에서 AA-로 낮추며 수출통제 위반 가능성과 진행 중인 조사를 하방 위험으로 꼽았습니다. 앤스로픽은 12월 21일 Claude Opus 5.6과 Sonnet 5.6을 공개했고, 오픈AI도 사이버보안 연구용 GPT-6.2 Cyber를 발표했습니다.", meta: "12. 23. 06:00 기준 · 미 의회 기록·Semafor·중국 상무부·S&P 글로벌·Anthropic·CNBC" },
  ],

  indicators: [
    {
      id: "kospi",
      status: "latest",
      name: "코스피",
      value: "5,173.41",
      change: "-2.21%",
      direction: "down",
      asOf: "2026-12-22T15:30:00+09:00",
      asOfLabel: "장 마감 12. 22.",
      source: "한국거래소(연합뉴스·시장 흐름 수집)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261222137751008",
      basis: "전일 종가 5,290.34 대비 116.93포인트(-2.21%) 하락 마감 · 5,261.63에 출발해 장 내내 낙폭을 키웠습니다 · 외국인 1조 1,357억 원 순매도(13거래일 연속), 개인 1조 44억 원·기관 61억 원 순매수 · 코스피200 선물시장에서 외국인 1,927억 원 순매도 · 상승 486종목·하락 377종목·보합 45종목",
      group: "kr",
      series: [5223.94, 5328.41, 5260.88, 5351.09, 5064.32, 5131.24, 5010.04, 5039.69, 5153.66, 5150.48, 5290.34, 5173.41],
    },
    {
      id: "kosdaq",
      status: "latest",
      name: "코스닥",
      value: "744.27",
      change: "-1.97%",
      direction: "down",
      asOf: "2026-12-22T15:30:00+09:00",
      asOfLabel: "장 마감 12. 22.",
      source: "한국거래소(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261222137751008",
      basis: "전일 종가 759.19 대비 14.92포인트(-1.97%) 하락 마감 · 759.56에 출발해 하락 반전한 뒤 낙폭을 키웠습니다 · 외국인과 기관이 각각 1,499억 원 순매도, 개인 3,168억 원 순매수 · 거래대금 7조 134억 원",
      group: "kr",
      series: [707.27, 729.53, 724.63, 733.78, 707.88, 734.17, 740.52, 732.52, 743.46, 746.92, 759.19, 744.27],
    },
    {
      id: "usdkrw",
      status: "latest",
      name: "원/달러",
      value: "1,339.3",
      change: "+6.9원",
      direction: "up",
      asOf: "2026-12-22T15:30:00+09:00",
      asOfLabel: "서울환시 마감 12. 22.",
      source: "서울외환시장(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261222137751008",
      basis: "전일 종가 1,332.4원 대비 6.9원 오른 1,339.3원(15:30 기준) · 미국의 대중 반도체 수출통제 강화와 외국인 순매도가 이어지며 원화가 약세를 보였습니다",
      group: "kr",
      series: [1322.7, 1314.4, 1320.2, 1319.9, 1321.2, 1327.7, 1344.4, 1350, 1344.8, 1338.1, 1332.4, 1339.3],
    },
    {
      id: "sp500",
      status: "close",
      name: "S&P500",
      value: "7,318.07",
      change: "-0.42%",
      direction: "down",
      asOf: "2026-12-23T06:00:00+09:00",
      asOfLabel: "마감 12. 23. 06:00",
      source: "S&P 500(Yahoo Finance·CNBC·AP·RTTNews)",
      sourceUrl: "https://finance.yahoo.com/quote/%5EGSPC/",
      basis: "12월 22일(현지) 정규장 마감 7,318.07(-31.09포인트, -0.42%) · 4거래일 연속 상승 뒤 첫 하락 · 장중 7,322.54~7,277.36 · 다우 49,781.23(-18.60포인트, -0.04%), 러셀2000 2,676.88(-0.70%) · CNBC·AP·RTTNews·Yahoo Finance 값이 일치합니다",
      group: "global",
      series: [7222.54, 7257.08, 7258.07, 7046.57, 7066.17, 6984.58, 6893.46, 6974.08, 7196.6, 7301.33, 7349.16, 7318.07],
    },
    {
      id: "nasdaq",
      status: "close",
      name: "나스닥",
      value: "24,745.98",
      change: "-1.08%",
      direction: "down",
      asOf: "2026-12-23T06:00:00+09:00",
      asOfLabel: "마감 12. 23. 06:00",
      source: "Nasdaq Composite(Yahoo Finance·CNBC·AP·RTTNews)",
      sourceUrl: "https://finance.yahoo.com/quote/%5EIXIC/",
      basis: "12월 22일(현지) 정규장 마감 24,745.98(-271.30포인트, -1.08%) · 4거래일 연속 상승 뒤 하락 · 필라델피아 반도체지수(SOX) 9,662.64(-462.98포인트, -4.57%), 러셀2000 2,676.88(-0.70%) · 엔비디아 -4.60%, AMD -5.80%, 브로드컴 -2.71%, 마이크론 -3.26% · S&P 글로벌이 엔비디아 장기 신용등급을 AA에서 AA-로 낮췄습니다",
      group: "global",
      series: [23826.04, 24026.1, 24063.38, 23334.34, 23587.96, 23308.75, 23106.43, 23448.5, 24420.18, 24888.18, 25017.28, 24745.98],
    },
    {
      id: "vix",
      status: "close",
      name: "VIX",
      value: "17.35",
      change: "+2.06%",
      direction: "up",
      asOf: "2026-12-23T06:00:00+09:00",
      asOfLabel: "마감 12. 23. 06:00",
      source: "Cboe 변동성지수(Cboe·Yahoo Finance·InsiderFinance)",
      sourceUrl: "https://www.cboe.com/us/indices/dashboard/VIX/",
      basis: "12월 22일(현지) 마감 17.35(+0.35포인트, +2.06%) · 전일 17.00에서 올랐습니다 · 장중 17.08~18.22 · Cboe 기준이며 일부 제공처는 17.30~17.38로 표시합니다",
      group: "global",
      series: [21.87, 23.28, 21.59, 20.73, 26.23, 23.32, 25.4, 23.77, 20.38, 17.39, 17.01, 17.35],
    },
    {
      id: "us10y",
      status: "close",
      name: "미 국채 10년",
      value: "5.02%",
      change: "0.00%p",
      direction: "flat",
      asOf: "2026-12-23T06:00:00+09:00",
      asOfLabel: "마감 12. 23. 06:00",
      source: "미국 국채 10년물(미 재무부·CNBC)",
      sourceUrl: "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&field_tdr_date_value=2026",
      basis: "12월 22일(현지) 미 재무부 일일 국채수익률 5.02%(전일 5.02%와 같음) · 2년 4.85%(-0.01%p), 5년 4.86%, 30년 5.41% · CNBC는 10년물 5.011%, 2년물 4.848%, 30년물 5.409%로 보도해 제공처마다 소수점 셋째 자리에서 갈립니다 · 2년물과 10년물의 금리 차이는 0.17%p입니다",
      group: "rates",
      series: [5.02, 5.006, 5.024, 4.94, 4.93, 4.9, 4.84, 4.895, 4.989, 4.98, 5.02, 5.02],
    },
    {
      id: "ktb3y",
      status: "latest",
      name: "국고채 3년",
      value: "3.543%",
      change: "+3.3bp",
      direction: "up",
      asOf: "2026-12-18T16:00:00+09:00",
      asOfLabel: "12. 18. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261218142500008",
      basis: "전일 3.510% 대비 3.3bp 상승 · 2년 3.629%(+1.4bp), 5년 3.611%(+5.1bp), 10년 3.677%(+3.2bp), 20년 3.899%(+2.3bp), 30년 3.886%(+2.3bp) 등 전 구간 상승",
      group: "rates",
      series: [3.64, 3.583, 3.622, 3.685, 3.674, 3.693, 3.739, 3.704, 3.682, 3.555, 3.51, 3.543],
    },
    {
      id: "ktb10y",
      status: "latest",
      name: "국고채 10년",
      value: "3.677%",
      change: "+3.2bp",
      direction: "up",
      asOf: "2026-12-18T16:00:00+09:00",
      asOfLabel: "12. 18. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261218142500008",
      basis: "전일 3.645% 대비 3.2bp 상승 · 주간으로는 3년물이 1.2bp 하락했고 10년물은 3.5bp 상승했습니다",
      group: "rates",
      series: [3.819, 3.761, 3.79, 3.832, 3.841, 3.86, 3.93, 3.878, 3.843, 3.642, 3.645, 3.677],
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
      asOf: "2026-12-23T06:20:00+09:00",
      fetchedAt: "2026-12-23T06:20:00+09:00",
      nextCheckAt: "2026-12-23T17:00:00+09:00",
      status: "ok",
      sourceLabel: "금융위원회 보도자료 (2026. 11. 19.)",
      sourceUrl: "https://www.fsc.go.kr/no010101/88173",
      dueDate: "2027-05-22",
      toolHref: "/apps/silson-compare/run",
      toolLabel: "내 실손 세대 비교 열기",
      basis: "철회하면 50% 할인은 다시 받을 수 없고, 재전환은 심사 대상입니다. 보장·할인율은 보험사와 선택 조건에 따라 다릅니다",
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
      asOf: "2026-12-23T06:20:00+09:00",
      fetchedAt: "2026-12-23T06:20:00+09:00",
      nextCheckAt: "2026-12-23T17:00:00+09:00",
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
      asOf: "2026-12-23T06:20:00+09:00",
      fetchedAt: "2026-12-23T06:20:00+09:00",
      nextCheckAt: "2026-12-23T17:00:00+09:00",
      status: "ok",
      sourceLabel: "소득세법 제59조의3 (연금계좌세액공제)",
      sourceUrl: "https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1032880515",
      dueDate: "2026-12-31",
      basis: "세액공제는 산출세액에서 빼는 방식이라, 세액이 적은 해에는 한도만큼 세금이 줄지 않습니다",
    },
    {
      id: "week-ahead-1123",
      kind: "일정",
      title: "유럽중앙은행이 0.25%p 올렸고, 일본은행도 1.50%로 올렸습니다",
      why: "유로 예금금리가 2.75%로 오르면 유로화 표시 예금·펀드의 조달 비용과 수익률이 함께 움직이고, 일본은행이 움직이면 엔화 환율을 거쳐 국내 외화자산에도 영향이 갑니다.",
      points: [
        "무엇이 — 유럽중앙은행은 12월 17일 세 기준금리를 모두 0.25%p 올려 예금금리 2.75%·기준금리 2.90%·한계대출금리 3.15%로 정했습니다(12월 23일 발효). 영란은행은 같은 날 4.00% 동결을 찬성 5·반대 4로 결정했습니다",
        "일본은행 — 12월 17~18일 금융정책결정회의에서 기준금리를 1.25%에서 1.50%로 0.25%p 올렸습니다(찬성 7·반대 2, 1995년 이후 가장 높은 수준, 올해 세 번째 인상)",
        "왜 — 유럽중앙은행은 3월부터 이어진 에너지 가격 충격이 예상보다 오래가 물가를 다시 밀어 올린다고 보고, 2026·2027년 물가 전망을 3.1%로 높였습니다",
      ],
      publishedAt: "2026-12-17",
      asOf: "2026-12-23T06:20:00+09:00",
      fetchedAt: "2026-12-23T06:20:00+09:00",
      nextCheckAt: "2026-12-23T17:00:00+09:00",
      status: "ok",
      sourceLabel: "유럽중앙은행 보도자료 (2026. 12. 17.)",
      sourceUrl: "https://www.ecb.europa.eu/press/pr/date/2026/html/ecb.mp261217~97b834c192.en.html",
      dueDate: "2026-12-18",
      toolHref: "/calendar",
      toolLabel: "골든타임 12월 보기",
      basis: "유럽중앙은행은 새 전망에서 물가를 2026·2027년 3.1%, 2028년 2.3%, 2029년 2.0%로, 성장률을 2026년 1.1%·2027년 이후 1.4%로 제시했습니다. 영란은행 표결은 찬성 5·반대 4였고, 일본은행 회의 일정은 2026년 금융정책결정회의 일정표 기준입니다",
    },
  ],

  ai: {
    label: "AI 정리",
    asOf: "2026-12-23T06:20:00+09:00",
    asOfLabel: "기준 12. 23. 06:20",
    sourceLabel: "미 재무부 · Cboe · 컨퍼런스보드 · 한국은행 · 미 BEA · Anthropic · Semafor · CNBC (12. 23. 06:20 확인)",
    sourceUrl: "https://www.cnbc.com/2026/12/21/stock-market-today-live-updates.html",
    lines: [
      "시장: 12월 22일(현지) 뉴욕증시는 S&P500 7,318.07(-0.42%)·나스닥 24,745.98(-1.08%)·다우 49,781.23(-0.04%)로 하락 마감해 S&P500과 나스닥의 4거래일 연속 상승이 끝났습니다. 필라델피아 반도체지수(SOX)는 9,662.64(-4.57%)로 내렸고, 엔비디아 4.60%·AMD 5.80%·브로드컴 2.71%·마이크론 3.26% 하락했습니다. 미 국채 10년물 금리는 5.02%로 전일과 같았고 2년물 4.85%, 30년물 5.41%였으며, VIX는 17.35(+2.06%)로 올랐습니다. 12월 컨퍼런스보드 소비자신뢰지수는 92.2로 11월(102.4)보다 10.2포인트 내렸습니다. 서울환시 원/달러는 12월 22일 1,339.3원(+6.9원)으로 마감했습니다.",
      "정책·금융당국: 미국 상원과 하원을 통과한 수출통제현대화법(S. 6088)은 한국시간 12월 23일 06시 기준 백악관 송부와 트럼프 대통령의 서명·거부권 행사가 확인되지 않았습니다. 중국 상무부는 22일 서명되면 단호히 대응하겠다고 밝혔고, 유럽연합과 일본 등 동맹국도 반도체 제조장비 통제 확대에 우려를 보냈습니다. S&P 글로벌은 22일 엔비디아의 장기 신용등급을 AA에서 AA-로 낮추며 수출통제 위반 가능성과 진행 중인 조사를 하방 위험으로 꼽았습니다. AI 분야에서는 앤스로픽이 12월 21일 Claude Opus 5.6과 Sonnet 5.6을 공개했고, Sonnet 5.6이 claude.ai 무료 플랜 기본 모델이 됐으며 오픈AI는 사이버보안 연구용 GPT-6.2 Cyber를 발표했습니다.",
      "생활금융·일정: 정부는 23일 오전 10시 제2차 공공기관 지방이전 계획을 발표하고, 한국은행은 11시 금융안정보고서를 내놓습니다. 같은 날 밤 10시 30분에는 미국 11월 PCE 물가와 3분기 GDP 확정치, 11월 내구재 주문, 주간 신규 실업수당 청구가 발표됩니다. 24일 새벽 6시 한국은행 12월 소비자동향조사, 25일 성탄절 휴장이 이어지고, 연금저축·IRP 합산 900만 원 세액공제 납입은 12월 31일까지 마쳐야 합니다.",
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
