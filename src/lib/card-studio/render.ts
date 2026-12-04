/**
 * 무료 명함 스튜디오 — 캔버스 그리기.
 *
 * 화면 미리보기와 내려받는 PNG가 같은 함수로 그려진다. 그래서 보이는 것과 저장되는 것이
 * 어긋나지 않는다. 좌표는 800×1200 논리 공간에서 쓰고, 배율만 바꿔 해상도를 올린다.
 *
 * 배치는 위(이름)·가운데(한 줄 소개)·아래(연락처) 세 층으로 잡는다. 소개와 연락처를
 * 아래에 붙여 두면 비어 있는 자리가 카드 한가운데가 아니라 이름 아래에 생겨, 채우지 않은
 * 칸이 아니라 여백으로 읽힌다.
 *
 * 서버로 보내는 값은 없다. QR도 이 브라우저 안에서 계산해 그린다.
 */
import QRCode from "qrcode";
import {
  contactRows,
  formatPhone,
  initialsOf,
  linkName,
  templateById,
  type CardData,
  type Palette,
  type Template,
} from "./model";

export const CARD_W = 800;
export const CARD_H = 1000;

const SANS =
  '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

export type DrawOptions = {
  /** QR에 넣을 주소 (보통 공유 링크) */
  qrText?: string;
  /** 프로필 사진 (이미 디코딩된 이미지) */
  img?: HTMLImageElement | null;
};

/* ------------------------------------------------------------------ 기본기 */

function setFont(ctx: Ctx, size: number, weight: number, tracking = 0) {
  ctx.font = `${weight} ${size}px ${SANS}`;
  ctx.letterSpacing = tracking ? `${tracking}px` : "0px";
}

function tokenize(line: string): string[] {
  const AnyIntl = Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      opts?: { granularity: string }
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
  };
  if (AnyIntl.Segmenter) {
    const seg = new AnyIntl.Segmenter("ko", { granularity: "word" });
    return Array.from(seg.segment(line), (s) => s.segment);
  }
  return line.match(/\s+|[^\s]+/g) ?? (line ? [line] : []);
}

/** 줄바꿈 — 낱말 단위로 접고, 한 낱말이 폭을 넘으면 글자 단위로 자른다. */
function wrapLines(ctx: Ctx, text: string, maxW: number, maxLines: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (!paragraph.trim()) continue;
    let line = "";
    for (const token of tokenize(paragraph)) {
      const next = line + token;
      if (ctx.measureText(next).width <= maxW) {
        line = next;
        continue;
      }
      if (line.trim()) out.push(line.trimEnd());
      line = token.trimStart();
      while (ctx.measureText(line).width > maxW && line.length > 1) {
        let cut = line.length;
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxW) cut -= 1;
        out.push(line.slice(0, cut));
        line = line.slice(cut);
      }
      if (out.length >= maxLines) break;
    }
    if (line.trim()) out.push(line.trimEnd());
    if (out.length >= maxLines) break;
  }
  if (out.length > maxLines) out.length = maxLines;
  if (out.length === maxLines) {
    const last = out[maxLines - 1];
    if (ctx.measureText(last).width > maxW - 12) {
      out[maxLines - 1] = `${last.slice(0, Math.max(1, last.length - 1))}…`;
    }
  }
  return out;
}

function ellipsize(ctx: Ctx, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let cut = text.length;
  while (cut > 1 && ctx.measureText(`${text.slice(0, cut)}…`).width > maxW) cut -= 1;
  return `${text.slice(0, cut)}…`;
}

/** 폭에 맞는 글자 크기 — 큰 후보부터 재 보고 처음 들어가는 값을 쓴다. */
function fitSize(ctx: Ctx, text: string, maxW: number, sizes: number[], weight: number, tracking = 0): number {
  for (const size of sizes) {
    setFont(ctx, size, weight, tracking);
    if (ctx.measureText(text).width <= maxW) return size;
  }
  return sizes[sizes.length - 1];
}

function blockHeight(ctx: Ctx, text: string, size: number, maxW: number, maxLines: number, lineHeight = 1.28): number {
  setFont(ctx, size, 400, 0);
  const lines = wrapLines(ctx, text, maxW, maxLines);
  return (lines.length - 1) * lineHeight * size + size * 1.02;
}

type Block = {
  size: number;
  weight?: number;
  color: string;
  maxW: number;
  maxLines?: number;
  lineHeight?: number;
  align?: "left" | "center" | "right";
  tracking?: number;
  /** 블록 위쪽 y (글자 상자 기준) */
  top: number;
  /** 가로 기준점 — align에 따라 왼쪽 끝·가운데·오른쪽 끝 */
  x: number;
};

/** 글 블록을 그리고 아래쪽 y를 돌려준다. */
function textBlock(ctx: Ctx, text: string, block: Block): number {
  const size = block.size;
  const lh = (block.lineHeight ?? 1.28) * size;
  setFont(ctx, size, block.weight ?? 400, block.tracking ?? 0);
  const lines = wrapLines(ctx, text, block.maxW, block.maxLines ?? 1);
  ctx.fillStyle = block.color;
  ctx.textAlign = block.align ?? "left";
  let y = block.top + size * 0.78;
  for (const line of lines) {
    ctx.fillText(line, block.x, y);
    y += lh;
  }
  ctx.textAlign = "left";
  return block.top + (lines.length - 1) * lh + size * 1.02;
}

function paintBackground(ctx: Ctx, p: Palette) {
  if (p.bg2) {
    const g = ctx.createLinearGradient(0, 0, CARD_W * 0.35, CARD_H);
    g.addColorStop(0, p.bg);
    g.addColorStop(1, p.bg2);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = p.bg;
  }
  ctx.fillRect(0, 0, CARD_W, CARD_H);
}

