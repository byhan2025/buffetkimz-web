#!/usr/bin/env node
/**
 * 장초반 4단계 카드뉴스 렌더러 — v1.0 (2026-12-01)
 *
 * 왜 이 방식인가 — 숫자를 이미지 생성 모델에 맡기면 오타·환각이 섞인다. 그래서 카드의
 * 글자·숫자·사각형 트리맵을 전부 HTML/CSS로 그리고 Playwright로 1080×1080 PNG를 굽는다.
 * 같은 JSON을 넣으면 매일 같은 딥 네이비·골드 디자인이 나온다. 트리맵 계산은 웹 페이지와
 * 같은 모듈(`src/lib/market-flow/treemap.js`)을 쓴다 — 화면과 카드의 배치가 어긋나지 않는다.
 *
 * 3장 구성
 *   01 장초반 트리맵 요약 (지수 + 업종 거래대금 지도)
 *   02 주도 섹터와 재료 (업종 등락·상승 종목 수·대표 종목 + 공개 헤드라인)
 *   03 거래대금 1등 대장주 (가격·등락·거래대금 + 상위 5종목)
 *
 * 쓰는 법
 *   node scripts/market-flow/render_market_cards.mjs --data scripts/market-flow/data/2026-12-01.json
 *   node scripts/market-flow/render_market_cards.mjs --data <json> --only 1,2
 *   node scripts/market-flow/render_market_cards.mjs --data <json> --webp public/gallery/market-map-daily
 *
 * 주요 옵션
 *   --data <path>   필수. fetch_market_flow.py 가 만든 JSON
 *   --png <dir>     검수·전달용 PNG 폴더 (기본 /workspace/reports/buffetkimz-web/market-cards)
 *   --webp <dir>    웹·SNS 배포용 WebP 폴더(선택)
 *   --only 1,3      지정한 장만
 *   --scale 2       2배로 그린 뒤 1080으로 줄인다(선명도, 기본 2)
 *   --label <text>  카드 상단 배지 문구 강제 지정(기본은 JSON의 label)
 *
 * 환경
 *   MARKET_CHROMIUM     chromium 실행 파일 경로(자동 탐색 실패 시)
 *   MARKET_FONT_DIR     Pretendard 폰트 폴더(기본 /workspace/.local/share/fonts)
 *
 * 종료 코드: 0 성공 · 1 데이터/렌더 검증 실패 · 2 사용법 오류
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "..", "..");
const WORKSPACE = path.resolve(APP, "..", "..");

const argv = process.argv.slice(2);
const arg = (name, def = null) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
};

const DATA_PATH = path.resolve(APP, String(arg("data") || ""));
const PNG_DIR = path.resolve(String(arg("png") || path.join(WORKSPACE, "reports/buffetkimz-web/market-cards")));
const WEBP_ARG = arg("webp");
const WEBP_DIR = WEBP_ARG ? path.resolve(String(WEBP_ARG)) : null;
const SCALE = Number(arg("scale", 2));
const ONLY = String(arg("only", "") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map(Number);

if (!arg("data") || !fs.existsSync(DATA_PATH)) {
  console.error(`✗ 데이터 JSON을 찾지 못했습니다: ${DATA_PATH || "(미지정)"}`);
  process.exit(2);
}
const data = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
for (const key of ["date", "indices", "breadth", "temperature", "leadSector", "sectors", "ranks"]) {
  if (!data[key]) {
    console.error(`✗ 필수 항목 누락: ${key}`);
    process.exit(1);
  }
}
if (data.ranks.tradingValue.length === 0) {
  console.error("✗ 거래대금 상위 종목이 비어 있습니다");
  process.exit(1);
}

const { layoutSectors, pct, eokLabel, dateLabel } = await import(
  pathToFileURL(path.join(APP, "src/lib/market-flow/treemap.js")).href
);

// ── 의존 ────────────────────────────────────────────────────────────────────
const req = createRequire(path.join(APP, "noop.cjs"));
async function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_CORE_PATH,
    "playwright-core",
    "playwright",
    "/workspace/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.js",
  ].filter(Boolean);
  const shape = (m) => (m?.chromium ? m : m?.default?.chromium ? m.default : null);
  for (const c of candidates) {
    try {
      const m = shape(await import(pathToFileURL(req.resolve(c)).href));
      if (m) return m;
    } catch {
      /* 다음 후보 */
    }
  }
  const root = "/workspace/.npm/_npx";
  if (fs.existsSync(root)) {
    for (const d of fs.readdirSync(root)) {
      const p = path.join(root, d, "node_modules", "playwright-core", "index.js");
      if (fs.existsSync(p)) {
        const m = shape(await import(pathToFileURL(p).href));
        if (m) return m;
      }
    }
  }
  throw new Error("playwright-core를 찾지 못했습니다. PLAYWRIGHT_CORE_PATH를 지정하세요.");
}

