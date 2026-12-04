/**
 * 무료 명함 스튜디오 — 20종 템플릿으로 명함 한 장을 만들고, 서버 없이 링크·연락처·이미지로 내보낸다.
 *
 * 왼쪽(모바일에서는 위)의 미리보기와 내려받는 PNG는 같은 캔버스 함수가 그린다.
 * 입력값은 어디로도 전송하지 않고, 공유 링크는 입력값을 압축해 주소 뒤(#card=…)에만 담는다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { withBase } from "@/config/site";
import { Btn, Dropzone, Label, TextInput } from "./kit";
import {
  LIMITS,
  SAMPLE,
  TEMPLATES,
  formatPhone,
  linkName,
  normalizeUrl,
  parseTags,
  tagsToText,
  templateById,
  type CardData,
} from "@/lib/card-studio/model";
import { cardPngBlob, qrPngBlob, renderCard, renderThumb } from "@/lib/card-studio/render";
import {
  baseShareUrl,
  buildVcf,
  copyText,
  decodePhoto,
  decodeCard,
  encodeCard,
  fileToPhoto,
  loadExternalPhoto,
  readHashPayload,
  safeFileName,
  saveBlob,
  shareUrlFrom,
  shrinkPhoto,
} from "@/lib/card-studio/share";

const cap = (value: string, max: number) => value.slice(0, max);

/** 캔버스 대신 읽어 줄 한 문단 — 화면 낭독기와 검색 미리보기가 카드 내용을 알 수 있게. */
function cardSummary(data: CardData): string {
  const parts: string[] = [];
  const who = [data.name, data.role, data.org].filter(Boolean).join(", ");
  if (who) parts.push(who);
  if (data.intro) parts.push(data.intro);
  if (data.tags.length) parts.push(`전문 분야 ${data.tags.join(", ")}`);
  if (data.phone) parts.push(`전화 ${data.phone}`);
  if (data.email) parts.push(`이메일 ${data.email}`);
  if (data.area) parts.push(`지역 ${data.area}`);
  const link = linkName(data);
  if (link) parts.push(`링크 ${link}`);
  return parts.join(". ");
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4 rounded-2xl border border-line bg-white p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[14px] font-bold tracking-[-0.02em] text-ink">{title}</h3>
        {note && <span className="text-[11.5px] text-ink-faint">{note}</span>}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** 템플릿 한 칸 — 예시 명함을 그려 보여 준다(고를 때만 쓰는 그림이라 입력값과 무관). */
function TemplateTile({
  id,
  name,
  selected,
  onSelect,
}: {
  id: string;
  name: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) renderThumb(ref.current, { ...SAMPLE, tpl: id });
  }, [id]);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={
        "group flex flex-col gap-1 rounded-xl border p-1 transition-colors " +
        (selected
          ? "border-brand bg-brand-soft/50"
          : "border-line bg-white hover:border-brand/40")
      }
    >
      <canvas ref={ref} className="block w-full rounded-lg" aria-hidden="true" />
      <span
        className={
          "px-1 pb-0.5 text-[11px] font-semibold leading-tight " +
          (selected ? "text-brand-deep" : "text-ink-muted")
        }
      >
        {name}
      </span>
    </button>
  );
}