/** 어두운 바탕 위에만 얹는 아주 옅은 빛 — 카드가 종이처럼 평평해 보이지 않게. */
function accentGlow(ctx: Ctx, p: Palette) {
  const g = ctx.createRadialGradient(CARD_W * 0.88, CARD_H * 0.06, 20, CARD_W * 0.88, CARD_H * 0.06, 460);
  g.addColorStop(0, withAlpha(p.accent, 0.16));
  g.addColorStop(1, withAlpha(p.accent, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
}

function withAlpha(color: string, alpha: number): string {
  const hex = color.replace("#", "");
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return color;
}

/** 바탕이 어두운지 — 밝기를 재서 0.42보다 어두우면 어두운 카드로 본다. */
function isDark(p: Palette): boolean {
  const hex = p.bg.replace("#", "");
  if (hex.length !== 6) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.42;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** 이미지를 영역에 꽉 차게 잘라 그린다(cover). */
function drawCover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawAvatar(
  ctx: Ctx,
  opt: {
    img: HTMLImageElement | null;
    x: number;
    y: number;
    size: number;
    shape: "circle" | "square";
    bg: string;
    ink: string;
    initials: string;
    ring?: string;
    radius?: number;
  }
) {
  const { x, y, size } = opt;
  ctx.save();
  ctx.beginPath();
  if (opt.shape === "circle") {
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  } else {
    roundRect(ctx, x, y, size, size, opt.radius ?? size * 0.22);
  }
  ctx.clip();
  if (opt.img) {
    drawCover(ctx, opt.img, x, y, size, size);
  } else {
    ctx.fillStyle = opt.bg;
    ctx.fillRect(x, y, size, size);
    const fs = opt.initials.length > 1 ? size * 0.34 : size * 0.42;
    setFont(ctx, fs, 600, 0);
    ctx.fillStyle = opt.ink;
    ctx.textAlign = "center";
    ctx.fillText(opt.initials, x + size / 2, y + size / 2 + fs * 0.35);
    ctx.textAlign = "left";
  }
  ctx.restore();
  if (opt.ring) {
    ctx.save();
    ctx.strokeStyle = opt.ring;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (opt.shape === "circle") {
      ctx.arc(x + size / 2, y + size / 2, size / 2 - 0.6, 0, Math.PI * 2);
    } else {
      roundRect(ctx, x + 0.6, y + 0.6, size - 1.2, size - 1.2, opt.radius ?? size * 0.22);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ 태그 */

type TagOpts = {
  size: number;
  color: string;
  bg: string;
  border?: string;
  radius: number;
  padX: number;
  padY: number;
  gap: number;
  maxW: number;
  maxRows?: number;
  align?: "left" | "center";
};

/** 알약 폭을 먼저 재고, 줄이 넘어가는 자리를 정한다. */
function planTags(ctx: Ctx, tags: string[], o: TagOpts) {
  setFont(ctx, o.size, 500, 0);
  const maxRows = o.maxRows ?? 2;
  const h = o.size + o.padY * 2;
  const rows: { tag: string; w: number }[][] = [[]];
  let used = 0;
  for (const tag of tags) {
    const w = ctx.measureText(tag).width + o.padX * 2;
    const row = rows[rows.length - 1];
    if (used + w > o.maxW && row.length && rows.length < maxRows) {
      rows.push([]);
      used = 0;
    }
    if (used + w > o.maxW && !row.length && w > o.maxW) continue;
    rows[rows.length - 1].push({ tag, w });
    used += w + o.gap;
  }
  const count = rows.filter((r) => r.length).length;
  return { rows: rows.filter((r) => r.length), height: count * h + Math.max(0, count - 1) * o.gap, h };
}

function drawTags(
  ctx: Ctx,
  tags: string[],
  x: number,
  top: number,
  o: TagOpts
): { height: number } {
  if (!tags.length) return { height: 0 };
  const plan = planTags(ctx, tags, o);
  setFont(ctx, o.size, 500, 0);
  plan.rows.forEach((row, r) => {
    const total = row.reduce((sum, item) => sum + item.w, 0) + (row.length - 1) * o.gap;
    let cx = o.align === "center" ? x - total / 2 : x;
    const cy = top + r * (plan.h + o.gap);
    for (const item of row) {
      if (o.bg) {
        ctx.fillStyle = o.bg;
        roundRect(ctx, cx, cy, item.w, plan.h, o.radius);
        ctx.fill();
      }
      if (o.border) {
        ctx.strokeStyle = o.border;
        ctx.lineWidth = 1;
        roundRect(ctx, cx + 0.5, cy + 0.5, item.w - 1, plan.h - 1, o.radius);
        ctx.stroke();
      }
      ctx.fillStyle = o.color;
      ctx.fillText(item.tag, cx + o.padX, cy + o.padY + o.size * 0.82);
      cx += item.w + o.gap;
    }
  });
  return { height: plan.height };
}

/* ------------------------------------------------------------------ 연락처 */

/**
 * 연락처 줄 — 아이콘 없이 글자만 쓴다. 작은 명함에서 아이콘은 형태가 뭉개지고,
 * 줄마다 붙는 작은 그림이 글자보다 먼저 눈에 들어와 읽기를 방해한다.
 */
function drawContacts(
  ctx: Ctx,
  d: CardData,
  x: number,
  top: number,
  o: { size: number; gap: number; color: string; linkColor: string; maxW: number; align?: "left" | "center" }
): number {
  const rows = contactRows(d);
  setFont(ctx, o.size, 400, 0);
  rows.forEach((row, i) => {
    ctx.fillStyle = row.icon === "link" ? o.linkColor : o.color;
    ctx.textAlign = o.align ?? "left";
    const text = ellipsize(ctx, row.text, o.maxW);
    ctx.fillText(text, x, top + i * (o.size + o.gap) + o.size * 0.86);
    ctx.textAlign = "left";
  });
  return rows.length * (o.size + o.gap) - (rows.length ? o.gap : 0);
}

function roleLine(d: CardData): string {
  return [d.org.trim(), d.role.trim()].filter(Boolean).join("  ·  ");
}

function qrReserve(hasQr: boolean, size = 116): number {
  return hasQr ? size + 28 : 0;
}

/** 명함 안 QR — 모듈을 정수 픽셀에 맞춰 흐려지지 않게 그린다. */
function drawQr(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  o: { dark: string; light?: string }
): boolean {
  if (!text) return false;
  let code: ReturnType<typeof QRCode.create>;
  try {
    code = QRCode.create(text, { errorCorrectionLevel: text.length > 160 ? "L" : "M" });
  } catch {
    return false;
  }
  const n = code.modules.size;
  const data = code.modules.data as unknown as Uint8Array;
  const quiet = 2;
  const units = n + quiet * 2;
  const integer = Math.floor(size / units);
  /* 모듈이 2px 아래로 내려가면 정수로 맞추지 않고 칸을 꽉 채운다 — 그대로 두면 QR이 손톱만 해진다 */
  const module = integer >= 2 ? integer : size / units;
  const total = module * units;
  const plate = 10;
  ctx.fillStyle = o.light ?? "#ffffff";
  roundRect(ctx, x - plate, y - plate, total + plate * 2, total + plate * 2, 8);
  ctx.fill();
  ctx.fillStyle = o.dark;
  const edge = integer >= 2 ? module : module + 0.22;
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (!data[row * n + col]) continue;
      ctx.fillRect(x + (col + quiet) * module, y + (row + quiet) * module, edge, edge);
    }
  }
  return true;
}

/* ------------------------------------------------------------------ 아래층 */

type Foot = {
  /** 연락처 첫 줄의 위쪽 y */
  contactTop: number;
  x: number;
  right: number;
  rule: boolean;
  ruleColor: string;
  introSize: number;
  introLines: number;
  introW?: number;
  introColor: string;
  introLineHeight?: number;
  tag?: TagOpts;
  contactSize: number;
  contactGap: number;
  contactColor: string;
  linkColor: string;
  align?: "left" | "center";
};

/**
 * 소개와 태그를 연락처 바로 위에 붙여 그리고, 그 묶음의 맨 위 y를 돌려준다.
 * 이름 아래 여백이 한 덩어리로 남아 여백처럼 읽히게 하는 것이 목적이다.
 */
function drawFoot(ctx: Ctx, d: CardData, o: Foot): number {
  const contactW = o.right - o.x;
  drawContacts(ctx, d, o.align === "center" ? (o.x + o.right) / 2 : o.x, o.contactTop, {
    size: o.contactSize,
    gap: o.contactGap,
    color: o.contactColor,
    linkColor: o.linkColor,
    maxW: contactW,
    align: o.align,
  });
  const ruleY = o.contactTop - 30;
  if (o.rule) {
    ctx.strokeStyle = o.ruleColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(o.x, ruleY + 0.5);
    ctx.lineTo(o.right, ruleY + 0.5);
    ctx.stroke();
  }

  let bottom = (o.rule ? ruleY - 26 : o.contactTop - 26);
  if (o.tag && d.tags.length) {
    const plan = planTags(ctx, d.tags, o.tag);
    const top = bottom - plan.height;
    drawTags(ctx, d.tags, o.align === "center" ? (o.x + o.right) / 2 : o.x, top, o.tag);
    bottom = top - 24;
  }
  if (d.intro) {
    const w = o.introW ?? o.right - o.x;
    const h = blockHeight(ctx, d.intro, o.introSize, w, o.introLines, o.introLineHeight ?? 1.5);
    textBlock(ctx, d.intro, {
      size: o.introSize,
      weight: 400,
      color: o.introColor,
      maxW: w,
      maxLines: o.introLines,
      lineHeight: o.introLineHeight ?? 1.5,
      top: bottom - h,
      x: o.align === "center" ? (o.x + o.right) / 2 : o.x,
      align: o.align,
    });
    return bottom - h;
  }
  return bottom;
}

/* ------------------------------------------------------------------ 배치 10종 */

const PAD = 72;

/* 1 · 클래식 — 사진·이름을 위에, 소개와 연락처를 아래에 */
function layoutClassic(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  if (isDark(p)) accentGlow(ctx, p);
  const inset = t.panel ? 34 : 0;
  if (t.panel) {
    ctx.save();
    ctx.shadowColor = "rgba(11,27,41,0.10)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, inset, inset, CARD_W - inset * 2, CARD_H - inset * 2, 26);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(11,27,41,0.06)";
    ctx.lineWidth = 1;
    roundRect(ctx, inset + 0.5, inset + 0.5, CARD_W - inset * 2 - 1, CARD_H - inset * 2 - 1, 26);
    ctx.stroke();
  }
  const left = PAD + inset;
  const right = CARD_W - PAD - inset;
  const hasQr = d.qr && !!o.qrText;
  const qrSize = 150;
  const nameX = left + 118;
  const nameMax = right - nameX - qrReserve(hasQr, qrSize);

  drawAvatar(ctx, {
    img: o.img ?? null,
    x: left,
    y: PAD + inset - 4,
    size: 100,
    shape: "circle",
    bg: p.soft,
    ink: p.accent,
    initials: initialsOf(d.name),
    ring: p.line,
  });

  const nameSize = fitSize(ctx, d.name || "이름", nameMax, [60, 52, 44, 36], 700, -1.1);
  const nameBottom = textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW: nameMax,
    maxLines: 2,
    lineHeight: 1.16,
    top: PAD + inset + 6,
    x: nameX,
    tracking: -1.2,
  });
  if (roleLine(d)) {
    setFont(ctx, 18, 500, 0);
    textBlock(ctx, ellipsize(ctx, roleLine(d), nameMax), {
      size: 18,
      weight: 500,
      color: p.sub,
      maxW: nameMax,
      maxLines: 1,
      top: nameBottom + 8,
      x: nameX,
    });
  }

  const rows = contactRows(d);
  const contactSize = 22;
  const gap = 15;
  const contactTop = CARD_H - PAD - inset - (rows.length * (contactSize + gap) - gap);
  const footTop = drawFoot(ctx, d, {
    contactTop,
    x: left,
    right,
    rule: true,
    ruleColor: p.line,
    introSize: 29,
    introLines: 3,
    introColor: p.sub,
    tag: {
      size: 16,
      color: p.accent,
      bg: p.soft,
      radius: 16,
      padX: 14,
      padY: 7,
      gap: 8,
      maxW: right - left,
    },
    contactSize,
    contactGap: gap,
    contactColor: p.ink,
    linkColor: p.accent,
  });

  /* 소개 묶음 위의 짧은 금색 선 — 비어 있는 가운데를 장식이 아니라 이음매로 만든다 */
  ctx.fillStyle = p.accent;
  ctx.fillRect(left, footTop - 52, 44, 3);

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - qrSize, PAD + inset - 4, qrSize, { dark: "#0b1b29", light: "#ffffff" });
}

/* 2 · 에디토리얼 — 큰 이름, 얇은 괘선, 아래에 소개·연락처 */
function layoutEditorial(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  if (isDark(p)) accentGlow(ctx, p);
  const left = PAD + 26;
  const right = CARD_W - PAD;
  const hasQr = d.qr && !!o.qrText;
  const maxW = right - left - qrReserve(hasQr, 148);

  ctx.fillStyle = p.accent;
  ctx.fillRect(PAD, PAD + 4, 3, 68);

  let y = PAD + 2;
  if (roleLine(d)) {
    y = textBlock(ctx, roleLine(d), {
      size: 15,
      weight: 600,
      color: p.accent,
      maxW,
      maxLines: 1,
      tracking: 0.6,
      top: y,
      x: left,
    });
  }
  const nameSize = fitSize(ctx, d.name || "이름", maxW, [70, 60, 50, 42, 35], 700, -1.8);
  y = textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW,
    maxLines: 2,
    lineHeight: 1.1,
    tracking: -1.8,
    top: y + 22,
    x: left,
  });

  ctx.strokeStyle = p.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, y + 34.5);
  ctx.lineTo(right, y + 34.5);
  ctx.stroke();

  const rows = contactRows(d);
  const contactSize = 20;
  const gap = 14;
  const contactTop = CARD_H - PAD - (rows.length * (contactSize + gap) - gap);
  drawFoot(ctx, d, {
    contactTop,
    x: left,
    right: right - qrReserve(hasQr, 148),
    rule: false,
    ruleColor: p.line,
    introSize: 26,
    introLines: 3,
    introColor: p.sub,
    tag: {
      size: 15,
      color: p.sub,
      bg: p.soft,
      radius: 3,
      padX: 10,
      padY: 5,
      gap: 7,
      maxW: right - left - qrReserve(hasQr, 148),
    },
    contactSize,
    contactGap: gap,
    contactColor: p.ink,
    linkColor: p.accent,
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - 148, CARD_H - PAD - 148, 148, { dark: "#0b1b29", light: "#ffffff" });
}

