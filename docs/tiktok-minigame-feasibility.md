# 쏙쏙 새치기 — TikTok 미니게임 출시 타당성 조사

- 작성일: 2026-12-16 (모든 "확인일"은 이 날짜. 각 TikTok 문서의 "최종 갱신일"은 문서 자체 표기)
- 범위: 조사만 수행. 코드 변경 없음.
- 출처 신뢰도: 전부 TikTok 공식 문서(developers.tiktok.com)를 WebFetch로 읽은 내용이다. 외부 웹 내용은 신뢰할 수 없는 입력으로 보고 정보만 추출했다. 접근 불가 도메인은 없었다.
- 표기: **[확인 필요]** = 문서에서 확인하지 못한 항목. 추측은 "추론"으로 표시했다.

## 0. 결론 요약

**판정: 조건부 가능 (현재는 "가능"이라고 말할 수 없음)**

| 구분 | 내용 |
|---|---|
| 가장 큰 변화 | HTML(H5) 미니게임은 2026-08-28부터 접수·지원 중단, 2026-09-09 종료. 지금은 **네이티브 런타임**으로만 출시 가능. 웹 빌드(현재 GitHub Pages 배포물)를 그대로 올릴 수 없음 |
| 막히는 지점 1 | **한국이 출시 지역 목록에 없음.** 문서가 명시한 지역은 브라질·인도네시아·일본·말레이시아·필리핀·사우디·태국·튀르키예(+미국 승인제, 베트남 면허). 한국 사용자 노출 여부 **[확인 필요]** |
| 막히는 지점 2 | 사업자 인증이 필수. 한국이 인증 국가 드롭다운에 있는지, 간이과세자 사업자등록증이 통과하는지 **[확인 필요]** |
| 막히는 지점 3 | 런타임에 **DOM·CSS가 없음.** 게임 UI가 HTML/CSS면 전부 다시 만들어야 함. Three.js 동작 여부는 문서에 언급 없음 **[확인 필요]** (WebGL 1.0/2 자체는 제공) |
| 막히는 지점 4 | 리더보드·뒤로가기(backEvent) 대응 API를 문서에서 찾지 못함 **[확인 필요]** |
| 다음 단계 | ①Developer Portal 계정·조직 생성 후 사업자 인증 국가 목록에서 한국 확인 ②Regional Launch Requirements 확인 ③Three.js 최소 샘플(`createCanvas()`)로 PoC. 이 셋이 통과하기 전에는 본 개발에 착수하지 않는다 |

## 1. 자격과 등록

| 항목 | 확인 내용 | 출처 / 확인일 |
|---|---|---|
| HTML5 게임 | 2026-08-28부터 "HTML(H5) mini games will no longer be accepted or supported". 2026-09-09 온라인 HTML 미니게임 종료. 2026-09-30 레거시 HTML 데이터 삭제. 자동 변환 없음 | https://developers.tiktok.com/docs/en/migrate-from-html-to-native-runtime (문서 갱신 2026-12-09) / 2026-12-16 |
| 조직 등록 | 앱은 Developer Portal의 **조직(organization)** 아래 등록되어야 함 | https://developers.tiktok.com/docs/en/basic-information-specifications (갱신 2026-12-09) / 2026-12-16 |
| 사업자 인증 | 출시 전 필수. 서류 3종: ①정부 발급 사업자 증명서(영문명·현지어 법인명·등록번호·주소·대표자명) ②대표자 사진 신분증 ③대표자 권한 증명(없으면 위임장 양식). 파일 JPEG/PNG/PDF/JPG, 10MB 이하, 480×480px 이상, 만료 30일 이상 남을 것. 검토 영업일 1~3일 | https://developers.tiktok.com/docs/en/verify-your-business (갱신 2026-11-30) / 2026-12-16 |
| 산업 자격 심사 | 출시 전 필수("industry qualification review"). 세부 절차는 읽지 않음 **[확인 필요]** | https://developers.tiktok.com/docs/en/submit-your-app-for-review (갱신 2026-12-07) / 2026-12-16 |
| 개인 개발자 | 개인 인증 경로는 문서에 없음. 사업자 증명서를 요구하므로 사업자 없는 개인은 어려워 보임(추론). 간이과세 사업자 가능 여부 **[확인 필요]** | verify-your-business / 2026-12-16 |
| 국가 제한(개발자) | 등록 국가를 드롭다운에서 고르고 목록에 없으면 운영 담당에게 문의하라고만 되어 있음. 한국 포함 여부 **[확인 필요]** | verify-your-business / 2026-12-16 |
| 기타 계정·정보 | TikTok for Developers 계정, 이메일 2단계 인증 필수, 저작권 자가점검 양식 서명, 테스트 사용자 계정, iOS 지원 시 Apple Team ID | submit-your-app-for-review / 2026-12-16 |
| 심사 절차 | ZIP 업로드(보안 스캔) → Code version 미리보기(QR) → Submit for review → 승인 후 Release. 기본 정보 승인 선행. **영어 호환 필수**("must be compatible with English") | submit-your-app-for-review, basic-information-specifications / 2026-12-16 |
| 심사 기간 | 문서에 기간 명시 없음 **[확인 필요]** (monetization 활성화 검토만 "보통 1~2일") | 위 문서들 / 2026-12-16 |
| 출시 지역 | 추가 조건 없음: 브라질, 인도네시아, 일본, 말레이시아, 필리핀, 사우디아라비아, 태국, 튀르키예. 미국은 TikTok 승인 필요, 베트남은 G1 온라인 게임 면허 필요. **한국은 목록에 없음** | https://developers.tiktok.com/docs/en/basic-information-specifications / 2026-12-16 |
| 한국 노출 | 목록에 없다는 사실만 확인. 한국 사용자에게 보이는지는 알 수 없음. 관련 문서 `regional-launch-requirements`를 읽지 못함 **[확인 필요]** | 위 / 2026-12-16 |

