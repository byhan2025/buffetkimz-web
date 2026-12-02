# buffetkimz-web — 작업 규칙

통합 개인 브랜드 사이트(`buffetkimz.com`, GitHub Pages). Astro 기반. 2026-11-24 현재 `package.json` 버전 `9.2.0`(전용 도구실 — 비밀번호 잠금 방).

> 설치 시점: v8.6.0 작업이 끝나고 `main` 이 정리된 뒤에 이 파일을 `apps/buffetkimz-web/AGENTS.md` 로 넣는다. `scripts/apply-agents-md.sh --app buffetkimz-web --force`.

## 디자인 (새 페이지·카드 작업 전에 읽는다)

- **정본은 `apps/buffetkimz-web/DESIGN.md`** 다. 토큰(색·글꼴·간격·모션), 44px 터치, 카드·표 규칙, 문구 규칙(줄표 3개 이하·금지어·중점 메타·화살표 금지), 접근성 하한선이 한 장에 있다. 화면과 문서가 어긋나면 문서가 아니라 **화면을 고친다**. 문서 §7이 지금 어긋난 곳의 목록이다.
- **만들 때**: `frontend-design`(색·타이포·레이아웃 계획을 먼저 글자로) → `ui-ux-pro-max`(값·스택 지침 검색) → `hallmark`의 Floor와 `DESIGN.md`(우리 규격).
  · `read_file .agents/skills/frontend-design/SKILL.md`
  · `python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<제품·주제 2~5단어>" --design-system` / `--domain ux|style|color|typography` / `--stack astro`
  · **생성물 티 금지**: 제목 한 단어만 색·이탤릭 강조, 순서 없는 `01/02/03` 번호, 영문 ALL-CAPS 상단 라벨, 버튼 끝 `→`, 모든 카드에 일률적 `fade-up`/hover 남발, "제출" 같은 모호한 버튼명("계산하기"·"저장" 등 동작명 사용) 금지.
- **점검할 때**: `hallmark`의 `sloplint.mjs`(기계 판정, FAIL 0까지) → `web-design-guidelines`(접근성·포커스·폼·모션 체크리스트) → 1440·390 캡처로 눈 확인.
  · `node .agents/skills/hallmark/scripts/sloplint.mjs <파일|폴더> --genre editorial --render`
  · `read_file .agents/skills/web-design-guidelines/references/command.md`
  · 감사 절차는 `.agents/skills/hallmark/references/redesign.md`의 `audit` 항, 판단 게이트는 `references/gates.md`
- 새 페이지·카드가 `DESIGN.md`를 벗어나야 한다면, 먼저 `DESIGN.md`를 고치고 그 이유를 커밋 메시지에 남긴다(문서와 화면이 조용히 갈라지지 않게).

## 문구 — AI 티 나는 강조 기호 금지 (2026-11-29)

- **글 본문·노출 문구에 `""`, `''`, `**`, `***`(둥근따옴표 포함)를 쓰지 않는다.** 굵게·따옴표로 강조하지 말고
  문장으로 푼다(예: `**입력의 형태**` → `입력의 형태`, `"부족"이라고` → `부족이라고`). 인용이 꼭 필요한 말은
  `-라고`·`-다는`·`-인지`로 문장에 붙인다. 대상은 `src/content/posts/*.md`의 본문과 frontmatter `title`·`description`·
  `summary`·`gain`·`compare.*`·`tags`, 그리고 `src/data`·`src/pages`·`src/components`의 화면 문자열이다.
  HTML 태그 속성(`class="q"`)·링크 URL·인라인 코드 안의 기호는 세지 않는다. 개인정보 마스킹(`010-****-5678`)은 정상 표기다.
  본문에 박아 넣는 `<strong>`·`<em>` 태그도 같은 강조로 본다(걷어낸다).
- 게이트: `python3 scripts/publish_pipeline.py validate` 의 `emphasis_marks`(error, 아카이브 포함) → 기호가 하나라도 있으면 발행이 선다.
  수치 점검: `python3 scripts/audit_emphasis_marks.py`(목표 0개, 위반 시 종료 코드 1). 단위 테스트: `scripts/test_publish_gates.py`의 `EmphasisMarkTest`.
