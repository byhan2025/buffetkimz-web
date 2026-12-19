# buffetkimz.com 도메인 전환 순서 (2026-12-19 확정)

GitHub Pages 서브패스(`https://byhan2025.github.io/buffetkimz-web/`)에서 커스텀 도메인(`https://buffetkimz.com/`)으로
옮길 때는 **반드시 아래 순서**를 지킨다. Pages에 커스텀 도메인을 먼저 연결하고 `public/CNAME` 없이 서브패스 빌드를
배포하면, 다음 자동 갱신(매일 05:30·06:00·08:20·19:00 등)이 `gh-pages`를 서브패스 빌드로 덮어 화면·링크가 깨진다.

## 전환 순서

1. **`public/CNAME` 먼저 켠다**
   - `public/CNAME` 파일을 만들고 내용을 `buffetkimz.com` 한 줄로 적는다.
   - `git add public/CNAME && git commit -m "chore(domain): public/CNAME 켜기" && git push origin main`
   - 이 파일이 있으면 `deploy_pages.sh`·`build_with_lock.sh`·GitHub Actions 워크플로가 모두 도메인 루트 빌드
     (`SITE_URL=https://buffetkimz.com`, `BASE_PATH=/`)로 자동 전환된다.
2. **도메인 루트 빌드 + `gh-pages` 배포**
   - `bash scripts/build_with_lock.sh deploy` (또는 `bash scripts/deploy_pages.sh`)
   - 이 단계에서 `dist/CNAME`(내용 `buffetkimz.com`)이 함께 올라간다.
   - `public/CNAME` 대신 `CONFIRM=deploy-domain bash scripts/deploy_domain.sh`로 2단계를 대신할 수도 있다
     (`deploy/CNAME`을 `dist/CNAME`에 복사해 루트 빌드를 `gh-pages`로 올린다. 1·2단계 중 하나만 한다).
3. **GitHub Pages 커스텀 도메인 연결**
   - GitHub 저장소 `byhan2025/buffetkimz-web` → Settings → Pages → Custom domain 에 `buffetkimz.com` 저장
   - Enforce HTTPS 체크
4. **DNS 전환 (카페24)**
   - 기존 웹호스팅/주차 A레코드 삭제 → GitHub Pages A 4개(`185.199.108.153`·`109.153`·`110.153`·`111.153`)
     + `www` CNAME(`byhan2025.github.io`) 추가
   - `dig buffetkimz.com +short` 로 A레코드 확인
5. **확인**
   - 라이브 `https://buffetkimz.com/` 200 OK, 핵심 페이지 동작·링크 확인
   - 도메인 오픈 당일 검색등록 4종(구글 서치콘솔·네이버 서치어드바이저·빙·다음) 제출

## 안전장치 — `scripts/deploy_pages.sh`의 `check_domain_switch_order`

도메인 스위치(`public/CNAME` · `CUSTOM_DOMAIN` · `DOMAIN_MODE=1` · github.io가 아닌 `SITE_URL`)가 하나도 없는
서브패스 배포 차례에, 아래 중 하나라도 참이면 **빌드 전에 즉시 중단(exit 1)**하고 이유를 출력한다.

- GitHub Pages 설정에 커스텀 도메인이 걸려 있음 — `gh api repos/byhan2025/buffetkimz-web/pages`(실패 시 공개 API `curl`)의 `cname` 확인
- `gh-pages` 브랜치에 `CNAME`이 살아 있음 — 로컬 미러 `../.gh-pages-mirror/CNAME` → `git show origin/gh-pages:CNAME`
  → 원격 contents API(`.../contents/CNAME?ref=gh-pages`)

아직 도메인 연결 전(현재: Pages `cname: null` · `gh-pages`에 `CNAME` 없음)에는 그대로 통과한다.
이 안전장치가 있으면 "Pages 도메인을 먼저 연결 → 다음 자동 갱신이 서브패스로 덮음" 사고를 빌드 전에 막는다.

## 되돌리기

- 도메인 연결 후 서브패스로 되돌리려면: GitHub Pages Custom domain 비우기 → `public/CNAME` 삭제 → 배포.
  순서를 어기면(먼저 `public/CNAME` 삭제) 안전장치가 배포를 막는다.(의도한 동작이다.)
