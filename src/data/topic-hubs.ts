/**
 * 주제별 허브 — `/topics/` 와 `/topics/[hub]/` 의 데이터 한 곳 (v9.10.0, 2026-11-30).
 *
 * 왜 만들었나
 *  · 자산리포트의 분야(/posts/[category])는 글 목록이다. 처음 온 사람이 그 분야에서
 *    무엇을 먼저 알아야 하고, 어느 공식 기관에서 확인하며, 어떤 계산기로 내 숫자를 넣어 볼지가
 *    한 화면에 없었다. 허브는 그 세 가지를 글 목록 앞에 놓는다.
 *
 * 지키는 것
 *  · 핵심 3가지는 숫자가 들어가면 그 숫자의 1차 출처 링크를 함께 단다. 출처가 없는 추정·전망은 쓰지 않는다.
 *  · 공식 기관 링크는 주소를 실제로 확인한 것만 넣는다(2026-11-30 응답 확인). 링크는 새 창으로 연다.
 *  · 칼럼·카드·도구는 id로만 가리키고, 없는 id를 적으면 빌드가 선다(validateTopicHubs).
 *  · 분야 데이터(categories.ts)가 정본이다. 이 파일은 그 여덟 분야에 내용만 더한다.
 */
import type { CategorySlug } from "./categories";
import { apps } from "./apps";
import { galleryItems } from "./gallery";
import { BOARD_CATEGORIES } from "./board";

export type HubSource = { label: string; url: string };

export type HubFact = {
  /** 한 줄로 말하는 핵심 */
  title: string;
  /** 왜 그런지, 내 경우에 무엇을 확인할지 */
  body: string;
  /** 숫자가 들어간 항목에만 붙인다 */
  source?: HubSource;
};

export type HubLink = {
  org: string;
  url: string;
  /** 이 기관에서 무엇을 확인하는지 */
  what: string;
};

export type HubTool = {
  /** apps.ts 의 slug — 있으면 이름·요약·주소를 앱 데이터에서 가져온다 */
  app?: string;
  /** 앱이 아닌 사이트 도구(골든타임·돈의 나이테)는 주소와 문구를 직접 적는다 */
  href?: string;
  name?: string;
  what?: string;
  cta?: string;
};

export type TopicHub = {
  slug: CategorySlug;
  /** 이 허브가 답하는 질문 — 인덱스 카드에는 첫 질문을 쓴다 */
  questions: string[];
  facts: HubFact[];
  /** 링크 묶음 제목 — 분야마다 다르게 쓴다(같은 골격이 반복되지 않게) */
  linksLabel: string;
  links: HubLink[];
  tools: HubTool[];
  /** 먼저 읽을 기록 — 글 id */
  posts: string[];
  /** 함께 볼 카드 세트 — gallery id */
  gallery: string[];
  /** 데일리 브리프에서 이 분야와 맞닿는 분류 */
  board: string[];
};

