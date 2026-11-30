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
  /** 최근 흐름 — 스파크라인용 숫자 12개(오래된 순). 없으면 막대 없이 값만 그린다 */
  series?: number[];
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

const AS_OF = "2026-12-01T06:25:00+09:00";
const NEXT_CHECK = "2026-12-01T17:00:00+09:00";

/** 등락률 계산 기준 — 퍼센트마다 분모를 다시 쓰지 않고 여기서 한 번 밝힌다. */
const CHANGE_BASIS = "전일 종가 대비";

export const today: TodayData = {
  asOf: AS_OF,
  updatedAt: AS_OF,
  nextCheckAt: NEXT_CHECK,
  status: "ok",
  staleAfterDays: 3,
  scheduleConnected: true,
  updatedAtLabel: "12/01 06:25",
  cadence: "하루 두 번(06:20 · 17:00) 자동 확인",
  stripNote: `등락률은 ${CHANGE_BASIS}입니다. 지표마다 마지막 확인 시각이 다르고, 값은 참고용입니다.`,

  highlights: [
    { text: "밤사이 뉴욕 증시는 기술주 반등으로 올랐습니다. S&P500 7,344.73(0.65% 올림), 나스닥 24,479.21(1.45% 올림), 필라델피아 반도체지수 9,438.71(2.74% 올림)로 마감했고, 11월 한 달로는 3대 지수가 모두 조정 국면에 들어선 채 S&P500 3.1%·나스닥 3.8% 내렸습니다.", meta: "마감 11. 30. · CNBC·서울신문" },
    { text: "어제(30일) 국내 증시는 증안펀드 기대감에 코스피가 305.49포인트(6.21%) 오른 5,221.17로 4거래일 만에 5,000선을 회복했고, 코스닥은 736.55(3.89% 올림), 원/달러 환율은 13.1원 내린 1,324.8원에 주간 거래를 마쳤습니다.", meta: "장 마감 11. 30. 15:30 · 연합뉴스·뉴시스" },
    { text: "오늘(12월 1일) 금감원은 조간으로 커버드콜 ETF 투자자 유의사항과 몰라서 못 찾은 퇴직연금 1,710억원 안내를 내고, 오후 4시 금융위원회는 금융결제원에서 민관합동 금융권 AX(AI 전환) 추진방안을 발표합니다.", meta: "12. 1. 확인 · 금융감독원·금융위원회" },
  ],

  indicators: [
    {
      id: "kospi",
      name: "코스피",
      value: "5,221.17",
      change: "+6.21%",
      direction: "up",
      asOf: "2026-11-30T15:30:00+09:00",
      asOfLabel: "장 마감 11. 30.",
      source: "한국거래소(연합뉴스 집계)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261130129300008",
      basis: "전일 종가 4,915.68 대비 305.49포인트(6.21% 올림) · 증안펀드 가동 기대감에 3거래일 연속 올라 4거래일 만에 5,000선을 회복했습니다 · 외국인은 유가증권시장에서 2조 9,000억원대 순매수(비즈니스코리아 집계) · 12. 1. 국내 증시는 09:00에 개장합니다",
      group: "kr",
      series: [5290.53, 5100.5, 4968.48, 5067.44, 5137.89, 4869.96, 4708.54, 5006.03, 4697.51, 4711.21, 4915.68, 5221.17],
    },
    {
      id: "kosdaq",
      name: "코스닥",
      value: "736.55",
      change: "+3.89%",
      direction: "up",
      asOf: "2026-11-30T15:30:00+09:00",
      asOfLabel: "장 마감 11. 30.",
      source: "한국거래소(연합뉴스 집계)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261130129300008",
      basis: "전일 종가 708.99 대비 27.56포인트(3.89% 올림) · 코스피와 함께 3거래일 연속 상승하며 730선을 넘었습니다 · 코스닥은 코스피보다 상승 폭이 작아 11월 낙폭을 모두 되돌리지는 못했습니다 · 12. 1. 국내 증시는 09:00에 개장합니다",
      group: "kr",
      series: [699.66, 665.65, 650.06, 662.81, 684.81, 645.68, 635.45, 665.88, 650.64, 655.71, 708.99, 736.55],
    },
    {
      id: "usdkrw",
      name: "원/달러",
      value: "1,324.8",
      change: "−13.1원",
      direction: "down",
      asOf: "2026-11-30T15:30:00+09:00",
      asOfLabel: "11. 30. 15:30 주간거래 마감",
      source: "서울 외환시장 주간거래(연합뉴스·뉴시스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261130127800002",
      basis: "전 거래일 주간 종가 1,337.9원 대비 13.1원 내림(원화 강세) · 1,335.0원에 출발해 오전에는 1,340원대를 넘었지만 오후 외국인 주식 순매수와 월말 수출업체 네고 물량으로 낙폭을 키웠습니다 · 종가 기준 1,320원대 진입은 11. 19. 이후 처음(비즈니스코리아) · 달러지수 104.203(11. 30.)",
      group: "kr",
      series: [1334.9, 1333.0, 1329.4, 1335.6, 1345.6, 1341.3, 1342.6, 1344.9, 1342.7, 1337.9, 1333.0, 1324.8],
    },
    {
      id: "sp500",
      name: "S&P500",
      value: "7,344.73",
      change: "+0.65%",
      direction: "up",
      asOf: "2026-12-01T06:00:00+09:00",
      asOfLabel: "마감 11. 30.",
      source: "뉴욕 증시 마감(CNBC)",
      sourceUrl: "https://www.cnbc.com/2026/11/29/stock-market-today-live-updates.html",
      basis: "전일 종가 7,297.49 대비 47.24포인트(0.65% 올림) · 다우 50,823.73(0.10% 올림) · 기술주 반등으로 올랐지만 11월 월간으로는 3.1% 내리며 3대 지수가 모두 조정 국면에서 달을 마쳤습니다 · 장중 고점 7,368.68로 200일 이동평균선을 살짝 밑돌았습니다",
      group: "global",
      series: [7592.4, 7561.67, 7416.59, 7340.53, 7323.63, 7175.83, 6910.39, 7237.17, 7201.09, 7182.78, 7297.49, 7344.73],
    },
    {
      id: "nasdaq",
      name: "나스닥",
      value: "24,479.21",
      change: "+1.45%",
      direction: "up",
      asOf: "2026-12-01T06:00:00+09:00",
      asOfLabel: "마감 11. 30.",
      source: "나스닥 종합(CNBC)",
      sourceUrl: "https://www.cnbc.com/2026/11/29/stock-market-today-live-updates.html",
      basis: "전일 종가 24,129.50 대비 349.71포인트(1.45% 올림) · 필라델피아 반도체지수 9,438.71(2.74% 올림), 나스닥100 27,065.43(1.27% 올림) · Anthropic 15.86%, 마이크론 6.73%, 테슬라 3.36% · 11월 월간으로는 3.8% 내려 2개월 연속 하락입니다",
      group: "global",
      series: [25366.09, 25136.27, 24509.76, 24328.38, 24429.88, 23879.2, 22617.73, 24089.56, 23733.54, 23585.8, 24129.5, 24479.21],
    },
    {
      id: "vix",
      name: "VIX",
      value: "21.88",
      change: "−8.11%",
      direction: "down",
      asOf: "2026-12-01T06:00:00+09:00",
      asOfLabel: "마감 11. 30.",
      source: "CBOE 변동성지수(Yahoo Finance)",
      sourceUrl: "https://finance.yahoo.com/markets/world-indices/",
      basis: "전일 23.81 대비 1.93포인트 내림 · 11. 20. 35.89까지 올랐던 변동성이 11월 마지막 거래일 21선까지 내려왔습니다 · 20을 넘는 구간은 하루 변동 폭이 평소보다 큰 장세로 읽습니다 · CBOE 공식 일별 종가 파일은 11. 30.분이 아직 반영되지 않아 야후 파이낸스 종가로 적었습니다",
      group: "global",
      series: [19.3, 22.91, 25.46, 24.56, 28.44, 35.89, 26.62, 26.36, 28.29, 26.8, 23.81, 21.88],
    },
    {
      id: "us10y",
      name: "미 국채 10년",
      value: "4.93%",
      change: "−0.01%p",
      direction: "down",
      asOf: "2026-12-01T06:00:00+09:00",
      asOfLabel: "11. 30. 뉴욕 마감",
      source: "미 재무부 일일 국채수익률",
      sourceUrl: "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?_format=csv&field_tdr_date_value=2026&type=daily_treasury_yield_curve",
      basis: "미 재무부 일일 국채수익률 11. 30. 10년물 4.93% · 11. 27. 4.94% 대비 1bp 내림 · 2년 4.74%, 30년 5.31% · 12월 8~9일 FOMC를 앞두고 금리 인상 폭을 두고 시장이 조정 중입니다",
      group: "rates",
      series: [5.103, 5.154, 5.121, 5.103, 5.066, 5.052, 4.912, 4.918, 4.904, 4.848, 4.936, 4.93],
    },
    {
      id: "ktb3y",
      name: "국고채 3년",
      value: "3.674%",
      change: "−1.1bp",
      direction: "down",
      asOf: "2026-11-30T15:30:00+09:00",
      asOfLabel: "11. 30. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261130144751008",
      basis: "전일 3.685% 대비 1.1bp 내림 · 증시가 급등했는데도 외국인 국채선물 순매수(3년 1만1,954계약·10년 2,648계약)로 강세 마감했습니다 · 2년 3.706%(1.0bp 내림), 5년 3.726%(0.8bp 내림), 30년 3.887%(1.3bp 내림) · 회사채 3년 AA- 4.334%(0.6bp 내림), CD 91일 3.400%(보합)",
      group: "rates",
      series: [3.82, 3.8, 3.78, 3.76, 3.77, 3.74, 3.73, 3.716, 3.642, 3.622, 3.685, 3.674],
    },
    {
      id: "ktb10y",
      name: "국고채 10년",
      value: "3.841%",
      change: "+0.9bp",
      direction: "up",
      asOf: "2026-11-30T15:30:00+09:00",
      asOfLabel: "11. 30. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261130144751008",
      basis: "전일 3.832% 대비 0.9bp 올림 · 3년물은 내리고 10년물은 올라 수익률곡선이 조금 가팔라졌습니다 · 20년 3.939%(2.6bp 내림), 50년 3.880%(1.2bp 내림)로 초장기물은 내렸습니다 · 미 10년물 4.93%와의 격차는 약 109bp",
      group: "rates",
      series: [4.02, 4.0, 3.98, 3.96, 3.97, 3.94, 3.955, 3.942, 3.857, 3.790, 3.832, 3.841],
    },
    {
      id: "base-rate",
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
      asOf: "2026-12-01T06:25:00+09:00",
      fetchedAt: "2026-12-01T06:25:00+09:00",
      nextCheckAt: "2026-12-01T17:00:00+09:00",
      status: "ok",
      sourceLabel: "금융위원회 보도자료 (2026. 11. 19.)",
      sourceUrl: "https://www.fsc.go.kr/no010101/88173",
      dueDate: "2026-11-23",
      toolHref: "/apps/silson-compare/run",
      toolLabel: "내 실손 세대 비교 열기",
      basis: "철회하면 50% 할인은 다시 받을 수 없고, 재전환은 심사 대상입니다. 보장·할인율은 보험사와 선택 조건에 따라 다릅니다",
    },
    {
      id: "mid-tax-2026",
      kind: "일정",
      title: "종합소득세 중간예납 납부기한(11월 30일)이 지났습니다",
      why: "고지서가 나온 사람은 상반기(1~6월) 소득에 대한 세액을 11월 30일까지 내야 하고, 넘기면 납부지연 가산세가 붙습니다.",
      points: [
        "무엇이 — 지난해 중간예납·확정신고 납부액을 기준으로 계산한 세액을 미리 냅니다",
        "누구에게 — 사업소득이 있는 개인. 보험 모집수당만 있는 경우는 제외 대상입니다",
        "확인 — 홈택스·손택스에서 납부 여부와 남은 금액을 조회하고, 아직 내지 않았다면 가산세가 늘기 전에 납부합니다",
      ],
      asOf: "2026-12-01T06:25:00+09:00",
      fetchedAt: "2026-12-01T06:25:00+09:00",
      nextCheckAt: "2026-12-01T17:00:00+09:00",
      status: "ok",
      sourceLabel: "국세청 — 중간예납 안내 (납부기한 2026. 11. 30.)",
      sourceUrl: "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7674&mi=2237",
      dueDate: "2026-11-30",
      toolHref: "/calendar#m11",
      toolLabel: "골든타임 11월 보기",
      basis: "납부기한이 평일이라 공휴일 연장이 없었습니다. 기한이 지난 뒤에는 납부지연 가산세가 붙습니다",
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
      asOf: "2026-12-01T06:25:00+09:00",
      fetchedAt: "2026-12-01T06:25:00+09:00",
      nextCheckAt: "2026-12-01T17:00:00+09:00",
      status: "ok",
      sourceLabel: "소득세법 제59조의3 (연금계좌세액공제)",
      sourceUrl: "https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1032880515",
      dueDate: "2026-12-31",
      basis: "세액공제는 산출세액에서 빼는 방식이라, 세액이 적은 해에는 한도만큼 세금이 줄지 않습니다",
    },
    {
      id: "week-ahead-1123",
      kind: "일정",
      title: "12월 8~9일 미국 FOMC, 25bp 인상이 94.8% 반영돼 있습니다",
      why: "미 기준금리가 3.75~4.00%에서 4.00~4.25%로 오르면 국내 변동금리 대출과 예·적금 약정 금리가 다음 주기부터 함께 움직입니다.",
      points: [
        "무엇이 — 시카고상품거래소 페드워치가 12월 8~9일 회의의 25bp 인상 가능성을 94.8%로 반영했습니다(11. 28. 04:05 기준)",
        "먼저 — 12월 4일 밤 10시 30분(한국시간) 미국 11월 고용보고서가 나오고, 이 숫자가 인상 폭 판단에 바로 붙습니다",
        "결과 — 한국시간 12월 10일 새벽 4시에 결정과 점도표가, 4시 30분에 기자회견이 나옵니다",
      ],
      publishedAt: "2026-11-28",
      asOf: "2026-12-01T06:25:00+09:00",
      fetchedAt: "2026-12-01T06:25:00+09:00",
      nextCheckAt: "2026-12-01T17:00:00+09:00",
      status: "ok",
      sourceLabel: "CME 페드워치 · 미 연준 FOMC 일정 (2026. 11. 28. 04:05 확인)",
      sourceUrl: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
      dueDate: "2026-12-09",
      toolHref: "/calendar",
      toolLabel: "골든타임 12월 보기",
      basis: "시장 확률은 금리 선물 가격에서 계산한 예상이라 결정과 다를 수 있습니다. 11월 CPI는 회의 뒤인 12월 10일 밤 10시 30분에 나옵니다",
    },
  ],

  ai: {
    label: "AI 정리",
    asOf: "2026-12-01T06:25:00+09:00",
    asOfLabel: "기준 12. 01. 06:25",
    sourceLabel: "연합뉴스 · CNBC · 금융위원회 · 연합인포맥스 (12. 1. 06:25 확인)",
    sourceUrl: "https://www.cnbc.com/2026/11/29/stock-market-today-live-updates.html",
    lines: [
      "국내·외 시장 — 밤사이 뉴욕 증시는 S&P500 7,344.73(0.65% 올림), 나스닥 24,479.21(1.45% 올림), 필라델피아 반도체지수 9,438.71(2.74% 올림)로 마감했습니다. 11월 한 달로는 3대 지수가 모두 조정 국면에 들어선 채 S&P500 3.1%·나스닥 3.8% 내렸고, 오늘 09:00 개장하는 국내 증시는 어제의 급등(코스피 6.21% 올림)을 이어갈지 12월 4일 미국 11월 고용보고서를 앞두고 확인하는 장이 됩니다.",
      "금융·보험·재무 — 금감원이 오늘 조간으로 커버드콜 ETF 투자자 유의사항, 몰라서 못 찾은 퇴직연금 1,710억원 안내, 내부회계관리제도 법규 적용 안내를 냅니다. 오후 4시에는 금융위원장이 금융결제원에서 민관합동 금융권 AX 추진방안을 발표합니다. 연금저축·IRP 900만원 세액공제는 12월 31일까지 넣은 금액만 해당하므로 남은 한도와 금융사 마감 시각을 함께 확인할 시점입니다.",
      "AI 동향 — 오늘(12/1)부터 Google Gemini 4 Argon·Carbon의 API 요금이 입력 100만 토큰당 2달러에서 4달러, 출력 10달러에서 20달러로 두 배가 됩니다(캐시 입력 0.10달러에서 0.20달러). 두 모델 모두 무료 등급이 없고, Gemini 4 Neon·Hydrogen은 이번 인상에서 빠졌습니다.",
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
