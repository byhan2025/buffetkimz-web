/**
 * 무료 명함 스튜디오 — 명함 데이터와 20종 템플릿 정의.
 *
 * 이 파일은 브라우저와 빌드 양쪽에서 읽히므로 window·document를 만지지 않는다.
 * 좌표·색은 캔버스 그리기(`render.ts`)가 이 정의만 보고 그린다.
 */

export type CardData = {
  /** 이름 */
  name: string;
  /** 직함 */
  role: string;
  /** 소속 */
  org: string;
  /** 한 줄 소개 */
  intro: string;
  /** 전문 분야 (최대 4개) */
  tags: string[];
  phone: string;
  email: string;
  /** 주소 또는 활동 지역 */
  area: string;
  /** 대표 링크 (웹·카카오 채널·SNS) */
  link: string;
  /** 링크 이름 — 비우면 주소에서 읽어 쓴다 */
  linkLabel: string;
  /** 프로필 사진 (data URL). 비어 있으면 이름 머리글자로 그린다 */
  photo: string;
  /** 템플릿 id */
  tpl: string;
  /** 명함 안에 QR 넣기 */
  qr: boolean;
};

export type Palette = {
  /** 바탕 (둘을 주면 위에서 아래로 그라디언트) */
  bg: string;
  bg2?: string;
  /** 본문 글자 */
  ink: string;
  /** 보조 글자 */
  sub: string;
  /** 포인트 색 */
  accent: string;
  /** 괘선 */
  line: string;
  /** 태그·패널 바탕 */
  soft: string;
  /** 패널 위 글자 (없으면 ink) */
  onSoft?: string;
};

export type LayoutId =
  | "classic"
  | "editorial"
  | "center"
  | "frame"
  | "sidebar"
  | "split"
  | "tiles"
  | "cover"
  | "monogram"
  | "grid";

export type Template = {
  id: string;
  /** 템플릿 이름 (8자 이내) */
  name: string;
  layout: LayoutId;
  p: Palette;
  /** 바탕 위에 한 겹 더 얹는 판(카드 위 카드) — 슬레이트·글래스만 쓴다 */
  panel?: boolean;
};

/**
 * 20종. 같은 틀을 색만 바꿔 스무 번 세지 않고, 열 가지 배치를 두 가지 색으로 나눴다.
 * 이름은 고르는 사람이 결을 떠올릴 수 있는 말로 짧게 붙였다.
 */