## 2. 기술 요건

| 항목 | 확인 내용 | 출처 / 확인일 |
|---|---|---|
| 지원 경로 | 네이티브 런타임. 엔진: Cocos Creator, LayaAir, Unity. 그리고 엔진 없이 쓰는 **JavaScript Mini Games SDK**("web technologies를 쓰는 신규 프로젝트용"). 레거시 HTML5 SDK(minis.js)는 신규 사용 불가 | https://developers.tiktok.com/docs/en/mini-games-technical-overview (갱신 2026-12-16), https://developers.tiktok.com/docs/en/mini-games-sdk-overview (갱신 2026-11-21) / 2026-12-16 |
| 일반 웹 빌드 | "A standard website, game URL, web build directory, or HTML ZIP cannot be converted directly" → 현재 Vite 빌드를 그대로 못 올림 | mini-games-technical-overview / 2026-12-16 |
| WebGL | Canvas 2D와 WebGL 1.0 기준, WebGL 2도 지원. `TTMinis.game.createCanvas()`로 화면 캔버스를 얻고 `getContext('webgl')` 사용 | https://developers.tiktok.com/docs/en/mini-games-integrate-your-web-game (갱신 2026-12-08) / 2026-12-16 |
| DOM·CSS | 없음. HTML UI는 게임 안에서 다시 구현. `localStorage`→Data Storage API, `fetch`/XHR→Network Request API(HTTPS, 도메인 등록), Web Audio→Audio API로 대체 | 위 문서 / 2026-12-16 |
| 순수 JS 진입점 | `game.js`, `game.json`, `project.config.json`. 엔진 디렉터리·브라우저 에뮬레이션 레이어 불필요라고 명시 | 위 문서 / 2026-12-16 |
| Three.js | 문서에 언급 없음 **[확인 필요]**. `createCanvas()`가 준 canvas/gl을 `WebGLRenderer`에 넘기는 방식이 되어 보이나(추론) DOM·`window` 의존 코드(이벤트, 리사이즈, 텍스처 로더의 `Image`/`document`)가 걸릴 수 있음. PixiJS 예시에서 런타임 셰이더 생성에 `unsafe-eval` import를 안내하므로 eval 제약 가능성도 있음(추론) |
| 용량 | ZIP 200MB 이하. 압축 해제 후 Unity 60MB, 그 외 30MB. 서브패키지(비-Unity): 메인 4MB, 일반·독립 서브패키지 각 4MB(전체 30MB에 포함). 원격 에셋은 HTTPS + 도메인 등록, 원격 새 JS 실행 금지. 순수 JS 프로젝트에도 같은 한도가 적용되는지 **[확인 필요]** | mini-games-technical-overview, https://developers.tiktok.com/docs/en/build-mini-games-with-cocos (갱신 2026-12-09) / 2026-12-16 |
| 서버 호출 | 허용. 로컬 설정 파일에 선언한 도메인만 요청 가능(Developer Portal 도메인 화이트리스트). 미등록 시 실기기에서 요청 실패 | submit-your-app-for-review, https://developers.tiktok.com/docs/en/in-app-purchases (갱신 2026-12-08) / 2026-12-16 |
| 로그인 | Silent login `TTMinis.game.login`(open_id, 화면 없음, IAP 필수) / `authorize`(scope `user.info.basic`, 동의 화면) | https://developers.tiktok.com/docs/en/develop-your-mini-game (갱신 2026-12-16) / 2026-12-16 |
| 광고 | `createRewardedVideoAd`(미니게임 필수), `createInterstitialAd`(TikTok 42.9.0+, 보상 없음). 광고 자리는 기본 비활성 | https://developers.tiktok.com/docs/en/in-app-ads (갱신 2026-12-16) / 2026-12-16 |
| 결제 | `TTMinis.game.pay`, TikTok Beans. 백엔드가 선결제 주문 생성, 웹훅 서명(HMAC-SHA256) 검증 | in-app-purchases / 2026-12-16 |
| 공유 | Sharing API 존재(`mini-games-sdk-sharing`). 세부 미확인 **[확인 필요]** | mini-games-integrate-your-web-game / 2026-12-16 |
| 리더보드 | 전용 API를 찾지 못함 **[확인 필요]**. 필요하면 자체 서버 구현 | develop-your-mini-game / 2026-12-16 |
| 뒤로가기 | 대응 API 없음. `onHide`/`onShow` 생명주기만 확인 **[확인 필요]** | mini-games-integrate-your-web-game / 2026-12-16 |
| 재방문 보상 | Revisit rewards(`getRevisitMissionReward`, `reportMissionRewardGranted`, TikTok 46.0.0+)가 **2026-12-14부터 심사 통과 필수**. 같은 날 다른 문서(S5)는 Home Screen Shortcut·Revisit From Profile을 요구하므로 문서끼리 불일치. 최신(develop-your-mini-game) 기준으로 재확인 필요 | develop-your-mini-game, build-mini-games-with-cocos / 2026-12-16 |