- 화면 문자열의 작은따옴표는 2026-11-29 2차 패스에서 174쌍을 문장으로 풀었다(도구 설명·alt·자료앨범 캡션·약관·리포트 문구).
  잔존 점검은 `python3 scripts/audit_ui_quotes.py`(보고용, 0쌍이면 정상). 예외는 두 곳뿐이다 — `src/data/board.ts`의 스토리 대사·기사 제목 인용(인용부호가 읽기를 돕는다)과 `src/data/year-end-tax.ts`의 보도자료 원제.
  새 문구를 넣을 때 인용이 필요하면 `-라고`·`-다는`·`-인지`로 붙이거나 `…라는 제목`·`…라는 표기`로 이름을 밝힌다.

## 수치 — 출처 대조 검산 (2026-12-02)

글과 아침 원고의 숫자를 **하나씩 원문에 붙여 보는** 검산기다. loupist 의 `Number checks` 방식을
우리 발행 흐름에 옮겼다(`scripts/audit_number_checks.py`, 단위 테스트 `scripts/test_number_checks.py`).

- **언제**: 새 글을 적재하기 전, 아침 스레드를 넘기기 전, 수치가 많이 바뀐 글을 고친 뒤.
- **실행**
  ```bash
  python3 scripts/audit_number_checks.py --slug <글슬러그>            # 글 한 편
  python3 scripts/audit_number_checks.py --file drafts/<초안>.md       # 초안
  python3 scripts/audit_number_checks.py --threads /workspace/tmp/morning-threads-draft.json
  python3 scripts/audit_number_checks.py --slug <글> --fetch-sources   # sources URL 본문을 받아 대조(7일 캐시)
  python3 scripts/audit_number_checks.py --all-numeric                 # 수치 20개 이상 글 전부
  python3 scripts/publish_pipeline.py numbers --slug <글>              # 같은 일을 파이프라인에서
  python3 scripts/publish_pipeline.py validate                          # 2026-12-02 이후·변경 글은 검산까지 자동(필수 게이트)
  python3 scripts/publish_pipeline.py validate --check-numbers-all      # 이전 아카이브 글까지 검산(경고·정보로만)
  ```
- **결과 보는 법**: 리포트는 `reports/buffetkimz-web/number-checks/<글>.md`(사람용)와 `.json`(기계용).
  · `일치` 원문에 그대로 · `반올림` 자릿수/단위만 다름 · `계산근거` 글 안 계산으로 설명됨 · `근거기록` 법령 상수·계산 근거를 적어 둠 ·
    `문서 내 산수` 우연히 맞는 단순 계산(참고) · `전제` 가정값 · **`미확인` 어디에도 근거 없음**.
  · 점수 90 이상 통과 · 80~89 주의 · 80 미만 원문 대조 필요. **미확인은 '틀렸다'가 아니라 '대조가 안 됐다'** 이므로
    `--fetch-sources` 로 원문을 붙이거나 `sources` 라벨에 그 수치를 적으면 다음 검산부터 '일치'가 된다.
  · `[경고] figure-inconsistent` 는 같은 항목을 앞뒤에서 다르게 적은 경우(3.860% vs 3.85%),
    `[경고] ratio-leap` 은 전체 규모의 비율을 가구·사람 수로 바꿔 단정한 경우다. 문장을 고친다.
- **법령·제도 상수**(15.4%·16.5%·13.2%·9.9%·5.5%·4.4%·3.3%·22%·250만 원·1,500만 원·55세)는
  `scripts/number_checks_constants.json` 에 근거 조문과 함께 한 번만 적는다. 법이 바뀌면 이 파일을 고친다.
  글 하나에서만 쓰는 계산 근거는 `scripts/number_checks_known.json` 에 `document` 슬러그와 함께 적는다.