/* 3 · 센터 — 가운데 정렬, 여백으로 승부 */
function layoutCenter(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  if (isDark(p)) accentGlow(ctx, p);
  const cx = CARD_W / 2;
  const left = PAD + 40;
  const right = CARD_W - PAD - 40;
  const hasQr = d.qr && !!o.qrText;
  const nameMax = 560;

  drawAvatar(ctx, {
    img: o.img ?? null,
    x: cx - 48,
    y: PAD + 12,
    size: 96,
    shape: "circle",
    bg: p.soft,
    ink: p.accent,
    initials: initialsOf(d.name),
    ring: p.line,
  });

  let y = PAD + 152;
  const nameSize = fitSize(ctx, d.name || "이름", nameMax, [64, 55, 46, 38], 700, -1.6);
  y = textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW: nameMax,
    maxLines: 2,
    lineHeight: 1.14,
    align: "center",
    tracking: -1.4,
    top: y,
    x: cx,
  });
  if (roleLine(d)) {
    y = textBlock(ctx, roleLine(d), {
      size: 17.5,
      weight: 500,
      color: p.sub,
      maxW: nameMax + 20,
      maxLines: 1,
      align: "center",
      top: y + 10,
      x: cx,
    });
  }
  ctx.fillStyle = p.accent;
  ctx.fillRect(cx - 20, y + 30, 40, 2);

  const rows = contactRows(d);
  const contactSize = 19;
  const gap = 13;
  const contactTop = CARD_H - PAD - (rows.length * (contactSize + gap) - gap);
  const footRight = right - qrReserve(hasQr, 132);
  drawFoot(ctx, d, {
    contactTop,
    x: left,
    right: footRight,
    rule: true,
    ruleColor: p.line,
    introSize: 23,
    introLines: 3,
    introColor: p.sub,
    tag: {
      size: 15,
      color: p.accent,
      bg: p.soft,
      radius: 15,
      padX: 13,
      padY: 7,
      gap: 7,
      maxW: footRight - left,
      align: "center",
    },
    contactSize,
    contactGap: gap,
    contactColor: p.ink,
    linkColor: p.accent,
    align: "center",
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - 132, CARD_H - PAD - 132, 132, { dark: "#0b1b29", light: "#ffffff" });
}

