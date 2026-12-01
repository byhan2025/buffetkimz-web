/**
 * 시장 지도 트리맵 — 순수 계산 모듈 (2026-12-01)
 *
 * 사각형 트리맵(squarified treemap)을 외부 라이브러리 없이 계산한다.
 * 업종 타일의 넓이는 업종 거래대금(억원), 색은 그 업종의 등락률이다.
 * 넓이가 0에 가까운 업종이 실처럼 얇아지지 않도록 표시 하한(floorRatio)을 둔다 —
 * 이때 타일 안에 실제 거래대금 숫자를 함께 적어, 넓이가 근사값임을 숫자로 확인하게 한다.
 *
 * 쓰는 곳: /market-map/ 페이지(Astro 빌드 시점) · 장초반 카드 렌더러(scripts/market-flow)
 */

/**
 * 시장 지도 등락 팔레트 — 한국 증시 표기(빨강=상승 · 파랑=하락)를 딥네이비 바탕(#0b1b29)에 맞춘 5단계.
 *
 *   -4% 이하 #2b64c6   짙은 파랑
 *   -4% ~ -1% #2c4d76  강철빛 파랑
 *   보합      #2b3744   슬레이트
 *   +1% ~ +4% #9d3a38  적갈빛 빨강
 *   +4% 이상  #d2402f   한국 증시 표준 빨강
 *
 * 형광 원색을 피하고 한 단계씩만 밝기를 올렸다. 타일 위 흰 글자는 가장 밝은 단계에서도
 * 4.6:1(보합 12:1)로 WCAG AA를 넘는다 — 값이 아니라 세기로 읽히게 하려는 것이다.
 * 등락 폭이 1% 안쪽이면 색을 바꾸지 않는다(하루에도 수십 번 오가는 잔떨림을 색으로 키우지 않는다).
 */
export const RATE_PALETTE = {
  downStrong: "#2b64c6",
  downWeak: "#2c4d76",
  flat: "#2b3744",
  upWeak: "#9d3a38",
  upStrong: "#d2402f",
  ink: "#ffffff",
};

/** 범례에 그대로 쓰는 5단계 — 화면과 타일이 같은 함수에서 나오게 하려고 배열 하나로 둔다. */
export const RATE_LEGEND = [
  { rate: -4, label: "-4% 이하" },
  { rate: -1.5, label: "-1.5%" },
  { rate: 0, label: "보합" },
  { rate: 1.5, label: "+1.5%" },
  { rate: 4, label: "+4% 이상" },
];

/** 등락률 → 타일 색 (5단계) */
export function rateColor(rate) {
  const r = Number(rate) || 0;
  if (r <= -4) return RATE_PALETTE.downStrong;
  if (r < -1) return RATE_PALETTE.downWeak;
  if (r < 1) return RATE_PALETTE.flat;
  if (r < 4) return RATE_PALETTE.upWeak;
  return RATE_PALETTE.upStrong;
}

/** 글자색 — 다섯 단계 모두 어두운 색면이라 흰 글자 하나로 통일한다(대비 4.6:1 이상). */
export function inkOn(_rate) {
  return RATE_PALETTE.ink;
}

/**
 * squarified treemap.
 * @param {Array<{value:number}>} items 넓이 기준 값(양수). 내림차순 정렬은 내부에서 한다.
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @returns {Array<object>} 원본 항목 + {x,y,w,h} (px)
 */
export function squarify(items, x, y, w, h) {
  const rows = items
    .filter((it) => Number(it.value) > 0)
    .map((it) => ({ item: it, value: Number(it.value) }))
    .sort((a, b) => b.value - a.value);

  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!total || w <= 0 || h <= 0) return [];

  const scale = (w * h) / total;
  rows.forEach((r) => (r.area = r.value * scale));

  const out = [];
  let rx = x;
  let ry = y;
  let rw = w;
  let rh = h;
  let i = 0;

  while (i < rows.length) {
    const shortSide = Math.min(rw, rh);
    // 한 줄(row)에 담을 항목을 최악 비율이 나빠지기 전까지 늘린다
    let count = 1;
    let best = worst(rows.slice(i, i + 1), shortSide);
    while (i + count < rows.length) {
      const candidate = rows.slice(i, i + count + 1);
      const ratio = worst(candidate, shortSide);
      if (ratio > best) break;
      best = ratio;
      count += 1;
    }
    const row = rows.slice(i, i + count);
    const rowArea = row.reduce((s, r) => s + r.area, 0);
    const horizontal = rw >= rh; // 세로줄(폭이 좁은 열)로 쌓는다
    if (horizontal) {
      const colW = rowArea / rh;
      let cy = ry;
      for (const r of row) {
        const cellH = (r.area / rowArea) * rh;
        out.push({ ...r.item, x: rx, y: cy, w: colW, h: cellH });
        cy += cellH;
      }
      rx += colW;
      rw -= colW;
    } else {
      const rowH = rowArea / rw;
      let cx = rx;
      for (const r of row) {
        const cellW = (r.area / rowArea) * rw;
        out.push({ ...r.item, x: cx, y: ry, w: cellW, h: rowH });
        cx += cellW;
      }
      ry += rowH;
      rh -= rowH;
    }
    i += count;
  }
  return out;
}