- **필수 게이트 (2026-12-02 대표님 동의)**: **2026-12-02 이후 신규·수정 글은 `audit_number_checks` 90점 이상·논리 불일치 0건 필수 게이트를 통과해야 발행한다** — `publish_pipeline.py validate`·`ingest`가 플래그 없이 자동으로 돌리고, 미달·불일치(`figure-inconsistent`·`ratio-leap`·`ratio-mismatch`)는 ERROR로 발행을 세운다. 대상은 `publishedAt`/`baseDate`가 2026-12-02 이후인 글과 `origin/main` 대비 새로 들어왔거나 고친 글이다. 이전 아카이브 글은 `--check-numbers` 계열에서만 경고·정보로 본다(기존 글 때문에 배포가 서지 않게). 기준은 `scripts/publish_rules.json`의 `gates.number_checks`.

## 검증

```bash
scripts/dev-gate.sh --app buffetkimz-web --fast                  # astro check + verify:tax + verify:v77
scripts/dev-gate.sh --app buffetkimz-web --full --allow-build    # 빌드까지
npm run verify:vault                                            # 전용 도구실(잠금·복호화·평문 0) 1440·390 실측
```

- 라이브 확인은 `scripts/capture_live_v*.py` 계열 캡처로 남긴다. 캡처 경로를 보고에 적는다.
- 로컬 동적 UI(계산기·전용 도구실 등)를 Playwright로 검증할 때는 `.agents/skills/webapp-testing/SKILL.md` 절차(`scripts/with_server.py` + `wait_for_load_state('networkidle')` 선대기 → 스크린샷·DOM 정찰 → 셀렉터 실행)를 따른다. `networkidle` 전에 DOM을 검사하지 않는다.
- 문구·숫자 일관성은 `verify:*` 스크립트가 본다. 새 불변식이 생기면 규칙을 글로 쓰기 전에 스크립트로 만든다.
- **보고 전 자기 점검**: 중요한 기획·구조·수치 판단을 보고하기 전에는 `.agents/skills/discernment-nudge/SKILL.md` 기준에 따라
  숨은 가정·사실 근거·빠진 맥락 2~3가지를 스스로 짚고 넘어간다.
- 계산기·도구(앱스토어 카드 51장)를 손대면 `.agents/skills/README.md` 색인에서 해당 스킬을 먼저 읽는다: 용어·요율→`domain-modeling`·`research`, 계산→`tdd-seam`, 시안→`prototype`, 등록 6곳 부담→`improve-codebase-architecture`.

## 경계

- **심평원 고지 정리기 엔진(`src/lib/simpyeong/engine.js`)은 두 앱이 함께 쓴다.**
  · buffetkimz.com 은 ES 모듈로 그대로 import 하고, InsureCRM(`apps/insure-crm`)은 `node scripts/build_simpyeong_core.mjs` 로
    `apps/insure-crm/simpyeong-core.js`(window.Simpyeong)를 다시 만들어 쓴다. 엔진을 고치면 이 스크립트를 반드시 다시 돌린다
    (`--check` 로 최신인지 확인). 판정이 두 곳에서 갈라지면 조용히 틀린 요약문이 나간다.
  · 엔진에는 통신 코드를 넣지 않는다. 진료자료는 브라우저 안에서만 읽는다(파일 서버 미전송).
  · 점검: `python3 scripts/capture_simpyeong.py local` (예시·엑셀·CSV·PDF 경로, 요약문 복사, 레포트 앵커, 390/1280).

- **전용 도구실(`/apps/` 안 `🔒`)**: 내부·실무 도구 3종은 이 방에만 둔다.
  · 도감 목록 원문은 `apps/buffetkimz-web/.vault/tools.source.json`, 비밀번호는 `.vault/pass.txt`(둘 다 gitignore).
  · 고칠 때는 원문 수정 → `npm run vault:build`(PBKDF2 310,000회 + AES-256-GCM 암호문 재생성) → `npm run vault:check` → `npm run verify:vault`.
  · 도구 이름·주소가 `src/` 나 `dist/` 에 평문으로 나오면 그 자체가 사고다. 진열대·검색·사이트맵·글에는 절대 올리지 않는다(콘텐츠로 홍보하는 글도 만들지 않는다).
  · 옛 `/apps/bojang-counsel-guide` 등 옛 주소는 리다이렉트를 만들지 않고 404 로 둔다.