/* 4 · 프레임 — 안쪽 테두리, 단정한 좌측 정렬 */
function layoutFrame(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  if (isDark(p)) accentGlow(ctx, p);
  const f = 38;
  if (t.panel) {
    ctx.save();
    ctx.shadowColor = "rgba(11,27,41,0.10)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = p.soft;
    roundRect(ctx, f, f, CARD_W - f * 2, CARD_H - f * 2, 18);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 1;
    roundRect(ctx, f + 0.5, f + 0.5, CARD_W - f * 2 - 1, CARD_H - f * 2 - 1, 18);
    ctx.stroke();
  }
  ctx.strokeStyle = p.accent;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(f + 19.5, f + 19.5, CARD_W - (f + 19) * 2, CARD_H - (f + 19) * 2);
  if (t.id === "inkgold") {
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1;
    ctx.strokeRect(f + 25.5, f + 25.5, CARD_W - (f + 25) * 2, CARD_H - (f + 25) * 2);
  }
  ctx.globalAlpha = 1;

  const left = f + 56;
  const right = CARD_W - f - 56;
  const hasQr = d.qr && !!o.qrText;
  const innerW = right - left - qrReserve(hasQr, 136);

  drawAvatar(ctx, {
    img: o.img ?? null,
    x: left,
    y: f + 50,
    size: 62,
    shape: "square",
    radius: 8,
    bg: p.soft,
    ink: p.accent,
    initials: initialsOf(d.name),
    ring: p.line,
  });
  if (roleLine(d)) {
    setFont(ctx, 16, 500, 0);
    textBlock(ctx, ellipsize(ctx, roleLine(d), innerW - 80), {
      size: 16,
      weight: 500,
      color: p.sub,
      maxW: innerW - 80,
      maxLines: 1,
      top: f + 70,
      x: left + 84,
    });
  }

  const nameSize = fitSize(ctx, d.name || "이름", innerW, [56, 48, 40, 33], 700, -1.3);
  textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW: innerW,
    maxLines: 2,
    lineHeight: 1.14,
    tracking: -1.2,
    top: f + 132,
    x: left,
  });

  const rows = contactRows(d);
  const contactSize = 19;
  const gap = 13;
  const contactTop = CARD_H - f - 50 - (rows.length * (contactSize + gap) - gap);
  drawFoot(ctx, d, {
    contactTop,
    x: left,
    right,
    rule: true,
    ruleColor: p.line,
    introSize: 24,
    introLines: 3,
    introColor: p.sub,
    tag: {
      size: 15,
      color: p.accent,
      bg: p.soft,
      border: p.line,
      radius: 3,
      padX: 10,
      padY: 5,
      gap: 7,
      maxW: right - left,
    },
    contactSize,
    contactGap: gap,
    contactColor: p.ink,
    linkColor: p.accent,
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - 136, f + 46, 136, { dark: "#0b1b29", light: "#ffffff" });
}

