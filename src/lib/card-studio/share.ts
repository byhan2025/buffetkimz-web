/**
 * 무료 명함 스튜디오 — 저장 형식.
 *
 * 명함 내용을 URL 해시 한 줄로 접는다. 서버에 아무것도 남기지 않으므로, 링크를 아는 사람만
 * 명함을 볼 수 있고 사이트에는 1건도 쌓이지 않는다. 해시는 서버 요청에도 실리지 않는다.
 *
 * 형식: #card=<판>.<base64url>
 *   1 = deflate-raw 압축, 0 = 압축 없이 그대로(압축을 못 쓰는 브라우저의 대비책)
 */
import { cleanData, formatPhone, type CardData } from "./model";

const KEYS: (keyof CardData)[] = [
  "tpl",
  "name",
  "role",
  "org",
  "intro",
  "tags",
  "phone",
  "email",
  "area",
  "link",
  "linkLabel",
  "photo",
  "qr",
];

const HASH_KEY = "#card=";

/* ------------------------------------------------------------------ 바이트 */

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function canCompress(): boolean {
  return typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* ------------------------------------------------------------------ 명함 ↔ 링크 */

/** 명함을 해시 값으로 접는다(앞의 #card= 는 붙이지 않는다). */
export async function encodeCard(data: CardData): Promise<string> {
  const tuple = KEYS.map((key) => {
    const value = data[key];
    if (key === "qr") return value ? 1 : 0;
    if (key === "tags") return (value as string[]).join("\n");
    return value as string;
  });
  const bytes = new TextEncoder().encode(JSON.stringify(tuple));
  if (!canCompress()) return `0.${toBase64Url(bytes)}`;
  try {
    return `1.${toBase64Url(await deflate(bytes))}`;
  } catch {
    return `0.${toBase64Url(bytes)}`;
  }
}

export async function decodeCard(payload: string): Promise<CardData | null> {
  try {
    const dot = payload.indexOf(".");
    if (dot < 0) return null;
    const mode = payload.slice(0, dot);
    let bytes = fromBase64Url(payload.slice(dot + 1));
    if (mode === "1") {
      if (!canCompress()) return null;
      bytes = await inflate(bytes);
    }
    const tuple = JSON.parse(new TextDecoder().decode(bytes)) as unknown[];
    if (!Array.isArray(tuple)) return null;
    const partial: Partial<CardData> = {};
    KEYS.forEach((key, i) => {
      const raw = tuple[i];
      if (key === "qr") (partial as Record<string, unknown>).qr = raw === 1 || raw === true;
      else if (key === "tags")
        (partial as Record<string, unknown>).tags = typeof raw === "string" ? raw.split("\n").filter(Boolean) : [];
      else if (typeof raw === "string") (partial as Record<string, unknown>)[key] = raw;
    });
    return cleanData(partial);
  } catch {
    return null;
  }
}

/** 지금 주소에서 해시만 뗀 기본 주소 — 공유 링크의 앞부분이 된다. */
export function baseShareUrl(): string {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}${window.location.pathname}${window.location.search}`;
}

export function shareUrlFrom(base: string, payload: string): string {
  return `${base}${HASH_KEY}${payload}`;
}

/** 지금 열린 주소에 명함 해시가 있으면 그 값을 돌려준다. */
export function readHashPayload(): string | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (!hash.startsWith(HASH_KEY)) return null;
  const payload = hash.slice(HASH_KEY.length);
  return payload.length > 0 ? payload : null;
}

/* ------------------------------------------------------------------ 사진 */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("이미지를 읽지 못했습니다"));
    img.src = src;
  });
}

/** 사진 파일을 긴 변 maxSide로 줄여 JPEG data URL로 만든다. */
export async function fileToPhoto(file: File, maxSide = 480, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return drawResized(img, maxSide, quality);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** 이미 있는 사진(data URL)을 더 작게 다시 굽는다 — 공유 링크 길이를 줄일 때 쓴다. */
export async function shrinkPhoto(dataUrl: string, maxSide = 180, quality = 0.7): Promise<string> {
  if (!dataUrl) return "";
  try {
    const img = await loadImage(dataUrl);
    if (Math.max(img.width, img.height) <= maxSide) return dataUrl;
    return drawResized(img, maxSide, quality);
  } catch {
    return dataUrl;
  }
}

function drawResized(img: HTMLImageElement, maxSide: number, quality: number): string {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", quality);
}

/** 외부 주소의 사진을 캔버스에 올릴 수 있는지 확인한다(다른 사이트가 막으면 실패). */
export async function loadExternalPhoto(url: string): Promise<string> {
  const img = await loadImage(url);
  return drawResized(img, 480, 0.82);
}

export async function decodePhoto(dataUrl: string): Promise<HTMLImageElement | null> {
  if (!dataUrl) return null;
  try {
    return await loadImage(dataUrl);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ 연락처 (.vcf) */

function escapeVcard(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
}

/** 75바이트에서 접고 다음 줄은 공백으로 잇는다(vCard 규격). */
function foldLine(line: string): string[] {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 74) {
      out.push(current);
      current = ` ${ch}`;
      bytes = 1 + size;
    } else {
      current += ch;
      bytes += size;
    }
  }
  out.push(current);
  return out;
}

/**
 * 연락처 파일. 아이폰·안드로이드 기본 연락처가 모두 읽는 vCard 3.0(UTF-8)으로 만든다.
 * 사진은 넣고, 명함 링크가 있으면 URL 한 줄을 더한다.
 */
export function buildVcf(data: CardData, cardLink?: string): string {
  const lines: string[] = ["BEGIN:VCARD", "VERSION:3.0", "PRODID:-//buffetkimz//card studio//KO"];
  const name = data.name.trim() || "이름 없음";
  lines.push(`N:;${escapeVcard(name)};;;`);
  lines.push(`FN:${escapeVcard(name)}`);
  if (data.org.trim()) lines.push(`ORG:${escapeVcard(data.org.trim())}`);
  if (data.role.trim()) lines.push(`TITLE:${escapeVcard(data.role.trim())}`);
  const phone = formatPhone(data.phone);
  if (phone) lines.push(`TEL;TYPE=CELL:${escapeVcard(phone)}`);
  if (data.email.trim()) lines.push(`EMAIL;TYPE=INTERNET:${escapeVcard(data.email.trim())}`);
  if (data.link.trim()) lines.push(`URL:${escapeVcard(data.link.trim())}`);
  if (cardLink) lines.push(`URL:${escapeVcard(cardLink)}`);
  if (data.area.trim()) lines.push(`ADR;TYPE=WORK:;;${escapeVcard(data.area.trim())};;;;`);
  const noteParts = [data.intro.trim()];
  if (data.tags.length) noteParts.push(`전문 분야: ${data.tags.join(", ")}`);
  if (noteParts.filter(Boolean).length) lines.push(`NOTE:${escapeVcard(noteParts.filter(Boolean).join("\n"))}`);
  const photo = data.photo.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
  if (photo) {
    const type = photo[1] === "png" ? "PNG" : photo[1] === "webp" ? "WEBP" : "JPEG";
    const base64 = photo[2].replace(/\s+/g, "");
    lines.push(`PHOTO;ENCODING=b;TYPE=${type}:${base64}`);
  }
  lines.push("END:VCARD");
  return lines.flatMap(foldLine).join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------------ 파일·복사 */

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function safeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, "").trim().slice(0, 20);
  return cleaned || "명함";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