export const TEMPLATES: Template[] = [
  {
    id: "midnight",
    name: "미드나잇",
    layout: "classic",
    p: {
      bg: "#0c1622",
      bg2: "#16293c",
      ink: "#f3f0e9",
      sub: "#a9b6c3",
      accent: "#c9a227",
      line: "rgba(243,240,233,0.16)",
      soft: "rgba(201,162,39,0.14)",
    },
  },
  {
    id: "ivory",
    name: "아이보리",
    layout: "editorial",
    p: {
      bg: "#faf6ee",
      ink: "#1a1a17",
      sub: "#6b6257",
      accent: "#a4562f",
      line: "rgba(26,26,23,0.16)",
      soft: "rgba(164,86,47,0.10)",
    },
  },
  {
    id: "blueprint",
    name: "블루프린트",
    layout: "tiles",
    p: {
      bg: "#0d2440",
      bg2: "#113052",
      ink: "#e8f1ff",
      sub: "#9db6d6",
      accent: "#5aa9ff",
      line: "rgba(232,241,255,0.18)",
      soft: "rgba(90,169,255,0.12)",
    },
  },
  {
    id: "cream",
    name: "크림 센터",
    layout: "center",
    p: {
      bg: "#f4ecdc",
      ink: "#2a2118",
      sub: "#77674f",
      accent: "#8a6320",
      line: "rgba(42,33,24,0.18)",
      soft: "rgba(138,99,32,0.10)",
    },
  },
  {
    id: "charcoal",
    name: "차콜",
    layout: "editorial",
    p: {
      bg: "#16181b",
      bg2: "#1d2024",
      ink: "#f0efec",
      sub: "#a8aaad",
      accent: "#dedcd5",
      line: "rgba(240,239,236,0.16)",
      soft: "rgba(240,239,236,0.07)",
    },
  },
  {
    id: "whiteframe",
    name: "화이트 프레임",
    layout: "frame",
    p: {
      bg: "#ffffff",
      ink: "#14181d",
      sub: "#68707a",
      accent: "#1a4ffd",
      line: "rgba(20,24,29,0.12)",
      soft: "#eef1ff",
    },
  },
  {
    id: "forest",
    name: "포레스트",
    layout: "sidebar",
    p: {
      bg: "#12261f",
      bg2: "#163026",
      ink: "#eef3ea",
      sub: "#a8bfae",
      accent: "#cfe6c2",
      line: "rgba(238,243,234,0.16)",
      soft: "rgba(207,230,194,0.12)",
    },
  },
  {
    id: "burgundy",
    name: "버건디",
    layout: "center",
    p: {
      bg: "#361423",
      bg2: "#431a2c",
      ink: "#f6ece8",
      sub: "#c8a9ac",
      accent: "#d9b382",
      line: "rgba(246,236,232,0.18)",
      soft: "rgba(217,179,130,0.14)",
    },
  },
  {
    id: "slate",
    name: "슬레이트",
    layout: "classic",
    p: {
      bg: "#e9edf1",
      ink: "#1b2530",
      sub: "#5f6d7a",
      accent: "#33507a",
      line: "rgba(27,37,48,0.14)",
      soft: "#ffffff",
      onSoft: "#1b2530",
    },
    panel: true,
  },
  {
    id: "glass",
    name: "글래스",
    layout: "frame",
    p: {
      bg: "#eef2f6",
      bg2: "#dbe5ee",
      ink: "#17232e",
      sub: "#54646f",
      accent: "#3f607d",
      line: "rgba(23,35,46,0.14)",
      soft: "rgba(255,255,255,0.62)",
      onSoft: "#17232e",
    },
    panel: true,
  },
  {
    id: "lime",
    name: "라임 다크",
    layout: "editorial",
    p: {
      bg: "#14170f",
      bg2: "#1b2016",
      ink: "#f2f5e8",
      sub: "#a9b39a",
      accent: "#c9f26d",
      line: "rgba(242,245,232,0.16)",
      soft: "rgba(201,242,109,0.12)",
    },
  },
  {
    id: "sand",
    name: "샌드",
    layout: "monogram",
    p: {
      bg: "#efe3d2",
      bg2: "#e7d7c2",
      ink: "#2c2018",
      sub: "#7d6a56",
      accent: "#b4552f",
      line: "rgba(44,32,24,0.16)",
      soft: "rgba(180,85,47,0.10)",
    },
  },
  {
    id: "sky",
    name: "스카이",
    layout: "editorial",
    p: {
      bg: "#eaf3fb",
      bg2: "#d5e7f8",
      ink: "#102c47",
      sub: "#55708a",
      accent: "#1f6fd0",
      line: "rgba(16,44,71,0.16)",
      soft: "rgba(31,111,208,0.09)",
    },
  },
  {
    id: "inkgold",
    name: "잉크 골드",
    layout: "frame",
    p: {
      bg: "#08090b",
      bg2: "#101216",
      ink: "#f4efe3",
      sub: "#b3a68e",
      accent: "#c9a24d",
      line: "rgba(244,239,227,0.16)",
      soft: "rgba(201,162,77,0.12)",
    },
  },
  {
    id: "coral",
    name: "코랄",
    layout: "split",
    p: {
      bg: "#ffffff",
      ink: "#1a1412",
      sub: "#6f5d58",
      accent: "#f2634f",
      line: "rgba(26,20,18,0.12)",
      soft: "rgba(242,99,79,0.10)",
    },
  },
  {
    id: "mono",
    name: "모노",
    layout: "center",
    p: {
      bg: "#f5f4f1",
      ink: "#16171a",
      sub: "#63666b",
      accent: "#16171a",
      line: "rgba(22,23,26,0.18)",
      soft: "rgba(22,23,26,0.06)",
    },
  },
  {
    id: "teal",
    name: "오션 틸",
    layout: "cover",
    p: {
      bg: "#0a4a46",
      bg2: "#0e6a60",
      ink: "#f0f7f5",
      sub: "#a9cfc9",
      accent: "#8fe0cf",
      line: "rgba(240,247,245,0.20)",
      soft: "rgba(143,224,207,0.16)",
    },
  },
  {
    id: "rose",
    name: "로즈",
    layout: "grid",
    p: {
      bg: "#fbf0ef",
      ink: "#3a2230",
      sub: "#82657a",
      accent: "#b1637a",
      line: "rgba(58,34,48,0.16)",
      soft: "rgba(177,99,122,0.08)",
    },
  },
  {
    id: "blacktile",
    name: "블랙 타일",
    layout: "tiles",
    p: {
      bg: "#0b0b0c",
      bg2: "#131315",
      ink: "#f2f2f2",
      sub: "#9d9d9f",
      accent: "#f2f2f2",
      line: "rgba(242,242,242,0.16)",
      soft: "rgba(242,242,242,0.05)",
    },
  },
  {
    id: "beige",
    name: "베이지",
    layout: "grid",
    p: {
      bg: "#f2ece0",
      bg2: "#eae1d1",
      ink: "#2b2620",
      sub: "#71675a",
      accent: "#7a6a4f",
      line: "rgba(43,38,32,0.16)",
      soft: "rgba(122,106,79,0.07)",
    },
  },
];

export const templateById = (id: string): Template =>
  TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