/* 5 · 사이드바 — 왼쪽 띠에 머리글자 */
function layoutSidebar(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  const band = 112;
  ctx.fillStyle = p.accent;
  ctx.fillRect(0, 0, band, CARD_H);

  setFont(ctx, 42, 600, 0);
  const initials = initialsOf(d.name);
  ctx.fillStyle = p.bg;
  ctx.textAlign = "center";
  ctx.fillText(initials, band / 2, 158);
  ctx.textAlign = "left";

  ctx.strokeStyle = p.bg;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(band / 2, 196.5);
  ctx.lineTo(band / 2, 262.5);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(band / 2, CARD_H - 72);
  ctx.rotate(-Math.PI / 2);
  setFont(ctx, 11.5, 600, 1.8);
  ctx.fillStyle = p.bg;
  ctx.textAlign = "left";
  ctx.fillText((d.org || d.role || "").toUpperCase().slice(0, 24), 0, 0);
  ctx.restore();

  const left = band + 58;
  const right = CARD_W - PAD;
  const hasQr = d.qr && !!o.qrText;
  const maxW = right - left - qrReserve(hasQr, 144);

  const nameSize = fitSize(ctx, d.name || "이름", maxW, [58, 50, 42, 35], 700, -1.3);
  const nameBottom = textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW,
    maxLines: 2,
    lineHeight: 1.12,
    tracking: -1.2,
    top: 118,
    x: left,
  });
  if (roleLine(d)) {
    textBlock(ctx, roleLine(d), {
      size: 16.5,
      weight: 500,
      color: p.sub,
      maxW,
      maxLines: 1,
      top: nameBottom + 10,
      x: left,
    });
  }

  ctx.fillStyle = p.accent;
  ctx.fillRect(left, nameBottom + 58, 40, 3);

  const rows = contactRows(d);
  const contactSize = 19;
  const gap = 14;
  const contactTop = CARD_H - PAD - (rows.length * (contactSize + gap) - gap);
  drawFoot(ctx, d, {
    contactTop,
    x: left,
    right: right - qrReserve(hasQr, 144),
    rule: true,
    ruleColor: p.line,
    introSize: 25,
    introLines: 3,
    introColor: p.sub,
    tag: {
      size: 15,
      color: p.accent,
      bg: p.soft,
      radius: 13,
      padX: 11,
      padY: 6,
      gap: 7,
      maxW: right - left,
    },
    contactSize,
    contactGap: gap,
    contactColor: p.ink,
    linkColor: p.accent,
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - 144, CARD_H - PAD - 144, 144, { dark: "#0b1b29", light: "#ffffff" });
}