export const topicHubs: TopicHub[] = [
  {
    slug: "finance",
    questions: [
      "지금 내 대출 금리는 언제, 얼마나 내려갈까요",
      "통장에 남는 돈과 예금자보호 한도는 어디까지일까요",
    ],
    facts: [
      {
        title: "대출금리는 지표금리와 가산금리로 정해지고, 인하는 계약서에 적힌 날에 반영됩니다",
        body: "기준금리가 내려도 내 이자가 바로 줄지 않는 이유는 상품마다 기준이 되는 지표와 반영 주기가 다르기 때문입니다. 고정·변동 여부, 기준금리 변경일, 중도상환수수료가 붙는 기간을 계약서에서 함께 확인하세요.",
        source: { label: "은행연합회 소비자포털", url: "https://portal.kfb.or.kr" },
      },
      {
        title: "예금자보호 한도는 금융회사별로 원금과 이자를 합쳐 1억 원입니다",
        body: "2025년 9월 1일부터 적용된 한도입니다. 같은 회사 계좌를 여러 개로 나눠도 한도는 늘지 않고, 만기 이자까지 합쳐 셉니다. 펀드·보험처럼 예금이 아닌 상품은 보호 대상이 아닙니다.",
        source: { label: "예금보험공사 예금자보호제도 안내", url: "https://www.kdic.or.kr" },
      },
      {
        title: "신용점수는 조회가 아니라 상환 이력이 움직입니다",
        body: "내 점수를 확인하는 조회는 점수를 내리지 않습니다. 연체와 대출 잔액, 카드 사용액이 점수를 만들고, 짧은 기간에 여러 곳에 대출을 신청한 기록은 위험 신호로 반영될 수 있습니다.",
        source: { label: "신용정보원 내 신용정보 조회", url: "https://www.credit4u.or.kr" },
      },
    ],
    linksLabel: "금리를 확인하는 공식 창구",
    links: [
      { org: "금융감독원 파인", url: "https://fine.fss.or.kr", what: "금융상품 통합공시, 약관, 수수료 비교" },
      { org: "은행연합회 소비자포털", url: "https://portal.kfb.or.kr", what: "은행별 예금·대출 금리와 수수료 공시" },
      { org: "예금보험공사", url: "https://www.kdic.or.kr", what: "보호 대상 상품과 금융회사별 한도" },
      { org: "신용정보원", url: "https://www.credit4u.or.kr", what: "내 신용점수·신용정보 무료 조회" },
      { org: "국세청 홈택스", url: "https://hometax.go.kr", what: "소득·이자·배당 자료와 신고 내역" },
    ],
    tools: [
      { app: "loan-repay" },
      { app: "salary-net" },
      { app: "health-insurance-compare" },
      { app: "money-ring" },
    ],
    posts: [
      "deposit-protection-limit-100-million-check",
      "rate-cut-request-2026-checklist",
      "finance-emergency-fund-3-6",
    ],
    gallery: ["finance-calendar-hand", "three-buckets-3d"],
    board: ["시황", "제도·보험"],
  },
  {
    slug: "invest",
    questions: [
      "이 상품에서 비용과 세금을 빼면 얼마가 남을까요",
      "오를 때와 내릴 때 무엇을 미리 정해 두어야 할까요",
    ],
    facts: [
      {
        title: "수익률은 비용과 세금을 뺀 세후로 비교합니다",
        body: "총보수만 보면 기타비용, 매매 비용, 세금이 빠진 값이 됩니다. 같은 지수를 따르는 상품이라도 이 비용이 다르면 20년 뒤 남는 돈이 갈립니다.",
        source: { label: "금융감독원 파인 금융상품 통합공시", url: "https://fine.fss.or.kr" },
      },
      {
        title: "리밸런싱은 목표 비중과 실행 조건을 먼저 정해 두고 그 규칙대로 합니다",
        body: "기준일과 허용 폭, 채우고 덜어낼 순서를 글로 적어 두면 가격이 흔들릴 때 판단이 가격에 끌려가지 않습니다. 규칙이 없는 매매는 결과를 나중에 설명할 수 없습니다.",
      },
      {
        title: "절세계좌의 한도와 인출 조건은 상품이 아니라 제도가 정합니다",
        body: "ISA의 비과세·손익통산, 연금저축과 IRP의 세액공제, 계좌별 과세 시점이 모두 법에 적혀 있습니다. 상품을 고르기 전에 어느 계좌에 담을지가 먼저입니다.",
        source: { label: "국가법령정보센터 소득세법", url: "https://www.law.go.kr" },
      },
    ],
    linksLabel: "시세와 공시를 확인하는 곳",
    links: [
      { org: "금융감독원 파인", url: "https://fine.fss.or.kr", what: "금융투자 상품 공시와 비용 비교" },
      { org: "한국거래소", url: "https://www.krx.co.kr", what: "상장 종목, 지수, 시장 공시" },
      { org: "금융위원회", url: "https://www.fsc.go.kr", what: "자본시장 제도와 정책 자료" },
      { org: "국세청 홈택스", url: "https://hometax.go.kr", what: "양도·배당 소득 신고와 조회" },
    ],
    tools: [
      { app: "compound-return" },
      { app: "account-tax-compare" },
      { app: "dividend-tax" },
      { app: "overseas-stock-tax" },
    ],
    posts: ["invest-dividend-total-return", "invest-dca-rule", "invest-fx-hedge-cost"],
    gallery: ["asset-rebalance-hand", "drawdown-recovery-hand", "etf-6numbers-3d"],
    board: ["시황"],
  },
  {
    slug: "economy",
    questions: [
      "환율과 금리가 내 고정비에 언제 닿을까요",
      "뉴스의 물가 숫자와 내 장바구니가 다른 이유는 무엇일까요",
    ],
    facts: [
      {
        title: "소비자물가지수는 같은 달 전년과 비교한 값입니다",
        body: "내 체감 물가는 장바구니 구성에 따라 다르게 나타납니다. 외식·서비스처럼 인건비 비중이 큰 항목은 가격이 늦게까지 남고, 농산물은 한 달 만에 돌아서기도 합니다. 품목별 지수를 나눠 봐야 내 살림과 맞습니다.",
        source: { label: "통계청 국가통계포털", url: "https://kosis.kr" },
      },
      {
        title: "환율이 오르면 수입 원자재와 에너지 가격이 먼저 움직입니다",
        body: "달러로 사는 원료의 값이 오르면 생산자물가를 거쳐 소비자가격으로 넘어오기까지 시차가 있습니다. 그래서 환율이 내려간 달에도 장바구니 가격은 한동안 그대로인 경우가 있습니다.",
        source: { label: "한국은행 경제통계시스템", url: "https://ecos.bok.or.kr" },
      },
      {
        title: "기준금리는 예금·대출 금리에 곧바로 반영되지 않습니다",
        body: "시장금리와 금융회사의 조달 비용, 상품의 기준금리 변경 주기를 거쳐 움직입니다. 기준금리 발표일보다 내 상품의 반영일과 만기를 먼저 확인하는 이유입니다.",
        source: { label: "국가지표체계", url: "https://www.index.go.kr" },
      },
    ],
    linksLabel: "숫자를 직접 확인하는 곳",
    links: [
      { org: "한국은행 ECOS", url: "https://ecos.bok.or.kr", what: "기준금리, 환율, 물가 시계열" },
      { org: "통계청 KOSIS", url: "https://kosis.kr", what: "소비자물가, 고용, 가계 소득 통계" },
      { org: "국가지표체계", url: "https://www.index.go.kr", what: "지표의 정의와 작성 기관" },
      { org: "관세청 UNIPASS", url: "https://unipass.customs.go.kr", what: "수출입 통계와 적용 환율" },
    ],
    tools: [
      { app: "money-ring" },
      { href: "/calendar", name: "골든타임", what: "금리·보험료·세금 일정이 내 달력의 어느 날인지 확인합니다.", cta: "일정 확인하기" },
      { app: "unit-date-calc" },
    ],
    posts: ["economy-fx-grocery", "economy-rate-hike-timetable", "economy-service-prices"],
    gallery: ["quant-screening-daily"],
    board: ["시황"],
  },
  {
    slug: "insurance",
    questions: [
      "내 실손은 몇 세대이고, 무엇이 얼마나 보장될까요",
      "진단비가 나오는 조건과 나오지 않는 조건은 무엇일까요",
    ],
    facts: [
      {
        title: "실손의료보험은 가입 시기에 따라 세대가 나뉘고, 세대마다 자기부담이 다릅니다",
        body: "같은 병원비라도 몇 세대 실손인지에 따라 돌려받는 금액이 달라집니다. 급여와 비급여의 자기부담률, 갱신 주기, 특약 구성이 세대별로 다르니 증권의 가입 시기와 특약을 먼저 확인하세요.",
        source: { label: "금융감독원 파인 보험 상품 공시", url: "https://fine.fss.or.kr" },
      },
      {
        title: "진단비와 수술비는 약관의 지급 사유에 해당할 때만 나옵니다",
        body: "같은 병명이라도 진단 코드와 수술 방법에 따라 지급 여부가 갈립니다. 청구 전에 진단서의 병명과 코드, 실제 받은 처치를 약관의 지급 사유와 나란히 놓고 보세요.",
        source: { label: "건강보험심사평가원", url: "https://www.hira.or.kr" },
      },
      {
        title: "계약 전 알릴 의무는 질문지가 묻는 기간의 진찰·입원·투약 이력입니다",
        body: "보통 3개월, 2년, 5년으로 기간을 나눠 묻습니다. 고의나 중대한 과실로 알리지 않으면 계약이 해지되거나 보장이 줄 수 있으므로, 가입 전에 병원 방문 기록과 처방 내역을 정리해 두는 편이 안전합니다.",
        source: { label: "국가법령정보센터 상법", url: "https://www.law.go.kr" },
      },
    ],
    linksLabel: "약관과 진료 기록을 확인하는 곳",
    links: [
      { org: "금융감독원 파인", url: "https://fine.fss.or.kr", what: "보험 상품 공시와 보험사별 비교" },
      { org: "실손24", url: "https://www.silson24.or.kr", what: "실손보험 청구 서류 전산 접수" },
      { org: "건강보험심사평가원", url: "https://www.hira.or.kr", what: "진료 내역, 처방, 병원 정보" },
      { org: "국민건강보험공단", url: "https://www.nhis.or.kr", what: "진료 기록과 본인부담금 확인" },
      { org: "국가법령정보센터", url: "https://www.law.go.kr", what: "보험 약관의 근거가 되는 법령 원문" },
    ],
    tools: [
      { app: "silson-compare" },
      { app: "hidden-claim" },
      { app: "coverage-check" },
      { app: "disclosure-check" },
      { app: "bojang-summary" },
    ],
    posts: [
      "insurance-coverage-conditions",
      "silson-switch-2026",
      "insurance-tia-transient-ischemic-attack",
    ],
    gallery: ["coverage-gaps-hand", "silson-switch-3d"],
    board: ["제도·보험"],
  },
  {
    slug: "retire",
    questions: [
      "은퇴하면 매달 나가는 돈은 얼마이고, 어디서 줄일 수 있을까요",
      "국민연금은 언제부터 받는 것이 내게 맞을까요",
    ],
    facts: [
      {
        title: "은퇴 후 고정비에서 가장 먼저 달라지는 것은 건강보험료입니다",
        body: "소득이 끊기면 직장가입자에서 지역가입자로 바뀌고, 보험료는 소득과 재산을 기준으로 다시 계산됩니다. 은퇴 전후 몇 년의 보험료를 미리 계산해 두면 생활비 계획이 흔들리지 않습니다.",
        source: { label: "국민건강보험공단", url: "https://www.nhis.or.kr" },
      },
      {
        title: "국민연금은 늦게 받으면 가산되고, 앞당기면 감액됩니다",
        body: "연기하면 1년에 7.2%씩 최대 5년까지 늘고, 조기 수령은 1년에 6%씩 최대 5년까지 줄어듭니다. 어느 쪽이 유리한지는 내 예상 수령액과 건강, 다른 소득이 함께 정합니다.",
        source: { label: "국민연금공단 내 연금 알아보기", url: "https://www.nps.or.kr" },
      },
      {
        title: "노후 준비는 목돈보다 매달 나가는 돈에서 갈립니다",
        body: "생활비, 의료비, 간병비를 월 단위로 나눠 적으면 준비해야 할 금액이 보입니다. 큰 병보다 고정비가 먼저 자산을 줄이는 경우가 많습니다.",
      },
    ],
    linksLabel: "내 연금과 보험료를 조회하는 곳",
    links: [
      { org: "국민연금공단", url: "https://www.nps.or.kr", what: "예상 연금액, 조기·연기 수령 비교" },
      { org: "통합연금포털", url: "https://100lifeplan.fss.or.kr", what: "공적·사적 연금계좌 한 번에 조회" },
      { org: "국민건강보험공단", url: "https://www.nhis.or.kr", what: "은퇴 후 자격과 보험료 산정" },
      { org: "금융감독원 파인", url: "https://fine.fss.or.kr", what: "연금 상품 공시와 수수료" },
    ],
    tools: [
      { app: "retirement-flow" },
      { app: "health-insurance-compare" },
      { app: "pension-draw" },
    ],
    posts: ["retire-pension-timing", "retire-fixed-cost", "retire-severance-db-dc"],
    gallery: ["retire-drawdown-hand", "retirement-3tier-hand", "pension-retire-checklist"],
    board: ["제도·보험"],
  },
  {
    slug: "pension",
    questions: [
      "연말까지 얼마를 채워야 세액공제를 다 받을까요",
      "받을 때 세금이 가장 적은 인출 순서는 무엇일까요",
    ],
    facts: [
      {
        title: "연금저축과 IRP를 합쳐 연 900만 원까지 세액공제 대상입니다",
        body: "연금저축 단독으로는 600만 원까지이고, IRP를 더하면 합산 900만 원까지 공제됩니다. 총급여에 따라 공제율이 16.5%와 13.2%로 갈리므로, 올해 납입액과 결정세액을 함께 확인해야 실제 환급액이 보입니다.",
        source: { label: "국세청 홈택스", url: "https://hometax.go.kr" },
      },
      {
        title: "사적연금 수령액이 연 1,500만 원을 넘으면 과세 방법이 달라집니다",
        body: "1,500만 원 이하면 분리과세를 고를 수 있지만, 넘으면 다른 소득과 합산해 종합과세됩니다. 인출 순서와 금액을 나눠 받는 이유가 여기에 있습니다.",
        source: { label: "국가법령정보센터 소득세법", url: "https://www.law.go.kr" },
      },
      {
        title: "세액공제를 받은 돈은 중도에 꺼내면 공제액이 추징될 수 있습니다",
        body: "질병, 파산, 해외 이주처럼 법이 정한 부득이한 사유는 요건과 증빙이 따로 있습니다. 해지 전에 내 계좌가 어느 사유에 해당하는지 확인하세요.",
        source: { label: "국세청 연금계좌 세액공제 안내", url: "https://hometax.go.kr" },
      },
    ],
    linksLabel: "내 연금계좌와 세금을 확인하는 곳",
    links: [
      { org: "국민연금공단", url: "https://www.nps.or.kr", what: "국민연금 예상액과 수령 시점" },
      { org: "통합연금포털", url: "https://100lifeplan.fss.or.kr", what: "연금저축·IRP·퇴직연금 잔액 조회" },
      { org: "국세청 홈택스", url: "https://hometax.go.kr", what: "세액공제 납입 증명과 신고 내역" },
      { org: "국가법령정보센터", url: "https://www.law.go.kr", what: "연금소득 과세와 인출 사유의 법 원문" },
    ],
    tools: [
      { app: "pension-tax" },
      { app: "pension-draw" },
      { app: "account-tax-compare" },
      { app: "retirement-flow" },
    ],
    posts: [
      "pension-master-01-four-accounts",
      "pension-master-03-yearend-900",
      "pension-master-05-draw-1500",
    ],
    gallery: ["pension-accounts", "pension-900-3d", "pension-1500-3d"],
    board: ["제도·보험"],
  },
  {
    slug: "ai",
    questions: [
      "AI에게 어디까지 맡기고 어디서 사람이 멈춰야 할까요",
      "업무 자료를 도구에 넣어도 괜찮은지 어떻게 판단할까요",
    ],
    facts: [
      {
        title: "초안은 사람이 읽고 고친 뒤에 내보냅니다",
        body: "문장과 숫자를 만드는 일은 빨라졌지만, 틀린 값을 알아채고 책임지는 일은 도구가 하지 않습니다. 내보내기 전에 확인할 항목을 미리 정해 두면 검수가 한 번에 끝납니다.",
      },
      {
        title: "업무에 넣는 개인정보는 필요한 만큼만 가립니다",
        body: "이름, 주민등록번호, 연락처, 계좌번호는 결과에 필요하지 않은 경우가 많습니다. 입력값이 서버로 전송되지 않는 방식의 도구를 먼저 고르고, 외부 서비스에 넣을 때는 무엇이 남는지 확인하세요.",
        source: { label: "개인정보 포털", url: "https://privacy.go.kr" },
      },
      {
        title: "자동화는 되돌릴 수 있는 일부터 붙입니다",
        body: "정리, 요약, 초안 작성은 되돌릴 수 있지만 발송, 결제, 계약은 되돌릴 수 없습니다. 되돌릴 수 없는 단계 앞에는 사람의 확인을 한 번 두는 것이 안전합니다.",
      },
    ],
    linksLabel: "기준과 원문을 확인하는 곳",
    links: [
      { org: "개인정보 포털", url: "https://privacy.go.kr", what: "개인정보 처리 기준과 침해 신고" },
      { org: "개인정보보호위원회", url: "https://www.pipc.go.kr", what: "결정례와 가이드라인" },
      { org: "국가법령정보센터", url: "https://www.law.go.kr", what: "개인정보 보호법 원문" },
      { org: "과학기술정보통신부", url: "https://www.msit.go.kr", what: "AI 정책과 지원 사업 자료" },
    ],
    tools: [{ app: "privacy-masker" }, { app: "text-counter" }, { app: "pdf-image" }],
    posts: ["ai-work-order", "ai-coverage-tool"],
    gallery: [],
    board: ["AI·실무"],
  },
  {
    slug: "philosophy",
    questions: [
      "이 결정의 기준은 무엇이고, 숫자는 그 기준에 맞는가",
      "무엇을 남기고 무엇을 포기할 것인가",
    ],
    facts: [
      {
        title: "판단은 기준을 먼저 적고 숫자를 대보는 순서가 낫습니다",
        body: "기준 없이 모은 숫자는 결론을 대신하지 못합니다. 무엇을 중요하게 보는지 한 줄로 적어 두면, 같은 자료에서 다른 결론이 나오는 이유도 설명할 수 있습니다.",
      },
      {
        title: "설명은 상대가 직접 확인할 수 있는 형태로 남깁니다",
        body: "근거와 기준일이 없는 문장은 나중에 확인할 방법도 없습니다. 출처를 붙이는 일은 상대를 설득하는 기술이 아니라, 틀렸을 때 고칠 수 있게 하는 장치입니다.",
      },
      {
        title: "무엇을 하지 않을지 정하는 것도 계획입니다",
        body: "남길 것과 포기할 것을 같이 적어야 다음 달이 가벼워집니다. 하지 않기로 한 일을 적어 두면 같은 고민을 반복하지 않습니다.",
      },
    ],
    linksLabel: "말과 숫자의 근거를 확인하는 곳",
    links: [
      { org: "국립국어원 표준국어대사전", url: "https://stdict.korean.go.kr", what: "용어의 정의와 용례" },
      { org: "국가법령정보센터", url: "https://www.law.go.kr", what: "계약과 약관 문장의 법 원문" },
      { org: "통계청 KOSIS", url: "https://kosis.kr", what: "글에 쓰는 숫자의 출처" },
    ],
    tools: [
      { href: "/money-lens", name: "돈의 나이테", what: "내 자산을 화폐 가치로 다시 읽는 네 단계 진단입니다.", cta: "진단 열어 보기" },
      { app: "text-counter" },
      { app: "privacy-masker" },
    ],
    posts: ["philosophy-numbers-are-questions"],
    gallery: [],
    board: ["스토리·썰", "SNS 화제"],
  },
];