/** 첫 화면 예시 — 실제 인물이 아니라 빈칸을 보여 주지 않기 위한 가상 입력값이다. */
export const SAMPLE: CardData = {
  name: "김서연",
  role: "재무설계사",
  org: "한빛금융파트너스",
  intro: "고객의 돈이 어디로 흐르는지 함께 확인합니다.",
  tags: ["은퇴설계", "절세", "보장분석"],
  phone: "010-1234-5678",
  email: "seoyeon@example.com",
  area: "서울 마포구",
  link: "https://example.com",
  linkLabel: "상담 예약",
  photo: "",
  tpl: "midnight",
  qr: false,
};

/** 입력 길이 상한 — 넘으면 잘라서 명함 배치가 깨지지 않게 한다. */
export const LIMITS = {
  name: 20,
  role: 24,
  org: 30,
  intro: 60,
  tag: 12,
  tags: 4,
  phone: 20,
  email: 60,
  area: 40,
  link: 200,
  linkLabel: 16,
};

export function clampText(value: string, max: number): string {
  return value.replace(/\s+/g, " ").slice(0, max).trim();
}

/** 쉼표·가운뎃점·줄바꿈으로 나눠 태그 배열로 만든다. */
export function parseTags(value: string): string[] {
  return value
    .split(/[,\n/·]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, LIMITS.tags)
    .map((t) => t.slice(0, LIMITS.tag));
}

export function tagsToText(tags: string[]): string {
  return tags.join(", ");
}

/** 이름에서 머리글자 두 글자 — 사진이 없을 때 원 안에 넣는다. */
export function initialsOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "명";
  const latin = trimmed.match(/[A-Za-z]+/g);
  if (latin && latin.length >= 2 && !/[\uac00-\ud7a3]/.test(trimmed)) {
    return latin
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("");
  }
  if (/^[\uac00-\ud7a3]+$/.test(trimmed)) {
    return trimmed.length >= 3 ? trimmed.slice(-2) : trimmed;
  }
  return trimmed.slice(0, 2);
}

/** 010-1234-5678 형태로 다듬는다. 이미 하이픈이 있으면 그대로 둔다. */
export function formatPhone(phone: string): string {
  const raw = phone.trim();
  if (!raw) return "";
  if (/[^\d\-+() ]/.test(raw)) return raw;
  const digits = raw.replace(/[^\d]/g, "");
  if (raw.startsWith("+")) return raw;
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10)
    return digits.startsWith("02")
      ? `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`
      : `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw;
}

export function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}

export function isHttpUrl(value: string): boolean {
  if (!value.trim()) return false;
  try {
    const url = new URL(value.trim().startsWith("http") ? value.trim() : `https://${value.trim()}`);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** 링크 입력을 실제 주소로. 스킴이 없으면 https를 붙인다. */
export function normalizeUrl(value: string): string {
  const v = value.trim();
  if (!v) return "";
  return isHttpUrl(v) ? (v.startsWith("http") ? v : `https://${v}`) : "";
}

/** 링크 이름이 비어 있을 때 보여 줄 짧은 이름 (도메인). */
export function linkName(data: CardData): string {
  if (data.linkLabel.trim()) return data.linkLabel.trim();
  const url = normalizeUrl(data.link);
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** 연락처 줄 — 값이 있는 것만 순서대로. */
export type ContactRow = { icon: "phone" | "mail" | "pin" | "link"; text: string; href?: string };

export function contactRows(data: CardData): ContactRow[] {
  const rows: ContactRow[] = [];
  const phone = formatPhone(data.phone);
  if (phone) rows.push({ icon: "phone", text: phone, href: telHref(data.phone) });
  if (data.email.trim()) rows.push({ icon: "mail", text: data.email.trim() });
  if (data.area.trim()) rows.push({ icon: "pin", text: data.area.trim() });
  const link = linkName(data);
  if (link) rows.push({ icon: "link", text: link, href: normalizeUrl(data.link) });
  return rows;
}

/** 저장·공유 전에 한 번 다듬는다(길이 제한·태그 정리). */
export function cleanData(input: Partial<CardData>): CardData {
  return {
    name: clampText(input.name ?? "", LIMITS.name),
    role: clampText(input.role ?? "", LIMITS.role),
    org: clampText(input.org ?? "", LIMITS.org),
    intro: clampText(input.intro ?? "", LIMITS.intro),
    tags: (input.tags ?? []).map((t) => clampText(t, LIMITS.tag)).filter(Boolean).slice(0, LIMITS.tags),
    phone: clampText(input.phone ?? "", LIMITS.phone),
    email: clampText(input.email ?? "", LIMITS.email),
    area: clampText(input.area ?? "", LIMITS.area),
    link: (input.link ?? "").trim().slice(0, LIMITS.link),
    linkLabel: clampText(input.linkLabel ?? "", LIMITS.linkLabel),
    photo: typeof input.photo === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(input.photo) ? input.photo : "",
    tpl: templateById(input.tpl ?? "").id,
    qr: Boolean(input.qr),
  };
}