/* 6 · 스플릿 — 위쪽 색면, 아래쪽 흰 면 */
function layoutSplit(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  const blockH = 372;
  ctx.fillStyle = p.accent;
  ctx.fillRect(0, 0, CARD_W, blockH);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, blockH, CARD_W, CARD_H - blockH);

  const hasQr = d.qr && !!o.qrText;
  drawAvatar(ctx, {
    img: o.img ?? null,
    x: CARD_W - PAD - 86,
    y: 96,
    size: 86,
    shape: "circle",
    bg: "rgba(255,255,255,0.22)",
    ink: "#ffffff",
    initials: initialsOf(d.name),
    ring: "rgba(255,255,255,0.65)",
  });

  if (roleLine(d)) {
    textBlock(ctx, roleLine(d), {
      size: 15,
      weight: 600,
      color: "rgba(255,255,255,0.86)",
      maxW: CARD_W - PAD * 2 - 110,
      maxLines: 1,
      tracking: 0.5,
      top: 120,
      x: PAD,
    });
  }
  textBlock(ctx, d.name || "이름", {
    size: fitSize(ctx, d.name || "이름", CARD_W - PAD * 2 - 110, [64, 55, 46, 38], 700, -1.5),
    weight: 700,
    color: "#ffffff",
    maxW: CARD_W - PAD * 2 - 110,
    maxLines: 2,
    lineHeight: 1.12,
    tracking: -1.4,
    top: 158,
    x: PAD,
  });

  const rows = contactRows(d);
  const contactSize = 19;
  const gap = 13;
  const contactTop = CARD_H - PAD - (rows.length * (contactSize + gap) - gap);
  drawFoot(ctx, d, {
    contactTop,
    x: PAD,
    right: CARD_W - PAD,
    rule: true,
    ruleColor: p.line,
    introSize: 25,
    introLines: 3,
    introColor: p.sub,
    tag: {
      size: 15,
      color: p.accent,
      bg: p.soft,
      radius: 15,
      padX: 13,
      padY: 7,
      gap: 7,
      maxW: CARD_W - PAD * 2,
    },
    contactSize,
    contactGap: gap,
    contactColor: p.ink,
    linkColor: p.accent,
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", CARD_W - PAD - 144, CARD_H - PAD - 144, 144, { dark: "#0b1b29", light: "#ffffff" });
}

/* 7 · 타일 — 아래 2×2 격자에 연락처 */
function layoutTiles(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  if (t.id === "blueprint") {
    ctx.strokeStyle = "rgba(232,241,255,0.055)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= CARD_W; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, CARD_H);
      ctx.stroke();
    }
    for (let y = 0; y <= CARD_H; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(CARD_W, y + 0.5);
      ctx.stroke();
    }
  } else {
    accentGlow(ctx, p);
  }

  const left = PAD;
  const right = CARD_W - PAD;
  const hasQr = d.qr && !!o.qrText;
  const maxW = right - left - qrReserve(hasQr, 150);

  if (roleLine(d)) {
    textBlock(ctx, roleLine(d), {
      size: 15,
      weight: 600,
      color: p.accent,
      maxW,
      maxLines: 1,
      tracking: 0.6,
      top: PAD,
      x: left,
    });
  }
  const nameSize = fitSize(ctx, d.name || "이름", maxW, [58, 50, 42, 35], 700, -1.3);
  textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW,
    maxLines: 2,
    lineHeight: 1.12,
    tracking: -1.2,
    top: PAD + 44,
    x: left,
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - 150, PAD - 6, 150, { dark: "#0b1b29", light: "#ffffff" });

  /* 2×2 타일 — 연락처를 먼저, 남는 칸은 태그로 채운다 */
  const items: { label: string; value: string }[] = [];
  contactCells(d).forEach((c) => items.push(c));
  for (const tag of d.tags) if (items.length < 4) items.push({ label: "전문 분야", value: tag });

  const gap = 20;
  const tileW = (right - left - gap) / 2;
  const tileH = 104;
  const gridTop = CARD_H - PAD - tileH * 2 - gap;
  items.slice(0, 4).forEach((item, i) => {
    const x = left + (i % 2) * (tileW + gap);
    const yy = gridTop + Math.floor(i / 2) * (tileH + gap);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    roundRect(ctx, x + 0.5, yy + 0.5, tileW - 1, tileH - 1, 10);
    ctx.stroke();
    setFont(ctx, 12.5, 600, 0.8);
    ctx.fillStyle = p.sub;
    ctx.fillText(item.label, x + 22, yy + 38);
    setFont(ctx, 18.5, 500, 0);
    ctx.fillStyle = p.ink;
    ctx.fillText(ellipsize(ctx, item.value, tileW - 44), x + 22, yy + 76);
  });

  if (d.intro) {
    const w = right - left - qrReserve(hasQr, 60);
    const h = blockHeight(ctx, d.intro, 23, w, 3, 1.5);
    textBlock(ctx, d.intro, {
      size: 23,
      weight: 400,
      color: p.sub,
      maxW: w,
      maxLines: 3,
      lineHeight: 1.5,
      top: gridTop - 34 - h,
      x: left,
    });
  }
}

/** 타일·격자용 짧은 항목 — 연락처를 네 칸으로 나눈다. */
function contactCells(d: CardData): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const phone = formatPhone(d.phone);
  if (phone) out.push({ label: "전화", value: phone });
  if (d.email.trim()) out.push({ label: "이메일", value: d.email.trim() });
  if (d.area.trim()) out.push({ label: "지역", value: d.area.trim() });
  const link = linkName(d);
  if (link) out.push({ label: "링크", value: link });
  return out;
}

