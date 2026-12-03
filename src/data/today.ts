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

const AS_OF = "2026-12-04T06:23:00+09:00";
const NEXT_CHECK = "2026-12-04T17:00:00+09:00";

/** 등락률 계산 기준 — 퍼센트마다 분모를 다시 쓰지 않고 여기서 한 번 밝힌다. */
const CHANGE_BASIS = "전일 종가 대비";

export const today: TodayData = {
  asOf: AS_OF,
  updatedAt: AS_OF,
  nextCheckAt: NEXT_CHECK,
  status: "ok",
  staleAfterDays: 3,
  scheduleConnected: true,
  updatedAtLabel: "12/04 06:20",
  cadence: "하루 두 번(06:20 · 17:00) 자동 확인",
  stripNote: `등락률은 ${CHANGE_BASIS}입니다. 지표마다 마지막 확인 시각이 다르고, 값은 참고용입니다.`,

  highlights: [
    { text: "밤사이 뉴욕증시는 혼조세로 마쳤습니다. S&P500 7,405.98(+0.06%), 나스닥 24,773.02(+0.34%)는 소폭 오른 반면 다우는 51,156.87(-0.20%)로 내렸고, 필라델피아 반도체지수는 10,002.29(+3.90%)로 10,000선을 넘어섰습니다.", meta: "마감 12. 03. · 로이터·AP" },
    { text: "미국 보안 당국과 빅테크(OpenAI·구글·앤트로픽 등)의 양자내성암호 전환 권고로 사이버보안주가 13%대 급등한 반면, 비트코인은 5만 2,000달러선으로 밀리며 가상자산 관련주가 크게 내렸습니다.", meta: "12. 03. · 로이터·AFR" },
    { text: "전날 국내 증시는 코스피 5,518.27(+3.17%), 코스닥 756.13(+3.27%)으로 동반 상승했고 원/달러 환율은 1,321.3원으로 마감했습니다. 오늘 밤 10시 30분에는 미국 11월 고용보고서가 발표됩니다.", meta: "12. 03. 마감 · 연합뉴스·뉴시스" },
  ],

  indicators: [
    {
      id: "kospi",
      name: "코스피",
      value: "5,518.27",
      change: "+3.17%",
      direction: "up",
      asOf: "2026-12-03T15:30:00+09:00",
      asOfLabel: "장 마감 12. 03.",
      source: "한국거래소(연합뉴스·아주경제)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261203147000008",
      basis: "전일 종가 5,348.86 대비 169.41포인트(3.17% 올림) · 6거래일 연속 상승으로 11월 4일 이후 약 한 달 만에 5,500선을 되찾았습니다 · 외국인 1조 1,501억원·기관 7,653억원 순매수, 개인 2조 8,019억원 순매도 · 삼성전자 2.81%(20만 1,000원), SK하이닉스 3.56%(133만 7,000원), 전기장비 업종 13.35% 올랐습니다",
      group: "kr",
      series: [4968.48, 5067.44, 5137.89, 4869.96, 4708.54, 5006.03, 4697.51, 4711.21, 4915.68, 5221.17, 5284.58, 5348.86],
    },
    {
      id: "kosdaq",
      name: "코스닥",
      value: "756.13",
      change: "+3.27%",
      direction: "up",
      asOf: "2026-12-03T15:30:00+09:00",
      asOfLabel: "장 마감 12. 03.",
      source: "한국거래소(연합뉴스·Businesskorea)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261203147000008",
      basis: "전일 종가 732.20 대비 23.93포인트(3.27% 올림) · 2거래일 연속 상승으로 10월 29일 이후 약 한 달여 만에 750선 위로 올라섰습니다 · 외국인 2,275억원·기관 1,508억원 순매수, 개인 3,949억원 순매도",
      group: "kr",
      series: [650.06, 662.81, 684.81, 645.68, 635.45, 665.88, 650.64, 655.71, 708.99, 736.55, 731.72, 732.2],
    },
    {
      id: "usdkrw",
      name: "원/달러",
      value: "1,321.3",
      change: "−4.9원",
      direction: "down",
      asOf: "2026-12-03T15:30:00+09:00",
      asOfLabel: "12. 03. 15:30 주간거래 마감",
      source: "서울 외환시장 주간거래(뉴시스)",
      sourceUrl: "https://www.newsis.com/view/NISX20261203_0003894788",
      basis: "전 거래일 주간 종가 1,326.2원 대비 4.9원 내림(원화 강세) · 글로벌 달러인덱스는 오후 3시 57분 105.02로 전날(104.84)보다 올랐으나, 수출업체 네고 물량과 증시 외국인 자금 유입이 겹쳐 원/달러는 내렸습니다",
      group: "kr",
      series: [1329.4, 1335.6, 1345.6, 1341.3, 1342.6, 1344.9, 1342.7, 1337.9, 1333.0, 1324.8, 1326.1, 1326.2],
    },
    {
      id: "sp500",
      name: "S&P500",
      value: "7,405.98",
      change: "+0.06%",
      direction: "up",
      asOf: "2026-12-04T06:00:00+09:00",
      asOfLabel: "마감 12. 03.",
      source: "뉴욕 증시 마감(로이터·AP)",
      sourceUrl: "https://apnews.com/article/wall-street-stocks-dow-nasdaq-0db2db40f8cd6c091c4a099bd5dea407",
      basis: "전일 종가 7,401.26 대비 4.72포인트(0.06% 올림) · 다우 51,156.87(-0.20%)로 7거래일 연속 상승 마감 뒤 숨 고르기 · 12. 3. 종가 기준입니다",
      group: "global",
      series: [7561.67, 7416.59, 7340.53, 7323.63, 7175.83, 6910.39, 7237.17, 7201.09, 7182.78, 7297.49, 7344.73, 7404.2],
    },
    {
      id: "nasdaq",
      name: "나스닥",
      value: "24,773.02",
      change: "+0.34%",
      direction: "up",
      asOf: "2026-12-04T06:00:00+09:00",
      asOfLabel: "마감 12. 03.",
      source: "나스닥 종합(로이터·AP)",
      sourceUrl: "https://www.investing.com/news/economy-news/wall-st-futures-fall-as-investors-await-huangs-senate-hearing-5063926",
      basis: "전일 종가 24,689.01 대비 84.01포인트(0.34% 올림) · 필라델피아 반도체지수 10,002.29(+3.90%)로 10,000선 돌파 · AMD +7.14%, 마이크론 +5.78%, 팔로알토·크라우드스트라이크 13%대 급등 · 엔비디아 -0.76%(150.57달러), 마이크로소프트 -2.0%, 메타 -2.9%",
      group: "global",
      series: [25136.27, 24509.76, 24328.38, 24429.88, 23879.2, 22617.73, 24089.56, 23733.54, 23585.8, 24129.5, 24479.21, 24800.05],
    },
    {
      id: "vix",
      name: "VIX",
      value: "18.45",
      change: "+0.38%",
      direction: "up",
      asOf: "2026-12-04T06:00:00+09:00",
      asOfLabel: "마감 12. 03.",
      source: "CBOE 변동성지수(야후 파이낸스 종가)",
      sourceUrl: "https://finance.yahoo.com/quote/%5EVIX/history/",
      basis: "전일 18.38 대비 0.07포인트(0.38% 올림) · 20 아래 안정 구간을 유지했습니다",
      group: "global",
      series: [22.91, 25.46, 24.56, 28.44, 35.89, 26.62, 26.36, 28.29, 26.8, 23.81, 21.96, 19.26],
    },
    {
      id: "us10y",
      name: "미 국채 10년",
      value: "5.076%",
      change: "0.0bp",
      direction: "flat",
      asOf: "2026-12-04T06:00:00+09:00",
      asOfLabel: "12. 03. 뉴욕 마감",
      source: "미 국채 수익률(야후 파이낸스)",
      sourceUrl: "https://finance.yahoo.com/quote/%5ETNX/history/",
      basis: "전일 5.076%와 보합 · 오늘 밤(12월 4일) 10시 30분 미국 11월 고용보고서 발표를 앞두고 5%대에서 관망했습니다",
      group: "rates",
      series: [5.154, 5.121, 5.103, 5.066, 5.052, 4.912, 4.918, 4.904, 4.848, 4.936, 4.93, 5.056],
    },
    {
      id: "ktb3y",
      name: "국고채 3년",
      value: "3.739%",
      change: "+4.6bp",
      direction: "up",
      asOf: "2026-12-02T15:30:00+09:00",
      asOfLabel: "12. 02. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261202156651008",
      basis: "전일 3.693% 대비 4.6bp 올림 · 1년 3.713%(1.8bp), 2년 3.754%(3.3bp), 5년 3.806%(7.0bp), 10년 3.930%(7.0bp), 30년 4.015%(12.0bp)로 전 구간이 올랐습니다 · 간밤 미 국채 금리와 국제유가가 오른 데다 코스피가 닷새 연속 오르며 위험 선호가 커진 하루였습니다",
      group: "rates",
      series: [3.78, 3.76, 3.77, 3.74, 3.73, 3.716, 3.642, 3.622, 3.685, 3.674, 3.693, 3.739],
    },
    {
      id: "ktb10y",
      name: "국고채 10년",
      value: "3.930%",
      change: "+7.0bp",
      direction: "up",
      asOf: "2026-12-02T15:30:00+09:00",
      asOfLabel: "12. 02. 최종호가",
      source: "금융투자협회 최종호가수익률(연합뉴스)",
      sourceUrl: "https://www.yna.co.kr/view/AKR20261202156651008",
      basis: "전일 3.860% 대비 7.0bp 올림 · 3년물(4.6bp)보다 크게 올라 3년·10년 금리차는 19.1bp로 전일 16.7bp에서 벌어졌습니다 · 미 10년물 5.056%(12. 1.)와의 격차는 약 113bp입니다",
      group: "rates",
      series: [3.98, 3.96, 3.97, 3.94, 3.955, 3.942, 3.857, 3.790, 3.832, 3.841, 3.860, 3.930],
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
      asOf: "2026-12-04T06:23:00+09:00",
      fetchedAt: "2026-12-04T06:23:00+09:00",
      nextCheckAt: "2026-12-04T17:00:00+09:00",
      status: "ok",
      sourceLabel: "금융위원회 보도자료 (2026. 11. 19.)",
      sourceUrl: "https://www.fsc.go.kr/no010101/88173",
      dueDate: "2026-11-23",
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
      asOf: "2026-12-04T06:23:00+09:00",
      fetchedAt: "2026-12-04T06:23:00+09:00",
      nextCheckAt: "2026-12-04T17:00:00+09:00",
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
      asOf: "2026-12-04T06:23:00+09:00",
      fetchedAt: "2026-12-04T06:23:00+09:00",
      nextCheckAt: "2026-12-04T17:00:00+09:00",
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
      asOf: "2026-12-04T06:23:00+09:00",
      fetchedAt: "2026-12-04T06:23:00+09:00",
      nextCheckAt: "2026-12-04T17:00:00+09:00",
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
    asOf: "2026-12-04T06:23:00+09:00",
    asOfLabel: "기준 12. 04. 06:20",
    sourceLabel: "로이터 · AP · AFR · 연합뉴스 (12. 4. 06:20 확인)",
    sourceUrl: "https://www.investing.com/news/economy-news/wall-st-futures-fall-as-investors-await-huangs-senate-hearing-5063926",
    lines: [
      "해외 시장 — 12월 3일(현지시간) 뉴욕증시는 S&P500 7,405.98(+0.06%), 나스닥 24,773.02(+0.34%), 다우 51,156.87(-0.20%)로 혼조 마감했습니다. 엔비디아(-0.76%, 150.57달러)는 젠슨 황 CEO의 상원 청문회 영향으로 소폭 내렸으나, AMD(+7.14%)·마이크론(+5.78%) 강세에 힘입어 필라델피아 반도체지수는 3.90% 오른 10,002.29를 기록했습니다.",
      "금리·환율·보안 — 미 국채 10년물 금리는 5.076%로 전일과 보합을 이뤘고 원/달러 환율(전일 주간종가)은 1,321.3원(-4.9원)이었습니다. 미국 NSA와 OpenAI·구글·앤트로픽 등이 양자내성암호 전환을 서두르라고 공동 권고하면서 사이버보안주가 급등하고 비트코인은 5만 2,000달러선으로 하락했습니다.",
      "AI·오늘 일정 — 구글은 응답 속도를 3배 높인 제미나이 4 라이브와 음성 번역을 출시했고, OpenAI는 월 20달러 챗GPT 플러스 요금제에도 Dots 에이전트를 확대했으며 그록 빌드(옛 커서) 모델 공급 유지에 합의했습니다. 오늘 밤 10시 30분 미국 11월 고용보고서가 다음 주 FOMC(12월 8~9일) 판단의 핵심 변수입니다.",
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