function findChromium() {
  if (process.env.MARKET_CHROMIUM && fs.existsSync(process.env.MARKET_CHROMIUM)) return process.env.MARKET_CHROMIUM;
  const croot = "/workspace/.cache/ms-playwright";
  if (!fs.existsSync(croot)) return null;
  for (const d of fs.readdirSync(croot).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
    for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const p = path.join(croot, d, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

for (const d of [
  "/workspace/.pwlibs/root/usr/lib/x86_64-linux-gnu",
  "/workspace/.local/lib",
  "/workspace/.tools/chromelibs",
  "/workspace/.tools/libs/usr/lib/x86_64-linux-gnu",
]) {
  if (fs.existsSync(d)) {
    const cur = process.env.LD_LIBRARY_PATH || "";
    if (!cur.split(":").includes(d)) process.env.LD_LIBRARY_PATH = cur ? `${d}:${cur}` : d;
  }
}

const FONT_DIR = process.env.MARKET_FONT_DIR || "/workspace/.local/share/fonts";
const FONTS = {
  400: "Pretendard-Medium.otf",
  500: "Pretendard-Medium.otf",
  600: "Pretendard-SemiBold.otf",
  700: "Pretendard-Bold.otf",
  800: "Pretendard-ExtraBold.otf",
  900: "Pretendard-Black.otf",
};
const fontFaceCss = () =>
  Object.entries(FONTS)
    .filter(([, f]) => fs.existsSync(path.join(FONT_DIR, f)))
    .map(
      ([w, f]) =>
        `@font-face{font-family:"MarketSans";font-weight:${w};font-style:normal;font-display:block;src:url("${pathToFileURL(
          path.join(FONT_DIR, f),
        ).href}") format("opentype");}`,
    )
    .join("\n");

// ── 값 ──────────────────────────────────────────────────────────────────────
const esc = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clamp = (s, n) => {
  const t = String(s || "");
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const badgeLabel = String(arg("label", "") || data.label || "장마감");
/* 배지가 '장마감'/'장중'이면 카드 1의 머리글도 같은 회차를 말한다(장초반 카드와 문구가 갈라지지 않게). */
const sessionWord = badgeLabel.includes("마감") ? "장마감" : badgeLabel.includes("장중") ? "장중" : "장초반";
const dateText = dateLabel(data.date);
const hhmm = (raw) => (raw && raw.length >= 12 ? `${raw.slice(8, 10)}:${raw.slice(10, 12)}` : "");
const idx = data.indices;
const temp = data.temperature;
const breadth = data.breadth;
const lead = data.leadSector;
const weak = data.weakSector;
const top = data.ranks.tradingValue[0];
const leadNews = (data.news?.leadSector?.items || []).slice(0, 2);
const topItems = data.news?.topValue?.items || [];
const RISE_WORDS = ["급등", "상승", "강세", "사자", "매수", "최고", "신고가", "반등"];
const topNews = topItems.find((n) => RISE_WORDS.some((w) => (n.title || "").includes(w))) || topItems[0];

const W = 1080;
const H = 1080;

/* 카드 1 트리맵 — 업종 8개, 968×404 */
const TMAP = { w: 968, h: 386 };
const tiles = layoutSectors(data.sectors.slice(0, 8), { x: 0, y: 0, w: TMAP.w, h: TMAP.h }, { floorRatio: 0.09 });

const CSS = `
*{margin:0;padding:0;box-sizing:border-box;}
html,body{width:${W}px;height:${H}px;overflow:hidden;}
body{
  font-family:"MarketSans","Noto Sans CJK KR","Noto Sans KR",sans-serif;
  background:#0a1728;
  color:#eef2ff;
  -webkit-font-smoothing:antialiased;
}
.card{
  position:relative;width:${W}px;height:${H}px;padding:48px 56px 44px;
  background:
    radial-gradient(120% 90% at 12% -10%, rgba(35,62,92,.75) 0%, rgba(10,23,40,0) 58%),
    linear-gradient(168deg,#0d2136 0%,#0a1728 52%,#071321 100%);
  display:flex;flex-direction:column;
}
.card::after{content:"";position:absolute;inset:18px;border:1px solid rgba(227,185,97,.16);pointer-events:none;}
.rule{position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,#e3b961 0%,rgba(227,185,97,0) 62%);}
.head{display:flex;align-items:flex-end;justify-content:space-between;padding-bottom:14px;border-bottom:1px solid rgba(255,255,255,.14);}
.brand{font-size:26px;font-weight:600;letter-spacing:.2px;color:#e8eef7;}
.head .date{font-size:26px;color:#c2cfdd;}
.badge{display:inline-block;margin-top:24px;padding:8px 14px;border:1px solid rgba(227,185,97,.8);
  color:#e8c67e;font-size:23px;font-weight:700;letter-spacing:.01em;align-self:flex-start;}
.kicker{margin-top:20px;font-size:24px;font-weight:700;letter-spacing:.06em;color:#e3b961;}
.title{margin-top:10px;font-size:64px;font-weight:800;letter-spacing:-1.6px;line-height:1.12;color:#fff;}
.title em{font-style:normal;color:#e3b961;}
.lead{margin-top:10px;font-size:25px;font-weight:400;color:#a9b8ca;line-height:1.5;}
.idx{margin-top:22px;display:grid;grid-template-columns:1fr 1fr;gap:14px;}
.idx .box{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.035);padding:14px 18px 16px;}
.idx .n{font-size:21px;color:#9fb0c4;}
.idx .v{display:flex;align-items:baseline;gap:10px;margin-top:4px;}
.idx .v b{font-size:40px;font-weight:800;letter-spacing:-.8px;font-variant-numeric:tabular-nums;color:#fff;}
.idx .v s{text-decoration:none;font-size:23px;font-weight:700;font-variant-numeric:tabular-nums;}
.up{color:#e8533f;}
.down{color:#4f8ee8;}
.tmap{position:relative;margin-top:22px;width:${TMAP.w}px;height:${TMAP.h}px;background:#0e2233;border:1px solid rgba(255,255,255,.08);}
.tile{position:absolute;display:flex;flex-direction:column;border-right:2px solid #0a1728;border-bottom:2px solid #0a1728;padding:10px 12px;overflow:hidden;}
.tile .tn{font-size:20px;font-weight:700;line-height:1.2;word-break:keep-all;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}
.tile .tr{font-size:19px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;}
.tile .tv{margin-top:auto;font-size:17px;font-variant-numeric:tabular-nums;opacity:.86;}
.tile.sm{padding:8px 9px;}
.tile.sm .tn{font-size:16px;}
.tile.sm .tr{font-size:15px;}
.note{margin-top:26px;font-size:18px;color:#8b9caf;}
.foot{margin-top:auto;padding-top:14px;border-top:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:flex-end;gap:16px;}
.foot .src{font-size:17px;color:#7e8fa3;line-height:1.5;max-width:720px;}
.foot.tight{margin-top:14px;}
.foot .pg{font-size:19px;font-weight:700;letter-spacing:.08em;color:#9ec7e7;white-space:nowrap;}

/* 카드 2·3 공통 */
.big{margin-top:8px;font-size:76px;font-weight:800;letter-spacing:-2px;line-height:1.08;color:#fff;max-width:900px;}
.rate{margin-top:6px;font-size:54px;font-weight:800;letter-spacing:-1px;font-variant-numeric:tabular-nums;}
.sub{margin-top:10px;font-size:23px;color:#a9b8ca;}
.rows{margin-top:18px;display:grid;gap:0;}
.row{display:grid;grid-template-columns:1fr 128px 140px;gap:12px;align-items:baseline;
  padding:11px 0;border-bottom:1px solid rgba(255,255,255,.09);font-size:24px;}
.row:last-child{border-bottom:0;}
.row .nm{font-weight:600;color:#eaf0f8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.row .rt{font-weight:700;text-align:right;font-variant-numeric:tabular-nums;}
.row .vl{text-align:right;color:#9fb0c4;font-variant-numeric:tabular-nums;}
.news{margin-top:18px;padding-top:16px;border-top:1px solid rgba(255,255,255,.12);}
.news .t{font-size:28px;font-weight:700;line-height:1.42;color:#fff;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.news .m{margin-top:6px;font-size:19px;color:#8697aa;}
.news + .news{margin-top:14px;padding-top:14px;}
.chips{margin-top:14px;display:flex;flex-wrap:wrap;gap:8px;}
.chips span{border:1px solid rgba(255,255,255,.15);padding:6px 11px;font-size:18px;color:#d7dee8;}
.chips b{font-weight:700;font-variant-numeric:tabular-nums;}
.price-row{margin-top:16px;display:grid;grid-template-columns:1.1fr 1fr;gap:14px;}
.price-row .box{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.035);padding:13px 16px;}
.price-row .k{font-size:19px;color:#9fb0c4;}
.strip{margin-top:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;border-top:1px solid rgba(255,255,255,.12);padding-top:14px;}
.strip div{display:grid;gap:5px;}
.strip .k{font-size:18px;color:#9fb0c4;}
.strip .v{font-size:22px;font-weight:700;color:#eaf0f8;font-variant-numeric:tabular-nums;}
.price-row .v{margin-top:5px;font-size:31px;font-weight:800;letter-spacing:-.6px;font-variant-numeric:tabular-nums;color:#fff;}
`;

// ── 카드 HTML ───────────────────────────────────────────────────────────────
const header = (page) => `
  <div class="rule"></div>
  <div class="head">
    <div class="brand">buffetkimz</div>
    <div class="date">${esc(dateText)}</div>
  </div>
  <div class="badge">${esc(badgeLabel)} 기준</div>
  <span style="display:none">${page}</span>`;

const footer = (page, src, tight = false) => `
  <div class="foot${tight ? " tight" : ""}">
    <div class="src">${esc(src)}</div>
    <div class="pg">${String(page).padStart(2, "0")} / 03</div>
  </div>`;

const srcLine = `시세 네이버 증권 공개 시세 · ${dateText} ${badgeLabel} 기준 · 공개 기사 헤드라인`;

const cards = {
  1: {
    file: "01",
    html: `
    <div class="card">
      ${header(1)}
      <div class="kicker">${esc(sessionWord)} 시장 지도</div>
      <h1 class="title">돈은 <em>어디로</em><br />먼저 갔나</h1>
      <p class="lead">넓이는 업종 거래대금, 색은 등락률. ${esc(badgeLabel)}까지의 기록입니다.</p>
      <div class="idx">
        ${idx
          .map(
            (i) => `<div class="box"><div class="n">${esc(i.name)}</div>
          <div class="v"><b>${esc(i.value)}</b><s class="${i.changeRate >= 0 ? "up" : "down"}">${pct(i.changeRate)}</s></div></div>`,
          )
          .join("")}
      </div>
      <div class="tmap">
        ${tiles
          .map((t) => {
            const small = t.w < 190 || t.h < 110;
            return `<div class="tile${small ? " sm" : ""}" style="left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px;background:${t.fill};color:${t.ink};">
              <span class="tn">${esc(t.shortName || t.name)}</span>
              <span class="tr">${pct(t.changeRate)}</span>
              ${small ? "" : `<span class="tv">${eokLabel(t.valueEok)}</span>`}
            </div>`;
          })
          .join("")}
      </div>
      <p class="note">상승 ${breadth.up.toLocaleString("ko-KR")} · 하락 ${breadth.down.toLocaleString("ko-KR")} · 시장 온도 ${temp.score}점 ${esc(temp.label)}</p>
      ${footer(1, srcLine)}
    </div>`,
  },
  2: {
    file: "02",
    html: `
    <div class="card">
      ${header(2)}
      <div class="kicker">주도 섹터와 재료</div>
      <h1 class="big">${esc(lead.name)}</h1>
      <p class="rate ${lead.changeRate >= 0 ? "up" : "down"}">${pct(lead.changeRate)}</p>
      <p class="sub">${lead.total}개 종목 중 ${lead.rise}개 상승 · 거래대금 ${eokLabel(lead.valueEok)}${
        weak ? ` · 반대편 ${esc(weak.name)} ${pct(weak.changeRate)}` : ""
      }</p>
      <div class="rows">
        ${lead.stocks
          .slice(0, 4)
          .map(
            (s) => `<div class="row"><span class="nm">${esc(clamp(s.name, 14))}</span>
              <span class="rt ${s.changeRate >= 0 ? "up" : "down"}">${pct(s.changeRate)}</span>
              <span class="vl">${eokLabel(s.valueEok)}</span></div>`,
          )
          .join("")}
      </div>
      ${
        leadNews.length
          ? leadNews
              .map(
                (n) => `<div class="news"><div class="t">${esc(clamp(n.title.replace(/\.{2,}$/, "…"), 58))}</div>
            <div class="m">${esc(n.press)} · ${hhmm(n.datetime)} · ${esc(n.stock)}</div></div>`,
              )
              .join("")
          : `<div class="news"><div class="t">오늘 이 섹터의 공개 헤드라인을 받지 못했습니다.</div></div>`
      }
      <div class="chips">
        ${data.themes
          .slice(0, 4)
          .map((t) => `<span>${esc(t.name)} <b class="${t.changeRate >= 0 ? "up" : "down"}">${pct(t.changeRate)}</b></span>`)
          .join("")}
      </div>
      ${footer(2, "기사 제목은 원문 그대로 · 오른 이유를 단정하지 않습니다 · " + srcLine)}
    </div>`,
  },
  3: {
    file: "03",
    html: `
    <div class="card">
      ${header(3)}
      <div class="kicker">거래대금 1등 대장주</div>
      <h1 class="big">${esc(top.name)}</h1>
      <p class="rate ${top.changeRate >= 0 ? "up" : "down"}">${pct(top.changeRate)}</p>
      <div class="price-row">
        <div class="box"><div class="k">현재가</div><div class="v">${esc(top.priceLabel)}</div></div>
        <div class="box"><div class="k">거래대금</div><div class="v">${esc(top.valueLabel)}</div></div>
      </div>
      <div class="rows">
        ${data.ranks.tradingValue
          .slice(0, 5)
          .map(
            (s) => `<div class="row"><span class="nm">${esc(s.rank)}. ${esc(clamp(s.name, 14))}</span>
              <span class="rt ${s.changeRate >= 0 ? "up" : "down"}">${pct(s.changeRate)}</span>
              <span class="vl">${esc(s.valueLabel)}</span></div>`,
          )
          .join("")}
      </div>
      ${
        topNews
          ? `<div class="news"><div class="m" style="margin:0 0 6px">최근 헤드라인</div>
             <div class="t">${esc(clamp(topNews.title.replace(/\.{2,}$/, "…"), 54))}</div>
             <div class="m">${esc(topNews.press)} · ${hhmm(topNews.datetime)}</div></div>`
          : ""
      }
      <div class="strip">
        <div><span class="k">시장 온도</span><span class="v">${temp.score}점 ${esc(temp.label)}</span></div>
        <div><span class="k">상승 / 하락</span><span class="v">${breadth.up.toLocaleString("ko-KR")} / ${breadth.down.toLocaleString("ko-KR")}</span></div>
        <div><span class="k">주도 섹터</span><span class="v">${esc(clamp(lead.name, 10))} ${pct(lead.changeRate)}</span></div>
      </div>
      ${footer(3, srcLine, true)}
    </div>`,
  },
};

const targets = (ONLY.length ? ONLY : [1, 2, 3]).map((n) => cards[n]).filter(Boolean);
if (targets.length !== (ONLY.length || 3)) {
  console.error("✗ --only 값은 1,2,3 중에서 고르세요");
  process.exit(2);
}

// ── 렌더 ────────────────────────────────────────────────────────────────────
const { chromium } = await loadPlaywright();
fs.mkdirSync(PNG_DIR, { recursive: true });
if (WEBP_DIR) fs.mkdirSync(WEBP_DIR, { recursive: true });

const browser = await chromium.launch({
  ...(findChromium() ? { executablePath: findChromium() } : {}),
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--allow-file-access-from-files",
    "--force-color-profile=srgb",
    "--font-render-hinting=none",
    "--hide-scrollbars",
    "--disable-lcd-text",
  ],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
const tmpDir = fs.mkdtempSync(path.join(fs.existsSync("/workspace/tmp") ? "/workspace/tmp" : process.env.TMPDIR || "/tmp", "market-cards-"));
const written = [];

try {
  for (const card of targets) {
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${fontFaceCss()}${CSS}</style></head><body>${card.html}</body></html>`;
    const tmpHtml = path.join(tmpDir, `${card.file}.html`);
    fs.writeFileSync(tmpHtml, html);
    await page.goto(pathToFileURL(tmpHtml).href, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    // 넘치는 글자가 있으면 알려 준다(잘린 채로 굽지 않기 위해)
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll(".title,.big,.rate,.nm,.v,.sub")].filter(
        (e) => e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 8,
      ).map((e) => `${e.className}:"${(e.textContent || "").slice(0, 24)}" ${e.scrollWidth}x${e.scrollHeight} > ${e.clientWidth}x${e.clientHeight}`),
    );
    if (overflow.length) console.warn(`  ! ${card.file}: 넘치는 요소 ${overflow.length}개 — ${overflow.join(" / ")}`);
    await page.waitForTimeout(150);
    const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: W, height: H } });
    const pngPath = path.join(PNG_DIR, `market-${data.date}-${card.file}.png`);
    fs.writeFileSync(pngPath, png);
    let webpPath = null;
    if (WEBP_DIR) {
      try {
        const sharp = (await import(pathToFileURL(req.resolve("sharp")).href)).default;
        webpPath = path.join(WEBP_DIR, `${card.file}.webp`);
        await sharp(png).resize(W, H, { kernel: "lanczos3" }).webp({ quality: 86, effort: 5 }).toFile(webpPath);
      } catch (e) {
        console.warn(`  ! webp 변환 실패: ${e.message}`);
      }
    }
    written.push({ file: path.basename(pngPath), webp: webpPath, bytes: png.length });
    console.log(`  ✓ ${path.basename(pngPath)}  ${(png.length / 1024).toFixed(0)}KB${webpPath ? "  + webp" : ""}`);
  }
} finally {
  await browser.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// 렌더 기록 — 다음 실행이 같은 회차를 두 번 굽지 않게 한다
const manifestPath = path.join(HERE, "data", "last-render.json");
fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
let prev = {};
try {
  prev = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
} catch {
  /* 첫 실행 */
}
const key = `${data.date}|${badgeLabel}`;
prev.runs = prev.runs || {};
prev.runs[key] = {
  date: data.date,
  label: badgeLabel,
  renderedAt: new Date().toISOString(),
  files: written.map((w) => w.file),
  dir: PNG_DIR,
};
prev.latest = prev.runs[key];
fs.writeFileSync(manifestPath, `${JSON.stringify(prev, null, 1)}\n`, "utf8");

console.log(`✓ ${targets.length}장 · ${PNG_DIR}`);
