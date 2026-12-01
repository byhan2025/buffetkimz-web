#!/usr/bin/env python3
"""장초반/장마감 시장 흐름 수집기 — v1.0 (2026-12-01)

무엇을 하나
  네이버 증권 공개 시세(비로그인 공개 API, m.stock.naver.com)만 읽어서
  ① 코스피·코스닥 지수, ② 업종·테마 등락률 순위, ③ 전 종목 등락률 상·하위,
  ④ 거래대금 상위, ⑤ 주도 업종의 종목별 등락·거래대금(트리맵 재료),
  ⑥ 주도 종목 관련 공개 뉴스 헤드라인을 한 번에 모아 JSON으로 떨어뜨린다.

  타사(핀업 등)의 독자 가공 데이터는 쓰지 않는다. 수집 대상은 공개 시세와
  공개 뉴스 헤드라인뿐이고, 출처는 JSON의 source 에 그대로 적는다.

쓰는 법
  python3 scripts/market-flow/fetch_market_flow.py                    # 오늘 장마감 기준
  python3 scripts/market-flow/fetch_market_flow.py --label "10:00 장초반"
  python3 scripts/market-flow/fetch_market_flow.py --no-news          # 뉴스 없이 시세만
  python3 scripts/market-flow/fetch_market_flow.py --self-test        # 파싱만 검증(네트워크 없이)

출력
  scripts/market-flow/data/{YYYY-MM-DD}.json   (--label 로 파일명 접미사 지정 가능)
  scripts/market-flow/data/latest.json

종료 코드: 0 성공 · 1 데이터 검증 실패 · 2 사용법/네트워크 오류
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE.parent.parent
DATA_DIR = HERE / "data"

KST = timezone(timedelta(hours=9))
BASE = "https://m.stock.naver.com"
UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
)

# 등락률 상·하위를 뽑을 때 쓰는 최소 거래대금(백만원). 잡주 한 줄짜리 급등을 걸러낸다.
MIN_VALUE_FOR_RANK = 3000  # 30억원
TOP_N_RANK = 8
TOP_N_VALUE = 10
TOP_N_SECTOR = 8
TOP_N_SECTOR_STOCKS = 12
THEME_TOP = 6


# ── HTTP ────────────────────────────────────────────────────────────────────
def get_json(path: str, retries: int = 3, timeout: float = 20.0):
    url = path if path.startswith("http") else f"{BASE}{path}"
    last_err: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": UA,
                "Accept": "application/json",
                "Accept-Language": "ko-KR,ko;q=0.9",
                "Referer": f"{BASE}/",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                if res.status != 200:
                    raise io_error(f"HTTP {res.status}")
                raw = res.read(6_000_000)
            return json.loads(raw.decode("utf-8"))
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError, ValueError) as exc:
            last_err = exc
            time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"{url} 요청 실패: {last_err}")


def io_error(msg: str) -> RuntimeError:
    return RuntimeError(msg)


# ── 숫자 도우미 ─────────────────────────────────────────────────────────────
def num(value, default=0.0) -> float:
    if value is None:
        return default
    if isinstance(value, (int, float)):
        return float(value)
    s = str(value).replace(",", "").replace("%", "").strip()
    if not s or s in {"N/A", "-", "None"}:
        return default
    try:
        return float(s)
    except ValueError:
        return default


def eok(million_krw: float) -> float:
    """백만원 → 억원."""
    return round(million_krw / 100.0, 1)


def eok_label(million_krw: float) -> str:
    """백만원 → '3조 4,516억' 형태."""
    won = million_krw * 1_000_000
    jo = int(won // 1_000_000_000_000)
    eokv = int((won % 1_000_000_000_000) // 100_000_000)
    if jo:
        return f"{jo}조 {eokv:,}억"
    return f"{eokv:,}억"


def won_label(price: float) -> str:
    return f"{int(round(price)):,}원"


# ── 수집 단위 ───────────────────────────────────────────────────────────────
def fetch_index(code: str) -> dict:
    d = get_json(f"/api/index/{code}/basic")
    return {
        "code": code,
        "name": d.get("stockName") or code,
        "value": d.get("closePrice"),
        "change": d.get("compareToPreviousClosePrice"),
        "changeRate": num(d.get("fluctuationsRatio")),
        "direction": (d.get("compareToPreviousPrice") or {}).get("name"),
        "tradedAt": d.get("localTradedAt"),
        "marketStatus": d.get("marketStatus"),
    }


def fetch_groups(kind: str) -> list[dict]:
    """kind: 'industry' | 'theme' — 등락률 순으로 정렬되어 온다."""
    out: list[dict] = []
    for page in (1, 2):
        d = get_json(f"/api/stocks/{kind}?page={page}&pageSize=100")
        groups = d.get("groups") or []
        out.extend(groups)
        if len(out) >= int(d.get("totalCount") or 0) or not groups:
            break
    rows = []
    for g in out:
        rows.append(
            {
                "no": g.get("no"),
                "name": g.get("name"),
                "changeRate": num(g.get("changeRate")),
                "total": int(g.get("totalCount") or 0),
                "rise": int(g.get("riseCount") or 0),
                "fall": int(g.get("fallCount") or 0),
                "flat": int(g.get("steadyCount") or 0),
            }
        )
    rows.sort(key=lambda r: r["changeRate"], reverse=True)
    return rows


def fetch_group_stocks(kind: str, no: int, limit: int = 100) -> list[dict]:
    out: list[dict] = []
    for page in (1,):
        d = get_json(f"/api/stocks/{kind}/{no}?page={page}&pageSize={limit}")
        out.extend(d.get("stocks") or [])
    rows = []
    for s in out:
        if s.get("stockEndType") not in (None, "stock"):
            continue
        rows.append(
            {
                "code": s.get("itemCode"),
                "name": s.get("stockName"),
                "price": num(s.get("closePrice")),
                "changeRate": num(s.get("fluctuationsRatio")),
                "value": num(s.get("accumulatedTradingValue")),
                "market": "KOSDAQ" if str(s.get("sosok")) == "1" else "KOSPI",
            }
        )
    return rows


def fetch_market_page(market: str, page: int, size: int = 100) -> dict:
    return get_json(f"/api/stocks/marketValue/{market}?page={page}&pageSize={size}")


def scan_market(market: str, workers: int = 6) -> tuple[list[dict], dict]:
    first = fetch_market_page(market, 1)
    total = int(first.get("totalCount") or 0)
    pages = max(1, math.ceil(total / 100))
    pages = min(pages, 40)  # 안전 상한
    payloads = [first]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(fetch_market_page, market, p) for p in range(2, pages + 1)]
        for fut in futures:
            try:
                payloads.append(fut.result())
            except Exception as exc:  # noqa: BLE001
                print(f"  ! {market} 페이지 실패: {exc}", file=sys.stderr)
    rows: list[dict] = []
    meta = {
        "market": market,
        "totalCount": first.get("totalCount"),
        "marketStatus": first.get("marketStatus"),
        "localOpenTimeDesc": first.get("localOpenTimeDesc"),
    }
    for payload in payloads:
        for s in payload.get("stocks") or []:
            if s.get("stockEndType") not in (None, "stock"):
                continue
            name = s.get("stockName") or ""
            if name.endswith(("우", "우B", "우C")) and len(name) > 2:
                continue  # 우선주 제외
            rows.append(
                {
                    "code": s.get("itemCode"),
                    "name": name,
                    "market": market,
                    "price": num(s.get("closePrice")),
                    "changeRate": num(s.get("fluctuationsRatio")),
                    "value": num(s.get("accumulatedTradingValue")),
                    "marketCap": num(s.get("marketValue")),
                    "tradedAt": s.get("localTradedAt"),
                }
            )
    return rows, meta


def fetch_news(code: str, name: str, limit: int = 3) -> list[dict]:
    try:
        groups = get_json(f"/api/news/stock/{code}?page=1&pageSize={limit}")
    except RuntimeError:
        return []
    items: list[dict] = []
    for grp in groups or []:
        for it in grp.get("items") or []:
            title = (it.get("titleFull") or it.get("title") or "").strip()
            if not title:
                continue
            items.append(
                {
                    "title": title,
                    "press": it.get("officeName"),
                    "datetime": it.get("datetime"),
                    "url": it.get("mobileNewsUrl") or "",
                    "stock": name,
                    "code": code,
                }
            )
    # 최신 순
    items.sort(key=lambda x: x.get("datetime") or "", reverse=True)
    return items[:limit]


# ── 계산 ────────────────────────────────────────────────────────────────────
def market_temperature(indices: list[dict], breadth: dict) -> dict:
    up_ratio = breadth["up"] / breadth["total"] if breadth["total"] else 0.5
    idx_avg = sum(i["changeRate"] for i in indices) / len(indices) if indices else 0.0
    score = 100 * (0.6 * up_ratio + 0.4 * (0.5 + max(-3.0, min(3.0, idx_avg)) / 6.0))
    score = round(max(0.0, min(100.0, score)))
    if score >= 70:
        label = "뜨거움"
    elif score >= 55:
        label = "온기"
    elif score >= 45:
        label = "혼조"
    elif score >= 30:
        label = "냉기"
    else:
        label = "차가움"
    return {
        "score": score,
        "label": label,
        "upRatio": round(up_ratio, 4),
        "indexAvgRate": round(idx_avg, 2),
        "formula": "상승 종목 비율 60% + 코스피·코스닥 평균 등락률(±3%) 40%",
    }


def build_indices(idx_list: list[dict]) -> list[dict]:
    out = []
    for i in idx_list:
        out.append(
            {
                "code": i["code"],
                "name": i["name"],
                "value": i["value"],
                "change": i["change"],
                "changeRate": round(i["changeRate"], 2),
                "tone": "up" if i["changeRate"] > 0 else ("down" if i["changeRate"] < 0 else "flat"),
            }
        )
    return out


def rank_lists(stocks: list[dict]) -> dict:
    liquid = [s for s in stocks if s["value"] >= MIN_VALUE_FOR_RANK]
    gainers = sorted(liquid, key=lambda s: s["changeRate"], reverse=True)[:TOP_N_RANK]
    losers = sorted(liquid, key=lambda s: s["changeRate"])[:TOP_N_RANK]
    by_value = sorted(stocks, key=lambda s: s["value"], reverse=True)[:TOP_N_VALUE]
    return {
        "minValueEok": round(MIN_VALUE_FOR_RANK / 100, 1),
        "gainers": [stock_row(s, rank) for rank, s in enumerate(gainers, 1)],
        "losers": [stock_row(s, rank) for rank, s in enumerate(losers, 1)],
        "tradingValue": [stock_row(s, rank) for rank, s in enumerate(by_value, 1)],
    }


def stock_row(s: dict, rank: int | None = None) -> dict:
    row = {
        "name": s["name"],
        "code": s["code"],
        "market": s["market"],
        "price": int(round(s["price"])),
        "priceLabel": won_label(s["price"]),
        "changeRate": round(s["changeRate"], 2),
        "tone": "up" if s["changeRate"] > 0 else ("down" if s["changeRate"] < 0 else "flat"),
        "valueEok": eok(s["value"]),
        "valueLabel": eok_label(s["value"]),
    }
    if rank is not None:
        row["rank"] = rank
    return row


def pick_sector(industries: list[dict], key: str) -> dict | None:
    pool = [g for g in industries if g["total"] >= 5]
    if not pool:
        pool = industries
    if not pool:
        return None
    return pool[0] if key == "top" else pool[-1]


def sector_block(group: dict, kind: str, max_stocks: int) -> dict:
    stocks = fetch_group_stocks(kind, int(group["no"]), limit=100)
    stocks.sort(key=lambda s: s["value"], reverse=True)
    keep = stocks[:max_stocks]
    return {
        "no": group["no"],
        "name": group["name"],
        "changeRate": round(group["changeRate"], 2),
        "rise": group["rise"],
        "fall": group["fall"],
        "total": group["total"],
        "valueEok": eok(sum(s["value"] for s in stocks)),
        "stockCount": len(stocks),
        "stocks": [
            {
                "name": s["name"],
                "code": s["code"],
                "market": s["market"],
                "changeRate": round(s["changeRate"], 2),
                "valueEok": eok(s["value"]),
                "priceLabel": won_label(s["price"]),
            }
            for s in keep
        ],
    }


# ── 메인 ────────────────────────────────────────────────────────────────────
def self_test() -> int:
    """네트워크 없이 파싱 도우미만 검증한다(등록·CI 확인용)."""
    assert abs(eok(3_451_570) - 34_515.7) < 0.1
    assert eok_label(3_451_570) == "3조 4,515억"
    assert eok_label(85_430) == "854억"
    assert won_label(194800) == "194,800원"
    assert num("1,234.5") == 1234.5 and num("N/A") == 0.0
    broad = {"total": 10, "up": 8, "down": 2, "flat": 0}
    t = market_temperature([{"changeRate": 1.0}, {"changeRate": -0.5}], broad)
    assert 0 <= t["score"] <= 100 and t["formula"]
    print("self-test ok")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="네이버 증권 공개 시세로 장초반/장마감 흐름 JSON을 만든다")
    ap.add_argument("--date", default=datetime.now(KST).strftime("%Y-%m-%d"), help="기준일(YYYY-MM-DD)")
    ap.add_argument("--label", default="장마감", help="기준 라벨 (예: '10:00 장초반', '장마감')")
    ap.add_argument("--tag", default="", help="파일명 접미사 (예: 1000 → 2026-12-01-1000.json)")
    ap.add_argument("--out-dir", default=str(DATA_DIR), help="출력 폴더(날짜별 원본 보관)")
    ap.add_argument(
        "--site-dir",
        default=str(APP / "src/data/market-flow"),
        help="웹 페이지가 읽는 latest.json 폴더(빈 문자열이면 쓰지 않음)",
    )
    ap.add_argument("--no-news", action="store_true", help="뉴스 헤드라인을 수집하지 않는다")
    ap.add_argument("--quiet", action="store_true")
    ap.add_argument("--self-test", action="store_true", help="파싱 도우미만 검증")
    args = ap.parse_args()

    if args.self_test:
        return self_test()

    log = (lambda *a: None) if args.quiet else (lambda *a: print(*a, file=sys.stderr))
    started = datetime.now(KST)

    try:
        log("· 지수 수집")
        indices_raw = [fetch_index("KOSPI"), fetch_index("KOSDAQ")]
        log("· 업종·테마 순위 수집")
        industries = fetch_groups("industry")
        themes = fetch_groups("theme")
        log(f"· 전 종목 스캔 (업종 {len(industries)} · 테마 {len(themes)})")
        kospi, kospi_meta = scan_market("KOSPI")
        kosdaq, kosdaq_meta = scan_market("KOSDAQ")
    except RuntimeError as exc:
        print(f"✗ 수집 실패: {exc}", file=sys.stderr)
        return 2

    stocks = kospi + kosdaq
    if len(stocks) < 500:
        print(f"✗ 종목 수가 비정상입니다({len(stocks)}개) — 파싱 형식이 바뀌었을 수 있습니다", file=sys.stderr)
        return 1

    up = sum(1 for s in stocks if s["changeRate"] > 0)
    down = sum(1 for s in stocks if s["changeRate"] < 0)
    flat = len(stocks) - up - down
    breadth = {"total": len(stocks), "up": up, "down": down, "flat": flat}

    # 주도 업종·테마
    lead_ind = pick_sector(industries, "top")
    weak_ind = pick_sector(industries, "bottom")
    log("· 주도 업종 종목 구성")
    lead_block = sector_block(lead_ind, "industry", TOP_N_SECTOR_STOCKS) if lead_ind else None
    weak_block = sector_block(weak_ind, "industry", 6) if weak_ind else None

    # 트리맵: 상위 업종 + 하위 2개
    treemap_groups = [g for g in industries if g["total"] >= 5][:TOP_N_SECTOR]
    tail = [g for g in industries if g["total"] >= 5][-2:]
    for g in tail:
        if g not in treemap_groups:
            treemap_groups.append(g)
    log(f"· 트리맵 업종 {len(treemap_groups)}개 종목 수집")
    sectors = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(sector_block, g, "industry", 8): g for g in treemap_groups}
        for fut in futs:
            try:
                sectors.append(fut.result())
            except Exception as exc:  # noqa: BLE001
                print(f"  ! 업종 {futs[fut]['name']} 실패: {exc}", file=sys.stderr)
    sectors.sort(key=lambda s: s["changeRate"], reverse=True)
    # 거래대금이 지나치게 작은 업종(예: 40억)은 지도에서 빼둔다 — 넓이 하한 때문에
    # 실제보다 커 보이는 타일이 생기는 것을 막는다. 남는 게 5개 미만이면 거래대금 순으로 채운다.
    MIN_SECTOR_EOK = 200
    big = [s for s in sectors if s["valueEok"] >= MIN_SECTOR_EOK]
    if len(big) < 5:
        extra = sorted(sectors, key=lambda s: s["valueEok"], reverse=True)
        big = extra[:5]
    dropped = [s["name"] for s in sectors if s not in big]
    sectors = big

    # 테마 상위 (이름·등락·상승/하락 개수만)
    theme_top = [
        {
            "no": g["no"],
            "name": g["name"],
            "changeRate": round(g["changeRate"], 2),
            "rise": g["rise"],
            "fall": g["fall"],
            "total": g["total"],
        }
        for g in themes[:THEME_TOP]
    ]
    theme_weak = [
        {
            "no": g["no"],
            "name": g["name"],
            "changeRate": round(g["changeRate"], 2),
            "rise": g["rise"],
            "fall": g["fall"],
            "total": g["total"],
        }
        for g in themes[-2:]
    ]

    ranks = rank_lists(stocks)

    # 뉴스: 거래대금 1위 종목 + 주도 업종 대표 종목
    news_block: dict = {}
    if not args.no_news:
        log("· 뉴스 헤드라인")
        top_value = ranks["tradingValue"][0]
        try:
            news_block["topValue"] = {
                "stock": top_value["name"],
                "code": top_value["code"],
                "items": fetch_news(top_value["code"], top_value["name"]),
            }
        except Exception as exc:  # noqa: BLE001
            print(f"  ! 뉴스 실패({top_value['name']}): {exc}", file=sys.stderr)
        if lead_block and lead_block["stocks"]:
            rep = lead_block["stocks"][0]
            try:
                news_block["leadSector"] = {
                    "stock": rep["name"],
                    "code": rep["code"],
                    "sector": lead_block["name"],
                    "items": fetch_news(rep["code"], rep["name"]),
                }
            except Exception as exc:  # noqa: BLE001
                print(f"  ! 뉴스 실패({rep['name']}): {exc}", file=sys.stderr)

    traded_at = max((s.get("tradedAt") or "") for s in stocks[:50]) if stocks else None
    status = kospi_meta.get("marketStatus") or kosdaq_meta.get("marketStatus")

    payload = {
        "date": args.date,
        "generatedAt": started.isoformat(timespec="seconds"),
        "label": args.label,
        "session": {
            "marketStatus": status,
            "lastTradedAt": traded_at,
            "kospiTotal": kospi_meta.get("totalCount"),
            "kosdaqTotal": kosdaq_meta.get("totalCount"),
        },
        "source": {
            "quotes": "네이버 증권 공개 시세 (m.stock.naver.com)",
            "news": "네이버 뉴스 공개 헤드라인 (종목별 최신 기사)",
            "note": "공개 시세·헤드라인만 사용. 타사 가공 데이터·유료 리포트는 쓰지 않는다.",
        },
        "indices": build_indices(indices_raw),
        "breadth": breadth,
        "temperature": market_temperature(indices_raw, breadth),
        "industries": [
            {k: (round(v, 2) if k == "changeRate" else v) for k, v in g.items()} for g in industries
        ],
        "themes": theme_top,
        "themesWeak": theme_weak,
        "leadSector": lead_block,
        "weakSector": weak_block,
        "sectors": sectors,
        "sectorsDropped": dropped,
        "ranks": ranks,
        "news": news_block,
    }

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    suffix = f"-{args.tag}" if args.tag else ""
    target = out_dir / f"{args.date}{suffix}.json"
    text = json.dumps(payload, ensure_ascii=False, indent=1)
    target.write_text(text + "\n", encoding="utf-8")
    (out_dir / "latest.json").write_text(text + "\n", encoding="utf-8")
    if args.site_dir:
        site_dir = Path(args.site_dir)
        site_dir.mkdir(parents=True, exist_ok=True)
        (site_dir / "latest.json").write_text(text + "\n", encoding="utf-8")

    # 오늘 무엇으로 언제 그렸는지 — 다음 실행이 같은 회차를 두 번 만들지 않게 한다
    manifest = out_dir / "last-fetch.json"
    try:
        prev = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {}
    except (OSError, ValueError):
        prev = {}
    prev_key = f"{args.date}|" + (args.tag or "close")
    prev.setdefault("runs", {})[prev_key] = {
        "date": args.date,
        "label": args.label,
        "fetchedAt": started.isoformat(timespec="seconds"),
        "file": target.name,
        "marketStatus": status,
    }
    prev["latest"] = prev["runs"][prev_key]
    manifest.write_text(json.dumps(prev, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    if not args.quiet:
        idx = ", ".join(f"{i['name']} {i['value']}({i['changeRate']:+.2f}%)" for i in payload["indices"])
        print(f"✓ {target}  ({len(text):,} bytes)")
        if args.site_dir:
            print(f"  웹 반영: {Path(args.site_dir) / 'latest.json'}")
        print(f"  {idx} · 상승 {up} / 하락 {down} / 보합 {flat} (총 {breadth['total']})")
        print(f"  온도 {payload['temperature']['score']}점({payload['temperature']['label']})")
        if lead_block:
            print(f"  주도 업종 {lead_block['name']} {lead_block['changeRate']:+.2f}% · 대표 {lead_block['stocks'][0]['name']}")
        tv = ranks["tradingValue"][0]
        print(f"  거래대금 1위 {tv['name']} {tv['valueLabel']} ({tv['changeRate']:+.2f}%)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