export default function CardStudio({ compact = false }: { compact?: boolean }) {
  const [booted, setBooted] = useState(false);
  const [data, setData] = useState<CardData>(SAMPLE);
  const [viewData, setViewData] = useState<CardData | null>(null);
  const [brokenLink, setBrokenLink] = useState(false);
  const [tagText, setTagText] = useState(tagsToText(SAMPLE.tags));
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [photoForLink, setPhotoForLink] = useState("");
  const [includePhoto, setIncludePhoto] = useState(true);
  const [shareUrl, setShareUrl] = useState("");
  const [msg, setMsg] = useState("");
  const [photoNote, setPhotoNote] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [fontsReady, setFontsReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const viewing = viewData !== null;
  const active = viewData ?? data;

  /* ---------------------------------------------------------- 첫 상태 */

  useEffect(() => {
    const payload = readHashPayload();
    if (!payload) {
      setBooted(true);
    } else {
      decodeCard(payload)
        .then((decoded) => {
          if (decoded) {
            setViewData(decoded);
            setShareUrl(window.location.href);
          } else {
            setBrokenLink(true);
          }
        })
        .catch(() => setBrokenLink(true))
        .finally(() => setBooted(true));
    }
    const load = async () => {
      const anyFonts = (document as Document & { fonts?: FontFaceSet }).fonts;
      try {
        if (anyFonts) {
          await Promise.all([
            anyFonts.load('400 20px "Pretendard Variable"'),
            anyFonts.load('600 20px "Pretendard Variable"'),
            anyFonts.load('700 20px "Pretendard Variable"'),
          ]);
          await anyFonts.ready;
        }
      } catch {
        /* 글꼴을 못 받아도 기본 글꼴로 그린다 */
      }
      setFontsReady(true);
    };
    void load();
  }, []);

  /* ---------------------------------------------------------- 사진 디코딩 */

  useEffect(() => {
    let alive = true;
    if (!active.photo) {
      setImg(null);
      return;
    }
    decodePhoto(active.photo).then((decoded) => {
      if (alive) setImg(decoded);
    });
    return () => {
      alive = false;
    };
  }, [active.photo]);

  /* ---------------------------------------------------------- 공유 링크 */

  useEffect(() => {
    if (!booted || viewing) return;
    if (!data.photo) {
      setPhotoForLink("");
      return;
    }
    const timer = window.setTimeout(() => {
      shrinkPhoto(data.photo, 176, 0.68).then(setPhotoForLink);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [booted, viewing, data.photo]);

  useEffect(() => {
    if (!booted || viewing) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      const payloadData: CardData = includePhoto ? { ...data, photo: photoForLink } : { ...data, photo: "" };
      encodeCard(payloadData)
        .then((payload) => {
          if (alive) setShareUrl(shareUrlFrom(baseShareUrl(), payload));
        })
        .catch(() => {
          if (alive) setShareUrl("");
        });
    }, 320);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [booted, viewing, data, includePhoto, photoForLink]);

  /* ---------------------------------------------------------- 그리기 */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fontsReady) return;
    renderCard(canvas, active, {
      scale: 1.5,
      qrText: shareUrl,
      img,
    });
  }, [active, shareUrl, img, fontsReady, viewing]);

  const update = useCallback((patch: Partial<CardData>) => {
    setData((prev) => ({ ...prev, ...patch }));
  }, []);

  /* ---------------------------------------------------------- 동작 */

  const flash = (text: string) => setMsg(text);

  const onCopyLink = async () => {
    if (!shareUrl) return;
    const ok = await copyText(shareUrl);
    flash(ok ? "공유 링크를 복사했습니다." : "복사하지 못했습니다. 주소 칸을 길게 눌러 복사해 주세요.");
  };

  const onSavePng = async () => {
    if (busy) return;
    setBusy("png");
    try {
      const blob = await cardPngBlob(active, { qrText: shareUrl, img });
      saveBlob(blob, `명함_${safeFileName(active.name)}.png`);
      flash("명함 이미지를 저장했습니다(1600×2000).");
    } catch {
      flash("이미지를 만들지 못했습니다. 사진을 바꾼 뒤 다시 시도해 주세요.");
    } finally {
      setBusy("");
    }
  };

  const onSaveVcf = () => {
    try {
      const vcf = buildVcf(active, shareUrl || undefined);
      saveBlob(new Blob([vcf], { type: "text/vcard;charset=utf-8" }), `연락처_${safeFileName(active.name)}.vcf`);
      flash("연락처 파일을 저장했습니다. 열면 연락처 앱에 추가됩니다.");
    } catch {
      flash("연락처 파일을 만들지 못했습니다.");
    }
  };

  const onSaveQr = async () => {
    if (!shareUrl) {
      flash("공유 링크를 먼저 만들어 주세요.");
      return;
    }
    setBusy("qr");
    try {
      const blob = await qrPngBlob(shareUrl, active.name);
      saveBlob(blob, `명함QR_${safeFileName(active.name)}.png`);
      flash("QR 이미지를 저장했습니다.");
    } catch {
      flash("QR을 만들지 못했습니다. 사진을 빼고 다시 시도해 주세요.");
    } finally {
      setBusy("");
    }
  };

  const onShare = async () => {
    if (!shareUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${active.name} 명함`,
          text: active.intro || `${active.name}의 모바일 명함입니다.`,
          url: shareUrl,
        });
        return;
      } catch {
        /* 공유를 취소했거나 지원하지 않는 환경 — 복사로 넘어간다 */
      }
    }
    await onCopyLink();
  };

  const onPhotoFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoNote("이미지 파일만 넣을 수 있습니다.");
      return;
    }
    try {
      const dataUrl = await fileToPhoto(file, 480, 0.82);
      update({ photo: dataUrl });
      const kb = Math.round((dataUrl.length * 0.75) / 1024);
      setPhotoNote(`사진을 ${kb}KB로 줄여 넣었습니다. 명함 안에서는 원형이나 사각형으로 잘려 들어갑니다.`);
    } catch {
      setPhotoNote("사진을 읽지 못했습니다. JPG나 PNG 파일로 다시 시도해 주세요.");
    }
  };

  const onApplyPhotoUrl = async () => {
    const url = normalizeUrl(photoUrl);
    if (!url) {
      setPhotoNote("http로 시작하는 사진 주소를 넣어 주세요.");
      return;
    }
    try {
      const dataUrl = await loadExternalPhoto(url);
      update({ photo: dataUrl });
      setPhotoNote("사진을 불러왔습니다.");
    } catch {
      setPhotoNote("그 주소의 사진은 다른 사이트가 막고 있어 불러오지 못했습니다. 사진 파일을 골라 주세요.");
    }
  };

  const startFromThis = () => {
    if (!viewData) return;
    setData(viewData);
    setTagText(tagsToText(viewData.tags));
    setViewData(null);
    setBrokenLink(false);
    setPhotoUrl("");
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", baseShareUrl());
    }
  };

  const linkLength = shareUrl.length;
  const longLink = linkLength > 1200;

  const contactActions = (() => {
    const rows: { label: string; href: string }[] = [];
    const phone = active.phone.replace(/[^\d+]/g, "");
    if (phone) rows.push({ label: "전화", href: `tel:${phone}` });
    if (phone) rows.push({ label: "문자", href: `sms:${phone}` });
    if (active.email.trim()) rows.push({ label: "이메일", href: `mailto:${active.email.trim()}` });
    const link = normalizeUrl(active.link);
    if (link) rows.push({ label: "링크", href: link });
    return rows;
  })();

  /* ---------------------------------------------------------- 화면 */

  if (!booted) {
    /* 서버가 먼저 그리는 자리 — 캔버스가 서기 전까지 카드 모양만 잡아 둔다 */
    return (
      <div data-runner className={compact ? "" : "rounded-2xl border border-line bg-[#fbfbf8] p-4 md:p-6"}>
        <div
          className={`mx-auto animate-pulse rounded-xl border border-line bg-[#f1f2ee] ${compact ? "aspect-[4/5] w-full max-w-[260px]" : "aspect-[4/5] w-full max-w-[300px]"}`}
          aria-hidden="true"
        />
        <p role="status" className="sr-only">
          명함을 준비하고 있습니다
        </p>
      </div>
    );
  }

  if (brokenLink) {
    return (
      <div className="rounded-2xl border border-line bg-[#fbfbf8] p-6 md:p-8" data-runner>
        <h3 className="text-[15px] font-bold text-ink">이 링크로는 명함을 열지 못했습니다</h3>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
          주소가 중간에 잘렸거나, 만든 브라우저가 압축 링크를 지원하지 않는 경우입니다. 문자나 카톡으로
          받았다면 링크가 끊겼는지 먼저 확인해 주세요.
        </p>
        <div className="mt-4">
          <a href={withBase("/apps/card-studio/run")} className="btn btn-primary">
            새 명함 만들기
          </a>
        </div>
      </div>
    );
  }

  /* 공유 링크를 연 사람이 보는 화면 — 편집기 없이 완성된 명함만 */
  if (viewing) {
    return (
      <div data-runner>
        <div className="mx-auto max-w-[440px]">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${active.name}의 모바일 명함`}
            className="block w-full rounded-xl border border-line bg-white shadow-[0_18px_40px_-30px_rgba(11,27,41,0.6)]"
          />
          <p className="sr-only">{cardSummary(active)}</p>
        </div>

        <div className="mx-auto mt-4 grid max-w-[440px] grid-cols-2 gap-2 sm:grid-cols-4">
          <button type="button" onClick={onSaveVcf} className="btn btn-primary !min-h-[46px] !px-3 !text-[13px]">
            연락처 저장
          </button>
          <button type="button" onClick={onSavePng} className="btn btn-line !min-h-[46px] !px-3 !text-[13px]">
            {busy === "png" ? "저장 중" : "명함 이미지"}
          </button>
          <button type="button" onClick={onSaveQr} className="btn btn-line !min-h-[46px] !px-3 !text-[13px]">
            QR 저장
          </button>
          <button type="button" onClick={onShare} className="btn btn-line !min-h-[46px] !px-3 !text-[13px]">
            공유
          </button>
        </div>

        {contactActions.length > 0 && (
          <div className="mx-auto mt-2 grid max-w-[440px] grid-cols-2 gap-2 sm:grid-cols-4">
            {contactActions.map((action) =>
              action.href ? (
                <a
                  key={action.label}
                  href={action.href}
                  target={action.href.startsWith("http") ? "_blank" : undefined}
                  rel={action.href.startsWith("http") ? "noopener noreferrer" : undefined}
                  className="flex min-h-[46px] items-center justify-center rounded-xl border border-line bg-white text-[13px] font-semibold text-ink-soft hover:border-brand/45 hover:text-brand"
                >
                  {action.label}
                </a>
              ) : null
            )}
          </div>
        )}

        <div aria-live="polite" className="mx-auto mt-3 max-w-[440px] text-[12.5px] text-ink-muted">
          {msg}
        </div>

        <div className="mx-auto mt-5 max-w-[440px] rounded-2xl border border-line bg-[#fbfbf8] px-4 py-4 text-center">
          <p className="text-[13px] leading-relaxed text-ink-soft">
            이 명함은 buffetkimz.com 무료 명함 스튜디오로 만들었습니다. 이름과 연락처는 사이트 서버에
            저장되지 않고, 지금 주소 안에만 담겨 있습니다.
          </p>
          <a
            href={withBase("/apps/card-studio/run")}
            className="btn btn-primary mt-3 !min-h-[46px] w-full"
          >
            나도 무료 명함 만들기
          </a>
          <button
            type="button"
            onClick={startFromThis}
            className="mt-2 inline-flex min-h-[44px] items-center text-[12.5px] font-semibold text-ink-muted hover:text-brand"
          >
            이 내용으로 고치기
          </button>
        </div>
      </div>
    );
  }

  if (compact) {
    return (
      <div data-runner>
        <div className="mx-auto max-w-[260px]">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${active.name}의 모바일 명함 예시`}
            className="block w-full rounded-lg border border-line bg-white"
          />
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-ink-muted">
          스무 가지 배치 가운데 하나를 골라 이름·연락처를 넣으면, 링크·연락처 파일·이미지로 바로 내보냅니다.
          입력값은 서버로 전송되지 않습니다.
        </p>
        <a
          href={withBase("/apps/card-studio/run")}
          className="btn btn-primary mt-3 !min-h-[44px] w-full !text-[13px]"
        >
          명함 만들기
        </a>
      </div>
    );
  }

  const previewCanvas = (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`${active.name}의 모바일 명함 미리보기`}
      className="mx-auto block h-auto max-h-[36vh] w-auto max-w-full rounded-xl border border-line bg-white shadow-[0_18px_40px_-30px_rgba(11,27,41,0.6)] sm:max-h-[40vh] lg:max-h-none lg:w-full"
    />
  );

  return (
    <div data-runner className="block lg:grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-8">
      {/* 미리보기 — 좁은 화면에서도 편집하는 동안 위에 머문다 */}
      <div className="sticky top-[var(--header-h)] z-20 -mx-1 border-b border-line-soft bg-white px-1 pb-2 pt-2 lg:sticky lg:top-[84px] lg:z-auto lg:mx-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0">
        {previewCanvas}
        <p className="mt-2 text-center text-[11.5px] leading-relaxed text-ink-faint">
          명함 비율 4:5, 저장 이미지 1600×2000
        </p>
        <div className="mt-2 hidden items-center gap-2 lg:flex">
          <Btn onClick={onCopyLink} full>
            링크 복사
          </Btn>
          <Btn tone="secondary" onClick={onSavePng} full>
            {busy === "png" ? "저장 중" : "이미지 저장"}
          </Btn>
        </div>
        <div className="mt-2 hidden items-center gap-2 lg:flex">
          <Btn tone="secondary" onClick={onSaveVcf} full>
            연락처 저장
          </Btn>
          <Btn tone="secondary" onClick={onSaveQr} full>
            QR 저장
          </Btn>
        </div>
        <p aria-live="polite" className="mt-2 hidden min-h-[18px] text-center text-[12px] text-ink-muted lg:block">
          {msg}
        </p>
      </div>

      {/* 편집 */}
      <div className="min-w-0">
        <section className="rounded-2xl border border-line bg-white p-4 md:p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[14px] font-bold tracking-[-0.02em] text-ink">템플릿 20종</h3>
            <span className="text-[11.5px] text-ink-faint">지금 고른 것 · {templateById(data.tpl).name}</span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
            {TEMPLATES.map((template) => (
              <TemplateTile
                key={template.id}
                id={template.id}
                name={template.name}
                selected={data.tpl === template.id}
                onSelect={() => update({ tpl: template.id })}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[13px] text-ink-soft">
              <input
                type="checkbox"
                checked={data.qr}
                onChange={(e) => update({ qr: e.target.checked })}
                className="h-4 w-4 accent-brand"
              />
              명함 안에 QR 넣기
            </label>
            <span className="text-[11.5px] text-ink-faint">열면 공유 링크로 연결됩니다</span>
          </div>
        </section>

        <Section title="명함 내용" note="비운 칸은 명함에서 빠집니다">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="cs-name" hint={`${data.name.length}/${LIMITS.name}`}>
                이름
              </Label>
              <TextInput
                id="cs-name"
                value={data.name}
                onChange={(v) => update({ name: cap(v, LIMITS.name) })}
                placeholder="김서연"
              />
            </div>
            <div>
              <Label htmlFor="cs-role" hint={`${data.role.length}/${LIMITS.role}`}>
                직함
              </Label>
              <TextInput
                id="cs-role"
                value={data.role}
                onChange={(v) => update({ role: cap(v, LIMITS.role) })}
                placeholder="재무설계사"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cs-org" hint={`${data.org.length}/${LIMITS.org}`}>
                소속
              </Label>
              <TextInput
                id="cs-org"
                value={data.org}
                onChange={(v) => update({ org: cap(v, LIMITS.org) })}
                placeholder="한빛금융파트너스"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cs-intro" hint={`${data.intro.length}/${LIMITS.intro}`}>
                한 줄 소개
              </Label>
              <textarea
                id="cs-intro"
                value={data.intro}
                onChange={(e) => update({ intro: cap(e.target.value, LIMITS.intro) })}
                rows={2}
                placeholder="고객의 돈이 어디로 흐르는지 함께 확인합니다."
                className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-brand/60 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cs-tags" hint="쉼표로 구분 · 4개까지">
                전문 분야
              </Label>
              <TextInput
                id="cs-tags"
                value={tagText}
                onChange={(v) => {
                  setTagText(v);
                  update({ tags: parseTags(v) });
                }}
                placeholder="은퇴설계, 절세, 보장분석"
              />
            </div>
            <div>
              <Label htmlFor="cs-phone">전화</Label>
              <TextInput
                id="cs-phone"
                value={data.phone}
                onChange={(v) => update({ phone: cap(v, LIMITS.phone) })}
                placeholder="010-1234-5678"
                inputMode="tel"
              />
            </div>
            <div>
              <Label htmlFor="cs-email">이메일</Label>
              <TextInput
                id="cs-email"
                value={data.email}
                onChange={(v) => update({ email: cap(v, LIMITS.email) })}
                placeholder="name@example.com"
                type="email"
              />
            </div>
            <div>
              <Label htmlFor="cs-area">주소 또는 활동 지역</Label>
              <TextInput
                id="cs-area"
                value={data.area}
                onChange={(v) => update({ area: cap(v, LIMITS.area) })}
                placeholder="서울 마포구"
              />
            </div>
            <div>
              <Label htmlFor="cs-link-label">링크 이름</Label>
              <TextInput
                id="cs-link-label"
                value={data.linkLabel}
                onChange={(v) => update({ linkLabel: cap(v, LIMITS.linkLabel) })}
                placeholder="상담 예약"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cs-link" hint="웹·카카오 채널·SNS 주소">
                링크
              </Label>
              <TextInput
                id="cs-link"
                value={data.link}
                onChange={(v) => update({ link: cap(v, LIMITS.link) })}
                placeholder="https://open.kakao.com/o/..."
                inputMode="url"
              />
            </div>
          </div>
        </Section>

        <Section title="프로필 사진" note={data.photo ? "넣었습니다" : "없으면 이름 머리글자로 그립니다"}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Dropzone
              accept="image/*"
              onFiles={onPhotoFile}
              title="사진 파일 고르기"
              hint="휴대폰 사진도 됩니다. 긴 변 480px로 줄여 넣습니다."
              compact
            />
            <div>
              <Label htmlFor="cs-photo-url">사진 주소로 넣기</Label>
              <div className="flex gap-2">
                <TextInput
                  id="cs-photo-url"
                  value={photoUrl}
                  onChange={setPhotoUrl}
                  placeholder="https://..."
                  inputMode="url"
                />
                <Btn tone="secondary" onClick={onApplyPhotoUrl}>
                  넣기
                </Btn>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-faint">
                다른 사이트가 사진 공유를 막아 둔 경우에는 주소로 넣을 수 없습니다. 그때는 파일로 골라 주세요.
              </p>
            </div>
          </div>
          {data.photo && (
            <button
              type="button"
              onClick={() => {
                update({ photo: "" });
                setPhotoNote("사진을 뺐습니다.");
              }}
              className="mt-2 inline-flex min-h-[44px] items-center text-[12.5px] font-semibold text-ink-muted hover:text-brand"
            >
              사진 빼기
            </button>
          )}
          <p className="mt-1 text-[12px] leading-relaxed text-ink-muted" aria-live="polite">
            {photoNote}
          </p>
        </Section>

        <Section title="공유 링크" note="서버 저장 0건">
          <div className="flex gap-2">
            <input
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="공유 링크"
              className="mono min-h-[44px] w-full min-w-0 rounded-xl border border-line bg-[#fbfbf8] px-3 py-2.5 text-[12px] text-ink-muted focus:border-brand/60 focus:outline-none"
            />
            <Btn onClick={onCopyLink}>복사</Btn>
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-ink-faint">
            주소 {linkLength.toLocaleString("ko-KR")}자 · 이 링크를 연 사람에게는 편집기 없이 완성된 명함이
            열리고, 아래에 무료로 만드는 길이 함께 보입니다.
          </p>
          {longLink && (
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-clay">
              링크가 깁니다({linkLength.toLocaleString("ko-KR")}자). 문자나 카카오톡에서는 잘릴 수 있으니, 링크에
              사진 넣기를 끄거나 명함 이미지를 함께 보내 주세요.
            </p>
          )}
          <label className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-2 text-[13px] text-ink-soft">
            <input
              type="checkbox"
              checked={includePhoto}
              onChange={(e) => setIncludePhoto(e.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            링크에 사진 넣기
          </label>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <Btn tone="secondary" onClick={onSaveQr}>
              QR 저장
            </Btn>
            <Btn
              tone="secondary"
              onClick={() => {
                if (shareUrl) window.open(shareUrl, "_blank", "noopener");
              }}
            >
              명함 열어 보기
            </Btn>
          </div>
        </Section>

        <Section title="명함 살펴보기" note={formatPhone(data.phone) || "연락처 없음"}>
          <div className="flex flex-wrap gap-2">
            <Btn tone="secondary" onClick={onSavePng}>
              {busy === "png" ? "저장 중" : "이미지 저장"}
            </Btn>
            <Btn tone="secondary" onClick={onSaveVcf}>
              연락처 저장
            </Btn>
            <Btn tone="secondary" onClick={onShare}>
              공유
            </Btn>
            <Btn
              tone="ghost"
              onClick={() => {
                setData(SAMPLE);
                setTagText(tagsToText(SAMPLE.tags));
                setPhotoNote("");
                flash("예시 내용으로 되돌렸습니다.");
              }}
            >
              예시로 되돌리기
            </Btn>
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-ink-faint">
            입력한 내용은 이 화면을 닫으면 사라집니다. 저장하고 싶으면 명함 이미지나 연락처 파일로
            내려받아 두세요.
          </p>
        </Section>

        <div aria-live="polite" className="mt-3 text-[12.5px] text-ink-muted lg:hidden">
          {msg}
        </div>
      </div>

      {/* 좁은 화면 하단 고정 줄 — 스크롤해도 저장 두 개는 손 닿는 곳에 */}
      <div className="sticky-summary" data-sticky-summary>
        <div className="wrap !px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCopyLink}
              className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-brand text-[13px] font-semibold text-white"
            >
              링크 복사
            </button>
            <button
              type="button"
              onClick={onSavePng}
              className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-line bg-white text-[13px] font-semibold text-ink-soft"
            >
              {busy === "png" ? "저장 중" : "이미지 저장"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
