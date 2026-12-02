# StyleGallery 가벼운 터치 — 2026-12-02

사용자 지시(“`StyleGallery`를 가볍게 세팅하고, 지금 적용할 수 있는 부분은 가볍게 터치”)에 대한 기록.
로컬 `main`에만 커밋했고 **푸시·배포는 하지 않았다**(2026-12-03 06:20 통합 웹 업데이트에 포함된다).

## 1. 세팅 상태

| 항목 | 결과 |
|---|---|
| 저장소 | `https://github.com/changeroa/StyleGallery` (v0.1.19, MIT 코드 / CC BY 4.0 문서) |
| Node | 이 작업공간 기본 PATH에는 node가 없다. `/workspace/.tools/node-v22.23.4-linux-x64`(v22.23.4, npm 10.9.9)를 썼다. 요구 사양 Node ≥ 22 충족 |
| CLI | `npx -y stylegallery@latest discover --format json` → `ok: true`. `search`·`read`도 같은 방식으로 동작(검색 `mode: hybrid`) |
| 설치 방식 | 프로젝트 `package.json`은 건드리지 않았다. `/workspace/tmp/sg/run`에서 `npx`로만 실행. 전역 설치·`stylegallery setup`(에이전트 MCP/skill 자동 등록)은 하지 않았다 — 이번 작업은 저장소 문서를 직접 읽는 쪽이 더 정확하고, 작업공간 설정을 바꿀 이유가 없었다 |
| 문서 읽기 | 저장소를 `/workspace/tmp/sg/StyleGallery`에 얕은 클론해 두고, CLI `search`→`read`와 Markdown 직접 열람을 함께 썼다 |

실제로 근거로 삼은 문서(모두 저장소 원문 확인):

- `layout` — `patterns/viewport-shell/sticky-header.md` (헤더를 계속 위에 두는 패턴. “장식은 패턴 CSS에 넣지 말고 사이트 레이어에서 조합한다”는 구성 규칙)
- `layout` — `patterns/stacking/stack.md` (직접 자식 사이의 일정한 세로 리듬)
- `design-engineering` — `evidence-patterns/data-tables.md` (표의 의미 보존, 비교·탐색을 돕는 밀도, 헤더가 포커스를 가리지 않을 것)
- `design-engineering` — `loading-and-feedback.md` (상태마다 ‘사실’이 있어야 한다 — 호버·포커스 피드백을 상태로 다루는 기준)
- `design-engineering` — `evidence-patterns/dark-mode-contrast.md` (SC 1.4.11 — 컨트롤·상태를 식별하는 시각 정보는 3:1, 실제 합성·상태별로 잰다)
- `design-engineering` — `interface-craft.md` (검토 질문·관찰 가능한 실패 확인)
- `quality` — `audit/ideal-state.md` (`audit.focus`, `audit.reduced-motion`, `audit.no-script`)
- `quality` — `evidence/before-after-pr-evidence.md` (390×844·1440×900, 기본/포커스/호버 상태를 같은 조건으로 캡처하는 규격 — 이번 캡처의 틀)

## 2. 세 가지 터치

적용 파일은 두 곳과 새 파일 하나다: `src/styles/parts/07-stylegallery-touch.css`(신규), `src/components/Header.astro`, `src/styles/parts/01-theme-tokens.css`.
새 색·새 서체·새 모양은 만들지 않았고, `DESIGN.md`의 토큰·규격 밖으로 나가지 않았다.

### ① 스크롤 중 상단 고정 헤더 — 아래에 얇은 그림자 (근거: `sg:layout/sticky-header`)

- 헤더는 지금처럼 `sticky`로 계속 위에 있다(패턴의 몫). 맨 위에서는 괘선 하나뿐이고, 스크롤이 8px를 넘으면 `data-scrolled="true"`가 붙어 CSS가 얇은 그림자를 한 겹 더한다.
  `box-shadow: 0 1px 0 line/70%, 0 14px 26px -24px rgb(11 27 41 / .5)`, 전환 180ms.
- 스크롤 이벤트는 `passive` + `requestAnimationFrame`으로 한 프레임에 한 번만 상태를 맞춘다. 값이 같으면 DOM을 건드리지 않는다.
- **JS가 없거나 스크립트가 실패하면 상태가 붙지 않아 화면은 지금과 똑같다**(점진적 향상). `prefers-reduced-motion`에서는 전환을 끈다.
- 확인: 9개 화면(`/`, `/posts/`, 글 상세, `/apps/`, `/gallery/`, `/about/`, `/board/`, `/calendar/`, `/topics/finance/`)에서 스크롤 시 `data-scrolled="true"`, 콘솔 오류 0건. JS 끈 상태에서 속성 없음.

### ② 본문 링크 밑줄과 표 행 피드백 (근거: `sg:design-engineering/loading-and-feedback`, `sg:design-engineering/data-tables`)

- `.prose-article a` 밑줄 색을 `#b3bacf`(회색)에서 `color-mix(brand 38% + paper)`로 옮겼다. 글자색이 이미 행동 파랑이므로 밑줄이 같은 계열로 붙어, 본문 속 링크가 회색 밑줄로 묻히지 않는다.
- 호버·키보드 포커스에서 밑줄 두께 1px → 2px, 색은 현재 글자색(`brand-deep`)으로. 링크가 ‘누를 수 있다’는 사실이 즉시 보인다.
- 표는 마우스가 있는 기기(≥641px, `hover: hover`)에서만 행 하나를 옅게 짚는다(`color-mix(paper-deep 55% + surface)`). 같은 폭의 값들을 눈으로 따라갈 때 기준선이 생긴다. 터치 화면·모바일 카드형 표에는 켜지지 않는다.