function worst(row, shortSide) {
  const sum = row.reduce((s, r) => s + r.area, 0);
  if (!sum) return Infinity;
  const maxA = Math.max(...row.map((r) => r.area));
  const minA = Math.min(...row.map((r) => r.area));
  const s2 = sum * sum;
  const ss2 = shortSide * shortSide;
  return Math.max((ss2 * maxA) / s2, s2 / (ss2 * minA));
}

/**
 * 업종 목록 → 트리맵 타일.
 * @param {Array} sectors fetch_market_flow.py 의 sectors 배열
 * @param {object} box {x,y,w,h}
 * @param {object} opts { floorRatio: 0.08 }  가장 큰 타일 대비 최소 넓이 비율
 */
export function layoutSectors(sectors, box, opts = {}) {
  const floorRatio = opts.floorRatio ?? 0.08;
  const rows = sectors.filter((s) => (s.valueEok || 0) > 0);
  if (!rows.length) return [];
  const maxValue = Math.max(...rows.map((s) => s.valueEok));
  const floor = maxValue * floorRatio;
  const items = rows.map((s) => ({
    ...s,
    value: Math.max(s.valueEok, floor),
    floored: s.valueEok < floor,
  }));
  const rects = squarify(items, box.x, box.y, box.w, box.h);
  return rects.map((r) => ({
    ...r,
    shortName: shortSectorName(r.name),
    fill: rateColor(r.changeRate),
    ink: inkOn(r.changeRate),
  }));
}

/**
 * 타일 안에 들어가는 짧은 업종 이름. 긴 업종명은 사전에서 줄이고, 없으면 그대로 쓴다.
 * (트리맵 타일 폭이 좁아 8자가 넘으면 두 줄로도 들어가지 않는다)
 */
const SHORT_NAMES = {
  "전자장비와기기": "전자장비",
  "에너지장비및서비스": "에너지장비",
  "방송과엔터테인먼트": "방송·엔터",
  "호텔,레스토랑,레저": "호텔·레저",
  "우주항공과국방": "우주·국방",
  "석유와가스": "석유·가스",
  "정보기술서비스": "IT서비스",
  "건강관리장비와용품": "건강관리",
  "화장품,용품,가정용품": "화장품·생활",
  "식품,음료,담배": "식품·음료",
  "운송,물류,화물": "운송·물류",
  "내구소비재와의류": "소비재·의류",
  "금속과광업": "금속·광업",
  "건강관리업체및서비스": "건강관리",
  "디스플레이장비및부품": "디스플레이",
  "가정용기기와용품": "가전·용품",
  "종이와목재": "종이·목재",
  "포장재": "포장재",
  "은행": "은행",
  "증권": "증권",
  "보험": "보험",
  "생명보험": "생명보험",
  "손해보험": "손해보험",
  "자동차": "자동차",
  "항공화물운송과물류": "항공·물류",
  "무선통신서비스": "무선통신",
  "전기제품": "전기제품",
  "반도체와반도체장비": "반도체",
  "조선": "조선",
  "건설": "건설",
  "유통": "유통",
  "제약": "제약",
  "바이오": "바이오",
  "기계": "기계",
  "화학": "화학",
};

export function shortSectorName(name) {
  return SHORT_NAMES[name] || name;
}

/** 등락률 표기: +7.28% / -0.66% / 0.00% */
export function pct(rate) {
  const n = Number(rate) || 0;
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

/** 억원 → '8,734억' / '1조 250억' */
export function eokLabel(v) {
  const n = Math.round(Number(v) || 0);
  if (n >= 10000) {
    const jo = Math.floor(n / 10000);
    const rest = n % 10000;
    return rest ? `${jo}조 ${rest.toLocaleString("ko-KR")}억` : `${jo}조`;
  }
  return `${n.toLocaleString("ko-KR")}억`;
}

/** 2026-12-01 → 12월 1일 (화) */
export function dateLabel(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}월 ${d}일 (${wd})`;
}