## 3. 수익화

| 항목 | 확인 내용 | 출처 / 확인일 |
|---|---|---|
| 선행 조건 | 사업자 인증 후 조직 관리자가 monetization 기능 활성화(한 번에 하나씩, 계약 약관 서명, 검토 1~2일) | https://developers.tiktok.com/docs/en/enable-monetization-features (갱신 2026-11-30) / 2026-12-16 |
| 광고(IAA) | 리워드 필수, 전면 선택. 수익 데이터는 출시 후에만 조회. 지원 지역 **[확인 필요]** | in-app-ads / 2026-12-16 |
| 인앱결제(IAP) | TikTok Beans 고정 가격 구간. 중국 본토·홍콩은 결제 불가, 그 외 전체 지원 지역 목록 **[확인 필요]**. 수수료율 **[확인 필요]** | in-app-purchases / 2026-12-16 |
| 정산 | IAA는 격주(1일·15일 기준), 명세서 5일 내 제공, 명세서 확인(4주 내 미확인 시 자동 확정) 후 인보이스 제출, 인보이스 수령 후 15일 내 송금. 금액은 USD. 은행 계좌만(가상계좌 불가), 계좌명이 사업자 인증 법인명과 일치해야 함 | https://developers.tiktok.com/docs/en/manage-revenue-settlement (갱신 2026-11-30) / 2026-12-16 |
| 세금 | 비미국 법인은 W-8BEN-E와 외국 세금 식별번호 제출. 한국 사업자 세부 요건 **[확인 필요]** | enable-monetization-features / 2026-12-16 |
| 수익 배분율 | "revenue share" 표현만 있고 비율 없음 **[확인 필요]** | manage-revenue-settlement / 2026-12-16 |

## 4. 정책

| 항목 | 확인 내용 | 출처 / 확인일 |
|---|---|---|
| 연령 등급 | 읽은 문서에는 등급 요구 언급 없음. `MSFT-SG-261213-0033`(IARC/GRAC)을 제출 항목으로 쓸 수 있는지 **[확인 필요]** | submit-your-app-for-review, basic-information-specifications / 2026-12-16 |
| 금지 콘텐츠 | 커뮤니티 가이드라인 준수. 앱 이름에 도박·복권·폭력·마약 등 민감어와 TikTok 유사 명칭 금지. 저작권 자가점검 양식 서명. 게임 내용 상세 기준은 `data-access-compliance-requirements` 등 미독 **[확인 필요]** | basic-information-specifications / 2026-12-16 |
| 개인정보처리방침 | 이용약관 URL과 개인정보처리방침 URL을 기본 정보에 입력(로딩 화면에 표시). 영어 호환 필수 | basic-information-specifications / 2026-12-16 |
| 기타 | 앱 이름 50자·설명 500자 이내, 아이콘 600×600 이하 6MB PNG/JPEG/BMP | basic-information-specifications / 2026-12-16 |