/* 8 · 커버 — 사진을 바탕으로 깔고 아래에 정보 */
function layoutCover(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  if (o.img) {
    drawCover(ctx, o.img, 0, 0, CARD_W, CARD_H);
    const g = ctx.createLinearGradient(0, 250, 0, CARD_H);
    g.addColorStop(0, "rgba(6,20,20,0)");
    g.addColorStop(0.4, "rgba(6,20,20,0.68)");
    g.addColorStop(1, "rgba(6,20,20,0.94)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  } else {
    setFont(ctx, 460, 700, -12);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.textAlign = "right";
    ctx.fillText(initialsOf(d.name), CARD_W - 24, 560);
    ctx.textAlign = "left";
  }

  const left = PAD;
  const right = CARD_W - PAD;
  const hasQr = d.qr && !!o.qrText;
  const maxW = right - left - qrReserve(hasQr, 136);

  const rows = contactRows(d);
  const contactSize = 19;
  const gap = 12;
  const contactTop = CARD_H - PAD - (rows.length * (contactSize + gap) - gap);

  /* 이름 블록은 연락처 위쪽에 붙여 아래에서 위로 쌓는다 */
  const introH = d.intro ? blockHeight(ctx, d.intro, 21, maxW, 2, 1.5) : 0;
  const roleH = roleLine(d) ? 30 : 0;
  const nameSize = fitSize(ctx, d.name || "이름", maxW, [60, 51, 43, 35], 700, -1.3);
  const nameH = blockHeight(ctx, d.name || "이름", nameSize, maxW, 2, 1.12);
  let y = contactTop - 34 - (introH + 18) - nameH - roleH;
  y = Math.min(y, 600);

  if (roleLine(d)) {
    y = textBlock(ctx, roleLine(d), {
      size: 15,
      weight: 600,
      color: p.accent,
      maxW,
      maxLines: 1,
      tracking: 0.6,
      top: y,
      x: left,
    }) + 12;
  }
  y = textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW,
    maxLines: 2,
    lineHeight: 1.12,
    tracking: -1.2,
    top: y,
    x: left,
  });
  if (d.intro) {
    textBlock(ctx, d.intro, {
      size: 21,
      weight: 400,
      color: p.sub,
      maxW,
      maxLines: 2,
      lineHeight: 1.5,
      top: y + 18,
      x: left,
    });
  }

  drawContacts(ctx, d, left, contactTop, {
    size: contactSize,
    gap,
    color: p.ink,
    linkColor: p.accent,
    maxW: right - left - qrReserve(hasQr, 136),
  });

  if (hasQr) {
    drawQr(ctx, o.qrText ?? "", right - 140, CARD_H - PAD - 140, 140, {
      dark: "#0b1b29",
      light: "#ffffff",
    });
  }
}