export const hubBySlug = (slug: string) => topicHubs.find((h) => h.slug === slug);

/** 앱 slug를 카드에 그릴 값으로 바꾼다 — 없는 앱은 빌드에서 걸러진다 */
export type ResolvedTool = { name: string; what: string; href: string; cta: string };

export function resolveTools(hub: TopicHub): ResolvedTool[] {
  return hub.tools.map((t) => {
    if (t.app) {
      const app = apps.find((a) => a.slug === t.app);
      if (!app) throw new Error(`주제 허브 ${hub.slug}: ${t.app} 앱이 apps.ts에 없습니다`);
      if (app.archived) throw new Error(`주제 허브 ${hub.slug}: ${t.app} 는 보관함 도구입니다`);
      return {
        name: app.name,
        what: t.what ?? app.summary,
        href: `/apps/${app.slug}`,
        cta: t.cta ?? "계산기 열기",
      };
    }
    if (!t.href || !t.name) throw new Error(`주제 허브 ${hub.slug}: 도구에 href와 name이 필요합니다`);
    return { name: t.name, what: t.what ?? "", href: t.href, cta: t.cta ?? "열어 보기" };
  });
}

/**
 * 빌드 검사 — 없는 글·카드·분류를 가리키면 선다.
 * 허브는 손으로 쓴 id를 들고 있으므로, 글이 지워지면 링크가 조용히 404가 되는 것을 막는다.
 */
export function validateTopicHubs(postIds: string[]): void {
  const posts = new Set(postIds);
  const cards = new Set(galleryItems.map((g) => g.id));
  const boards = new Set<string>(BOARD_CATEGORIES);
  const errors: string[] = [];

  for (const hub of topicHubs) {
    for (const id of hub.posts) if (!posts.has(id)) errors.push(`${hub.slug}: 글 ${id} 가 없습니다`);
    for (const id of hub.gallery) if (!cards.has(id)) errors.push(`${hub.slug}: 카드 ${id} 가 없습니다`);
    for (const b of hub.board) if (!boards.has(b)) errors.push(`${hub.slug}: 게시판 분류 ${b} 가 없습니다`);
    resolveTools(hub);
    if (hub.facts.length !== 3) errors.push(`${hub.slug}: 핵심 항목은 3개여야 합니다`);
  }
  if (errors.length) throw new Error(`주제 허브 데이터 오류 ${errors.length}건:\n- ${errors.join("\n- ")}`);
}