## 5. 쏙쏙 새치기에 맞춰 보기

### 5-1. 플랫폼 추상화 범위 (`src/platform/sdk.ts` 기준)

현재 `sdk.ts`는 전부 Apps in Toss 호출을 직접 감싼다. 인터페이스(`Platform`)로 올리고 `toss`/`tiktok`/`web` 구현을 나누는 방식이 합리적이다. 호출 지점은 `src/main.ts`, `src/state/daily.ts`, `src/state/profile.ts`, `src/state/sync.ts`가 `sdk.ts`를 가져다 쓴다.

| 현재 함수 (Toss) | TikTok 대응 | 상태 |
|---|---|---|
| `initPlatform`(`Screen.setOrientation`, `SafeArea`) | `game.json` 설정, safe area API **[확인 필요]** | 재작성 |
| `getUserKeyForGame`(`userHash`) | `TTMinis.game.login`(open_id) | 대응 있음 |
| `createAuthCode` | `login()`의 `code` | 대응 있음(서버 교환 방식이 다름, 5-2) |
| `onBack` / `closeApp` | 대응 API 미확인 | **[확인 필요]** |
| `loadJSON`/`saveJSON`(`Storage`) | Data Storage API | 대응 있음(API명 확인 필요) |
| `haptic` | 미확인 | **[확인 필요]**, 없으면 no-op |
| `submitScore`/`openLeaderboard` | 미확인 | 없으면 자체 서버+자체 UI로 구현 |
| `track`(`Analytics.log`) | 미확인 | **[확인 필요]**, 없으면 no-op |
| `preloadAd`/`showAd`/`AD_IDS` | `createRewardedVideoAd` | 대응 있음. 광고 단위 ID 체계 다름 |
| `interstitial`(현재 미사용) | `createInterstitialAd` | 선택 |
| `serverNow` | 자체 서버 시간으로 대체 | 쉬움 |
| `saveImage`(`File.saveBase64`) | 미확인 | 없으면 버튼 숨김 |
| `shareMessage`/`SHARE_PATH`(`intoss://`) | Sharing API | 세부 **[확인 필요]**, 딥링크 스킴 전부 교체 |
| `openViral`(`contactsViral`) / `grantPromotion` | 대응 없음(추론) | 해당 기능 숨김 |
| IAP(`IAP_SKUS`, 서버 `getIapOrderStatus`) | `pay` + 웹훅 | 서버 검증 흐름 전면 교체 |

### 5-2. 서버(`server/`) 인증 변경

현재: 클라이언트 `createAuthCode()` → `POST /v1/auth {code}` → `server/src/toss.ts`가 mTLS(`TOSS_MTLS`)로 `…/users/anon-key/exchange` 호출 → `anonKey`를 `users.anon_key`로 저장 → 자체 세션 토큰(30일) 발급. 이후 `Authorization: Bearer <세션>`은 플랫폼과 무관하다.

TikTok용으로 필요한 변경:
- 코드 교환: 백엔드가 `POST https://open.tiktokapis.com/v2/oauth/token/`을 호출해 `access_token`과 `open_id`를 받는다. 요청 파라미터(`client_key`, `client_secret` 등)와 인증 방식 세부는 읽은 문서에 없음 **[확인 필요]**. mTLS는 필요 없고 `client_secret`을 Worker 시크릿으로 둔다.
- 사용자 식별: `users.anon_key` 한 컬럼에 플랫폼별 키를 섞으면 충돌 위험이 있으므로 `(platform, external_id)` 복합 키 또는 `platform` 컬럼 추가 마이그레이션이 필요하다. 기존 Toss 유저 데이터는 건드리지 않는다.
- 엔드포인트: `/v1/auth`에 `platform` 필드를 추가하거나 `/v1/auth/tiktok`을 분리. 세션 이후 로직(`authUser`, 프로필·싱크·판 기록)은 그대로 쓴다.
- IAP: 현재 `getIapOrderStatus`는 Toss 주문 조회. TikTok은 선결제 주문 생성(`trade_order/create`) + 웹훅(`TikTok-Signature` 검증, 5분 창) 구조라 신규 모듈이 필요하다. IAP 상품 SKU 매핑(`IAP_SKUS`)도 플랫폼별로 분리한다.
- CORS/도메인: Worker 도메인을 Developer Portal 요청 도메인에 등록한다. 현재 CORS는 Toss·GitHub Pages 출처 기준이라 TikTok 런타임의 Origin 형태를 확인해야 한다 **[확인 필요]**.
- 보상 한도(`LIMITS`)와 광고 보상 검증은 플랫폼 중립이라 유지 가능. TikTok 리워드 광고의 서버측 검증 콜백 존재 여부는 **[확인 필요]**.