### ③ 밤 면 위 포커스 링 (근거: `sg:design-engineering/dark-mode-contrast`)

- 포커스 색을 토큰 하나로 모으고(`--focus-ring`, 기본 `--color-brand`), 밤(어두운) 면에서는 밝은 파랑으로 갈아 끼운다. 대상은 실제로 어두운 바탕을 까는 컨테이너만 골랐다: `.cq`(홈 첫 화면), `.film`, `.scene-night`, `.card-night`, `.brand-sign`, `.ab-film`, `.dw-studio`(앱스토어).
- 밤 면 안에 놓인 흰 패널(홈 첫 화면의 ‘지금 확인할 것’ 카드, `.cq-card`)은 링을 기본 행동 파랑으로 되돌린다 — 링은 요소 바깥에 그려지므로 그 패널 위에서는 어두운 파랑이 맞다.
- 왜: 행동 파랑 `#1a4ffd`는 밤 면 `#0b1b29`에서 **2.98:1** — SC 1.4.11의 3:1에 못 미친다. `#93a9ff`로 바꾸면 **7.78:1**.
- 짙은 파랑 CTA 면(`.cta-band`, `#1233b8`)은 밝은 파랑이 4.27:1이라 흰 계열(`--color-on-night`, 8.57:1)을 쓴다.
- 실측(홈 1440, 밤 면 위 포커스 가능 요소 20개): 적용 후 **20개 전부 7.78:1 이상**(최대 8.72:1). 같은 자리에서 행동 파랑은 계산상 2.98:1이었다.

## 3. 전후 캡처

| 파일 | 내용 |
|---|---|
| `stylegallery-touch-390.png` | 390px — 홈(스크롤 중)과 글 본문을 전/후 2단으로, 아래에 세부 확대 3컷 |
| `stylegallery-touch-1440.png` | 1440px — 같은 구성 |
| `stylegallery-touch-shots/header-scrolled-before-after-390.png` | 헤더 그림자 확대(전/후) |
| `stylegallery-touch-shots/link-underline-before-after-390.png` | 본문 링크 밑줄 확대(전/후) |
| `stylegallery-touch-shots/focus-dark-before-after-390.png` · `-1440.png` | 밤 면 포커스 링 확대(전/후) |

캡처 조건: 로컬 `dist`(Pages 서브패스 빌드)를 정적 서버로 띄워 Playwright Chromium으로 촬영. 390×844(DPR 2)·1440×900(DPR 1), 같은 스크롤 위치·같은 대기 시간. 전/후 모두 같은 스크립트로 찍었다.

페이지 픽셀 차이(전/후, 임계 8): 스크롤 상태 0.93%(헤더 띠 21~42px 높이 구간에만), 스크롤하지 않은 첫 화면 0.00% — 의도한 곳만 바뀌었다는 뜻이다.

## 4. 검증

| 명령 | 결과 |
|---|---|
| `bash scripts/build_with_lock.sh build-pages` | **성공** (368쪽 빌드, 오류 0) |
| `python3 scripts/publish_pipeline.py validate` | **통과** — 오류 0 · 경고 149 · 정보 94 (경고·정보는 기존 발행 비중 안내) |
| `python3 scripts/audit_emphasis_marks.py` | **통과** — 본문 기호 0개 · 굵게 0 · 따옴표 0 (글 64편) |
| `python3 scripts/check_mobile_320.py` | 320·390 가로 넘침 **0px 전 화면** · 44px 미만 터치 타깃 4건 — **변경 전 기준 빌드와 완전히 동일**(새 결함 0) |
| `python3 scripts/seo_audit.py` | **100.0/100** — HTML 399쪽, 치명·높음·보통·낮음 0 |
| 콘솔 오류 스캔(9개 화면) | 0건 |
| 키보드 Tab 포커스 감사(5개 화면 × 1440·390) | 링 대비 3:1 미만 **0개** — 전에는 밤 면 링크가 2.98:1이었다 |

`check_mobile_320.py`의 4건은 이번 변경 전 빌드에서도 같은 요소·같은 수치로 실패한다(기준 빌드를 되돌려 재측정해 대조).
남은 항목(이번 범위 밖, 손대지 않음):

- 홈 “시장 지표 / 돈의 일정 / 시뮬레이터 / 브리핑” 카드 링크 높이 42.1px(320·390)
- `/apps/` 안내 링크 4개 높이 34.1px(320·390)

둘 다 44px 하한에 못 미치는 기존 값이다. 고치려면 그 카드·링크의 레이아웃 값을 바꿔야 해서 “가벼운 터치” 범위를 넘는다고 보고 손대지 않았다.

## 5. 되돌리는 법

`src/styles/global.css`의 `@import "./parts/07-stylegallery-touch.css";` 한 줄과 `07-stylegallery-touch.css` 파일, `Header.astro`의 `data-scrolled` 블록, `01-theme-tokens.css`의 `--focus-ring` 두 줄을 지우면 원래 화면으로 돌아간다.