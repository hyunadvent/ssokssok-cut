# Microsoft Store 등록 체크리스트 (게임 등급분류용)

앱인토스에 게임으로 출시하려면 게임 등급분류가 필요하다. 쏙쏙 새치기는 웹 버전을 Microsoft Store에 출시해 IARC 자체등급분류를 받고, 그 스토어 링크를 앱인토스 콘솔에 등록한다.

근거: 앱인토스 개발자센터 '미니앱 등록하기 > 스토어에서 출시 심사를 받았다면' 절. 오픈마켓(앱스토어·구글 플레이·원스토어·Microsoft Store) 등급을 인정하고, 원스토어 'AI 게임' 메뉴 등급은 받지 않는다.

## 0. 이미 준비된 것 (이 저장소)

- 웹 버전 주소: https://hyunadvent.github.io/ssokssok-cut/ (main에 푸시하면 GitHub Pages로 자동 배포)
- 웹앱 설정: `public/manifest.webmanifest`
  - 이름, 설명, 세로 화면, 테마 색 `#ffd13e`
  - 아이콘 192·512·maskable 512 (`public/icons/`, `assets/logo.png`에서 생성)
  - 스크린샷 4장 (`public/screenshots/`)
- 서비스 워커: `public/sw.js`
  - 네트워크를 먼저 쓰고, 끊겼을 때만 캐시를 쓴다.
  - `github.io`에서만 등록하므로 토스 앱 번들에는 영향이 없다.
- 웹 버전에서는 토스 SDK(인앱 결제·광고·공유)가 동작하지 않는다. 지원 여부를 확인해 감추므로 게임은 그대로 플레이된다.

## 1. Microsoft 개발자 계정

1. Partner Center(https://partner.microsoft.com/dashboard)에서 개발자 계정을 만든다. 개인 또는 회사 중 하나로 만든다.
2. 앱인토스 콘솔의 '등록자명'에는 스토어에 표시되는 게시자 이름을 그대로 넣어야 한다. 처음부터 원하는 이름으로 만든다.

## 2. 앱 이름 예약과 패키지 만들기

1. Partner Center > 앱 및 게임 > 새 제품 > **MSIX 또는 PWA 앱**을 고르고, 이름 '쏙쏙 새치기'를 예약한다.
2. PWABuilder(https://www.pwabuilder.com)에 웹 버전 주소를 넣고 점검 결과를 본다.
3. **Windows** 패키지를 만든다.
   - Partner Center '제품 ID' 화면의 패키지 ID, 게시자 ID, 게시자 표시 이름을 그대로 넣는다.
   - 받은 `.msixbundle`(과 `.classic.appxbundle`)을 보관한다.

### 예약한 제품 ID (2026-12-13, 개인 개발자 계정)

| 항목 | 값 |
|---|---|
| 앱 이름 | 쏙쏙 새치기 |
| Package/Identity/Name (패키지 ID) | `wevery.11838352942EC` |
| Package/Identity/Publisher (게시자 ID) | `CN=31D1A2A1-CBED-473A-9A1A-1C5289D58959` |
| PublisherDisplayName (게시자 표시 이름) | `wevery` (앱인토스 콘솔 '제작자 이름'과 같다) |
| Package Family Name | `wevery.11838352942EC_558s6jc6h68ep` |
| Store ID | `9P3GT9SJJDFV` |
| 스토어 링크 | https://apps.microsoft.com/detail/9P3GT9SJJDFV (출시 후 열린다) |

PWABuilder Windows 패키지 입력값:
- Package ID: `wevery.11838352942EC`
- Publisher display name: `wevery`
- Publisher ID: `CN=31D1A2A1-CBED-473A-9A1A-1C5289D58959`
- App name: `쏙쏙 새치기`, Language: `ko`
- App version `1.0.1`, Classic package version `1.0.0` (클래식 버전이 앱 버전보다 낮아야 한다)

## 3. 제출 항목 (Partner Center)

| 항목 | 넣을 것 |
|---|---|
| 가격 및 가용성 | 무료. 시장은 대한민국을 포함한다. |
| 속성 | 범주: 게임 > 가족 및 아동 또는 캐주얼 계열. 개인정보처리방침 URL: https://hyunadvent.github.io/ssokssok-cut/privacy.html (`public/privacy.html`) |
| 연령 등급 | IARC 설문에 답한다(아래 4절). |
| 패키지 | 2절에서 받은 패키지를 올린다. |
| 스토어 목록(한국어) | 설명, 스크린샷(`public/screenshots/`), 로고(`assets/logo.png`)를 넣는다. |

## 4. IARC 설문 답변 기준

- 게임 종류: 캐주얼 게임
- 폭력: 사람을 다치게 하는 표현이 없다. 질주 모드에서 줄 선 사람이 만화처럼 튕겨 나가는 연출만 있다. 피와 사망 표현은 없다.
- 선정성, 언어, 약물, 공포, 범죄: 없음
- 도박·사행성: 없음. 확률형 아이템이 없다.
- 사용자 간 소통·위치 공유: 없음. 랭킹 점수만 보인다.
- 앱 안 구매: 웹 버전에는 결제가 없다. 다만 토스 버전에는 인앱 결제(캐릭터·테마 해금, 광고 제거)가 있다. 같은 게임으로 본다면 '있음'으로 답하는 쪽이 안전하다.

예상 등급은 전체이용가지만, 최종 등급은 설문 결과로 정해진다.

## 5. 출시 후 앱인토스 콘솔 입력

1. 스토어 출시 페이지 링크를 복사한다(https://apps.microsoft.com/detail/...).
2. 게임물관리위원회 '자체등급분류 게임물 조회'에서 게임을 찾는다. 등급분류번호, 등급분류일자, 이용등급, 내용정보를 확인한다.
3. 앱인토스 콘솔 '앱 정보 > 게임 등급분류'에서 '스토어 링크'를 고르고 아래 항목을 입력한다. 콘솔 MCP로는 입력할 수 없으니 콘솔 웹에서 한다.
   - 기본 정보: 사업자라면 사업자등록증 정보, 개인이라면 본인 정보
   - 등록자명: 스토어의 게시자 이름
   - 자체등급분류사업자명: Microsoft
   - 등급분류일자, 등급분류번호, 이용등급, 내용정보: 위원회 조회 결과와 똑같이
   - 대표자 인감 또는 사인 이미지
   - 플레이 화면: 스토어 버전 2장, 토스 버전 2장. 편집하지 않은 원본으로 넣는다.

## 주의

- 토스 미니앱 안에서 Microsoft Store 링크나 앱 설치를 유도하지 않는다. 앱인토스 서비스 오픈 정책에서 금지한다.
- 스토어 버전과 토스 버전은 같은 게임이어야 한다. 웹 버전은 main 코드로 자동 배포되므로 따로 관리할 필요가 없다.