### 5-3. 작업량 (대략, 불확실성 큼)

가장 큰 비용은 SDK 교체가 아니라 **런타임 이식**이다.

| 영역 | 규모 | 비고 |
|---|---|---|
| PoC(Three.js가 `createCanvas()` 위에서 도는지) | 소(1~3일) | 반드시 먼저 |
| 플랫폼 추상화 분리 | 중(2~4일) | `sdk.ts` 한 곳에 몰려 있어 구조는 유리 |
| UI 이식(DOM/CSS → 캔버스 UI) | **대(1~3주 이상)** | 게임 UI가 HTML이면 전면 재작성. 실제 DOM 의존량은 이 조사에서 세지 않음 |
| 입력·오디오·저장소 어댑터 | 중 | 터치, Audio API, Storage |
| 서버 인증·IAP 분기 | 중(3~5일) | 5-2 |
| 영어 현지화 + 약관·방침 영문 | 중 | 심사 필수 |
| 번들 4MB 메인 제한 대응 | 중~대 | Three.js 본체와 에셋 용량 측정 필요 **[확인 필요]** |
| 심사·인증 대기 | 외부 | 사업자 인증 1~3영업일 + 산업 자격 심사 + 앱 심사 |

## 6. 판단

- **판정: 조건부 가능.** 기술적으로는 JS SDK + WebGL로 길이 있어 보이나(추론), 아래가 확인되기 전에는 투자 가치를 판단할 수 없다.
- **막히는 지점(우선순위순)**
  1. 한국 출시·사업자 인증 지원 여부(지역 목록에 없음). 한국 사용자 대상이 아니라 일본·동남아 대상 출시라면 아래 조건으로 진행 가능성은 있음.
  2. 간이과세자 사업자 인증 통과 및 산업 자격 심사.
  3. Three.js의 네이티브 런타임 호환, 4MB 메인 패키지 한도.
  4. DOM UI 재작성 비용.
  5. 리더보드·뒤로가기·햅틱·이미지 저장 API 부재 가능성.
  6. 영어 필수, 수수료·정산(USD, W-8BEN-E 등 세금 서류) 부담.
- **다음 단계**
  1. Developer Portal에서 조직을 만들고 사업자 인증 국가에 한국이 있는지, 간이과세 증빙이 되는지 확인한다.
  2. `regional-launch-requirements`, `mini-games-sdk-sharing`, `mini-games-sdk-login`, `mini-games-revisit-rewards`, `process-invoices-and-payouts`를 마저 읽는다.
  3. Three.js 최소 PoC(`createCanvas` + `WebGLRenderer`)로 호환을 검증한다.
  4. 1~3이 통과하면 플랫폼 추상화 리팩터링을 별도 작업으로 시작한다. 지금 `release/toss` 브랜치와 섞지 않는다.

## 부록: 이번에 읽은 문서 (확인일 2026-12-16)

- https://developers.tiktok.com/docs/en/migrate-from-html-to-native-runtime
- https://developers.tiktok.com/docs/en/mini-games-technical-overview
- https://developers.tiktok.com/docs/en/basic-information-specifications
- https://developers.tiktok.com/docs/en/submit-your-app-for-review
- https://developers.tiktok.com/docs/en/mini-games-sdk-overview
- https://developers.tiktok.com/docs/en/develop-your-mini-game
- https://developers.tiktok.com/docs/en/in-app-purchases
- https://developers.tiktok.com/docs/en/in-app-ads
- https://developers.tiktok.com/docs/en/monetization-overview
- https://developers.tiktok.com/docs/en/enable-monetization-features
- https://developers.tiktok.com/docs/en/manage-revenue-settlement
- https://developers.tiktok.com/docs/en/verify-your-business
- https://developers.tiktok.com/docs/en/build-mini-games-with-cocos
- https://developers.tiktok.com/docs/en/mini-games-integrate-your-web-game
- (참고용 검색 결과, 비공식) https://bigspy.com/blog/game-developers-guide-tiktok-mini-games — 결론에 쓰지 않음

한계: 문서 본문은 서브에이전트(WebFetch)가 요약한 내용을 바탕으로 정리했다. 원문 직접 대조는 하지 않았으므로 수치(용량, 날짜)는 착수 전에 한 번 더 확인할 것.