/* 9 · 모노그램 — 머리글자를 크게 깔고 아래에 이름 */
function layoutMonogram(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  const left = PAD;
  const right = CARD_W - PAD;
  const hasQr = d.qr && !!o.qrText;

  setFont(ctx, 320, 700, -12);
  ctx.fillStyle = p.soft;
  ctx.textAlign = "right";
  ctx.fillText(initialsOf(d.name), CARD_W - 30, 430);
  ctx.textAlign = "left";

  ctx.fillStyle = p.accent;
  ctx.fillRect(left, PAD, 88, 6);

  const rows = contactRows(d);
  const contactSize = 19;
  const gap = 13;
  const contactTop = CARD_H - PAD - (rows.length * (contactSize + gap) - gap);

  const maxW = right - left - qrReserve(hasQr, 132);
  const introH = d.intro ? blockHeight(ctx, d.intro, 22, maxW - 40, 3, 1.5) : 0;
  const roleH = roleLine(d) ? 34 : 0;
  const nameSize = fitSize(ctx, d.name || "이름", maxW, [62, 53, 44, 36], 700, -1.5);
  const nameH = blockHeight(ctx, d.name || "이름", nameSize, maxW, 2, 1.12);
  let y = contactTop - 40 - introH - roleH - nameH;
  y = Math.min(y, 520);

  y = textBlock(ctx, d.name || "이름", {
    size: nameSize,
    weight: 700,
    color: p.ink,
    maxW,
    maxLines: 2,
    lineHeight: 1.12,
    tracking: -1.4,
    top: y,
    x: left,
  });
  if (roleLine(d)) {
    y = textBlock(ctx, roleLine(d), {
      size: 17,
      weight: 500,
      color: p.sub,
      maxW,
      maxLines: 1,
      top: y + 12,
      x: left,
    });
  }
  if (d.intro) {
    textBlock(ctx, d.intro, {
      size: 22,
      weight: 400,
      color: p.sub,
      maxW: maxW - 40,
      maxLines: 3,
      lineHeight: 1.5,
      top: y + 26,
      x: left,
    });
  }

  if (d.tags.length) {
    drawTags(ctx, d.tags, left, Math.max(y + 24, 470), {
      size: 15,
      color: p.accent,
      bg: p.soft,
      radius: 3,
      padX: 11,
      padY: 6,
      gap: 7,
      maxW: right - left,
    });
  }

  drawContacts(ctx, d, left, contactTop, {
    size: contactSize,
    gap,
    color: p.ink,
    linkColor: p.accent,
    maxW: right - left - qrReserve(hasQr, 132),
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - 132, CARD_H - PAD - 132, 132, { dark: "#0b1b29", light: "#ffffff" });
}

/* 10 · 격자 — 전문 분야를 칸으로 */
function layoutGrid(ctx: Ctx, d: CardData, t: Template, o: DrawOptions) {
  const p = t.p;
  const left = PAD;
  const right = CARD_W - PAD;
  const hasQr = d.qr && !!o.qrText;
  const maxW = right - left - qrReserve(hasQr, 146);

  if (roleLine(d)) {
    textBlock(ctx, roleLine(d), {
      size: 15,
      weight: 600,
      color: p.accent,
      maxW,
      maxLines: 1,
      tracking: 0.5,
      top: PAD,
      x: left,
    });
  }
  textBlock(ctx, d.name || "이름", {
    size: fitSize(ctx, d.name || "이름", maxW, [58, 50, 42, 35], 700, -1.3),
    weight: 700,
    color: p.ink,
    maxW,
    maxLines: 2,
    lineHeight: 1.12,
    tracking: -1.2,
    top: PAD + 44,
    x: left,
  });

  if (hasQr) drawQr(ctx, o.qrText ?? "", right - 146, PAD - 6, 146, { dark: "#0b1b29", light: "#ffffff" });

  /* 네 칸 — 전문 분야를 먼저, 남는 칸은 연락처 */
  const cells: { label: string; value: string }[] = d.tags.map((tag) => ({ label: "전문 분야", value: tag }));
  for (const c of contactCells(d)) if (cells.length < 4) cells.push(c);

  const gap = 18;
  const cellW = (right - left - gap) / 2;
  const cellH = 116;
  const gridTop = 388;
  cells.slice(0, 4).forEach((cell, i) => {
    const x = left + (i % 2) * (cellW + gap);
    const yy = gridTop + Math.floor(i / 2) * (cellH + gap);
    ctx.fillStyle = p.soft;
    roundRect(ctx, x, yy, cellW, cellH, 8);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.fillRect(x + 20, yy + 30, 16, 2);
    setFont(ctx, 12.5, 600, 0.6);
    ctx.fillStyle = p.sub;
    ctx.fillText(cell.label, x + 20, yy + 54);
    setFont(ctx, 19, 600, -0.2);
    ctx.fillStyle = p.ink;
    ctx.fillText(ellipsize(ctx, cell.value, cellW - 40), x + 20, yy + 84);
  });

  const rows = contactRows(d);
  const contactSize = 19;
  const rowGap = 12;
  const contactTop = CARD_H - PAD - (rows.length * (contactSize + rowGap) - rowGap);
  drawFoot(ctx, d, {
    contactTop,
    x: left,
    right: right - qrReserve(hasQr, 132),
    rule: true,
    ruleColor: p.line,
    introSize: 21,
    introLines: 2,
    introColor: p.sub,
    contactSize,
    contactGap: rowGap,
    contactColor: p.ink,
    linkColor: p.accent,
  });
}

const LAYOUTS: Record<
  Template["layout"],
  (ctx: Ctx, d: CardData, t: Template, o: DrawOptions) => void
> = {
  classic: layoutClassic,
  editorial: layoutEditorial,
  center: layoutCenter,
  frame: layoutFrame,
  sidebar: layoutSidebar,
  split: layoutSplit,
  tiles: layoutTiles,
  cover: layoutCover,
  monogram: layoutMonogram,
  grid: layoutGrid,
};

/** 명함 한 장을 그린다. canvas의 실제 픽셀 크기는 배율에 맞춰 잡는다. */
export function renderCard(
  canvas: HTMLCanvasElement,
  data: CardData,
  opts: { scale: number; qrText?: string; img?: HTMLImageElement | null }
): void {
  const scale = Math.max(1, opts.scale);
  canvas.width = Math.round(CARD_W * scale);
  canvas.height = Math.round(CARD_H * scale);
  const ctx = canvas.getContext("2d") as Ctx | null;
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, CARD_W, CARD_H);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const template = templateById(data.tpl);
  paintBackground(ctx, template.p);
  LAYOUTS[template.layout](ctx, data, template, opts);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** 명함 PNG — 내려받기용. 화면 배율과 무관하게 2배(1600×2400)로 굽는다. */
export async function cardPngBlob(
  data: CardData,
  opts: { qrText?: string; img?: HTMLImageElement | null; scale?: number }
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  renderCard(canvas, data, { scale: opts.scale ?? 2, qrText: opts.qrText, img: opts.img });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("이미지를 만들지 못했습니다");
  return blob;
}

/** QR만 따로 그린 PNG — 인쇄나 전단에 붙일 때 쓴다. */
export async function qrPngBlob(text: string, caption: string): Promise<Blob> {
  const size = 1000;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size + (caption ? 150 : 0);
  const ctx = canvas.getContext("2d") as Ctx | null;
  if (!ctx) throw new Error("이미지를 만들지 못했습니다");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const code = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = code.modules.size;
  const data = code.modules.data as unknown as Uint8Array;
  const margin = Math.round(size * 0.06);
  const module = Math.floor((size - margin * 2) / n);
  const total = module * n;
  const originX = Math.round((size - total) / 2);
  const originY = Math.round((size - total) / 2);
  ctx.fillStyle = "#0b1b29";
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (!data[row * n + col]) continue;
      ctx.fillRect(originX + col * module, originY + row * module, module, module);
    }
  }
  if (caption) {
    setFont(ctx, 46, 600, 0);
    ctx.fillStyle = "#3a4550";
    ctx.textAlign = "center";
    ctx.fillText(caption.slice(0, 24), canvas.width / 2, size + 92);
    ctx.textAlign = "left";
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("이미지를 만들지 못했습니다");
  return blob;
}

/** 미리보기용 썸네일 — 템플릿 고르기 칸에서만 쓴다(예시 값 고정). */
export function renderThumb(canvas: HTMLCanvasElement, data: CardData): void {
  renderCard(canvas, data, { scale: 0.26 });
}