- `deploy_domain.sh`, `deploy_pages.sh` 는 도메인·DNS·라이브를 건드린다. 승인 없이 실행하지 않는다(단방향 문).
- 카드 이미지는 **WebP만 배포한다**(`public/gallery/*.webp` + `public/gallery/thumbs/`). 새 카드를 PNG로 렌더했다면
  `python3 scripts/make_gallery_webp.py`로 변환해야 화면에 나타난다(원본 PNG는 `assets/gallery-png/`로 이동).
- 글↔카드 짝은 `src/data/gallery.ts`의 `post`와 글 frontmatter `cards`가 짝을 이룬다. 한쪽만 고치면 빌드가 선다.
- 배포 뒤에는 라이브 URL 과 캡처로 확인한 것만 "완료"라고 보고한다.
- 비주얼 정본은 `guidelines/buffetkimz-fixed-visual-template.md`, 모션·전환 취향은 그 문서와 `boban-fixed-visual-template.md`.
- 브랜드 분리: 보반과 버핏킴즈는 별개 브랜드다. 한쪽 문구를 다른 쪽에 복사하지 않는다.
- 이 저장소에는 테스트 CI 가 없다(GitHub Actions 는 Pages 배포 하나뿐). `dev-gate.sh` 와 `verify:*` 가 게이트다.

## 검색·AI 노출 (SEO · AEO · GEO) — 2026-11-25 보강

바뀐 파일과 이유를 한 곳에 적는다. 새 글·새 도구를 내보낼 때 이 목록을 다시 읽는다.

- `src/pages/llms.txt.ts` — llms.txt 표준(llmstxt.org v2). 글·계산기·카드·강의 목록을 **빌드할 때 데이터에서 세어** 만든다.
  손으로 적은 개수·목록을 넣지 않는다. 새 글·앱·카드는 자동으로 들어간다.
- `src/pages/robots.txt.ts` — 검색봇(Yeti·Daum·Googlebot·OAI-SearchBot·Claude-SearchBot·PerplexityBot·xAI-Bot 등),
  사용자요청 봇(ChatGPT-User 등), 학습봇(GPTBot·ClaudeBot 등)을 3그룹으로 명시 허용. `search-index.json` 만 Disallow.
  봇 이름을 고칠 때는 각 사 크롤러 문서를 먼저 확인한다(2026-11 기준: `Auriti-Labs/geo-optimizer-skill` `models/config.py`).
- 글 상세 `src/pages/posts/[slug].astro` — `Article` + `FAQPage` + `BreadcrumbList` 를 한 `@graph` 로 낸다.
  FAQ 질문·답은 **그 화면에 보이는 문장**(제목 위 질문 줄·결론 상자·비교 카드·기준일 블록)에서만 만든다.
  없는 Q&A 를 지어내지 않는다. 계산기 상세는 `SoftwareApplication` 에 `featureList`·`applicationSubCategory`·`dateModified` 를 넣는다.
- 검색엔진 소유확인 — `src/config/site.ts` 의 `verification` 한 곳에서 읽고 `src/components/Seo.astro` 가 출력한다.
  `PUBLIC_GOOGLE_SITE_VERIFICATION` / `PUBLIC_NAVER_SITE_VERIFICATION` 이 비면 태그를 만들지 않는다.
- 얇은 콘텐츠(애드센스) — 글이 없는 분야, 카드 파일이 없는 세트, 호가 없는 소식지는 `noindex, follow` 로 자동 전환된다.
  `python3 scripts/audit_index_thin.py` 로 색인 허용 페이지의 본문 길이·noindex 누락·사이트맵 혼입을 매번 같은 자로 잰다.
  index 허용 페이지는 본문 600자 이상을 기준선으로 두고, 목록 페이지가 그보다 짧아지면 이 스크립트가 먼저 알린다.
