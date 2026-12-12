# 서버·백오피스 배포와 운영 준비

쏙쏙 새치기의 서버 저장(`server/`, Cloudflare Workers + D1)과 백오피스(`admin/`, Cloudflare Pages)를 배포하는 순서다. 구조와 검증 규칙은 [GDD.md의 서버 저장과 백오피스](GDD.md#서버-저장과-백오피스).

배포 전까지 게임은 지금처럼 기기 저장소로만 동작한다. 클라이언트는 빌드할 때 `VITE_API_BASE`가 있어야 서버에 붙는다.

## 직접 해야 할 일(요약)

| 순서 | 할 일 | 어디서 |
| --- | --- | --- |
| 1 | Cloudflare 계정 만들기·로그인(`npx wrangler login`) | 터미널 |
| 2 | D1 데이터베이스 만들기, `database_id`를 `server/wrangler.jsonc`에 넣기 | 터미널 |
| 3 | mTLS 인증서 발급(앱인토스 콘솔 > 개발 > mTLS 인증서) | 앱인토스 콘솔 |
| 4 | 인증서를 Cloudflare에 올리고 `certificate_id`를 `server/wrangler.jsonc`에 넣기 | 터미널 |
| 5 | Cloudflare Access(Zero Trust) 팀 만들기, 백오피스 애플리케이션·정책 만들기 | Cloudflare 대시보드 |
| 6 | Access 팀 도메인·AUD 태그·관리자 이메일을 `server/wrangler.jsonc`에 넣기 | 파일 |
| 7 | 인앱 상품 SKU를 콘솔 값으로 바꾸기(`src/state/model.ts`의 `IAP_SKUS`), 정가 넣기(`server/src/prices.ts`) | 파일 |
| 8 | 프로모션 코드 넣기(`src/platform/sdk.ts`의 `PROMOTIONS`) | 파일 |
| 9 | 서버 배포 → 주소로 클라이언트 다시 빌드 → 백오피스 배포 | 터미널 |

Claude Code에서는 로그인처럼 대화형인 명령을 `! npx wrangler login`처럼 앞에 `!`를 붙여 직접 실행한다. 인증서·키 파일 내용은 대화·커밋·로그에 넣지 않는다.

## 1. 로그인

```powershell
cd server
npx wrangler whoami
```

로그인돼 있지 않으면 `npx wrangler login`을 직접 실행한다.

## 2. D1 데이터베이스

```powershell
cd server
npx wrangler d1 create ssokssok-cut
```

출력의 `database_id`를 `server/wrangler.jsonc` 최상위 `d1_databases`의 `database_id`(지금은 0으로 채운 자리표시)에 넣는다. 그다음 스키마를 올린다.

```powershell
npm --prefix server run db:migrate:remote
```

## 3~4. mTLS 인증서

1. 앱인토스 콘솔에서 워크스페이스와 미니앱을 고르고 **개발 > mTLS 인증서 > + 발급받기**. 이름은 영문·숫자로(공백·한글·특수문자 불가). `mTLS_인증서_<발급일>.zip`이 내려받아진다(`<이름>_public.crt`, `<이름>_private.key`).
2. zip은 프로젝트 밖 임시 폴더에 풀고, Cloudflare에 올린다.

   ```powershell
   npx wrangler mtls-certificate upload --cert <crt 경로> --key <key 경로> --name ssokssok-cut-toss
   ```

3. 출력의 certificate ID를 `server/wrangler.jsonc`의 `mtls_certificates`(`TOSS_MTLS`)에 넣는다.
4. 올린 뒤 임시 폴더의 키 사본은 지운다. 원본 zip은 안전한 곳에 보관하고 저장소에 올리지 않는다. 만료 전에 새로 발급해 같은 방법으로 바꾼다.

서버는 파트너 API를 반드시 `env.TOSS_MTLS.fetch`로 부른다. 도달 확인은 배포 뒤 앱에서 로그인이 되는지로 본다(교환 실패면 Workers 로그에 `[toss] fail ... anon-key/exchange`가 남는다. HTTP 520이면 인증서가 실리지 않은 호출이다).

## 5~6. 백오피스 관리자 인증(Cloudflare Access)

백오피스는 공개 접근을 막아야 한다. 두 겹으로 막는다.

- **Pages 앞단:** Cloudflare 대시보드 > Zero Trust > Access > Applications > Add an application > Self-hosted. 도메인에 백오피스 주소(예: `ssokssok-cut-admin.pages.dev`, 미리보기 주소를 쓰면 `*.ssokssok-cut-admin.pages.dev`도)를 넣고, 정책은 관리자 이메일만 허용(Allow, Emails)으로 만든다.
- **Worker 검증:** 같은 애플리케이션의 **AUD 태그**와 팀 도메인(`https://<팀 이름>.cloudflareaccess.com`)을 `server/wrangler.jsonc`의 `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`에 넣고, `ADMIN_EMAILS`에 관리자 이메일을 쉼표로 넣는다. Worker는 `Cf-Access-Jwt-Assertion`을 팀 공개키로 검증하고 AUD·발급자·만료·이메일을 본다. 값이 비어 있으면 관리 API를 모두 거부한다.

관리 API(`/admin/*`)는 Worker 주소로도 열려 있지만 Access JWT 없이는 401이다. 백오피스 화면은 같은 출처의 Pages Function(`admin/functions/api/[[path]].ts`)이 서비스 바인딩으로 Worker를 부른다.

## 7~8. 콘솔 값

- `src/state/model.ts`의 `IAP_SKUS` 키를 콘솔에 등록한 SKU로 바꾼다. 서버도 이 표로 지급하므로 바꾼 뒤 서버도 다시 배포한다.
- `server/src/prices.ts`에 SKU별 판매가(원)를 넣으면 통계에 매출이 나온다. 없으면 "정가 미설정"으로 건수만 센다.
- 공유 리워드 1회 보상이 100코인을 넘으면 `src/state/model.ts`의 `VIRAL_MAX_PER_SEND`를 같이 올린다.

## 9. 배포 순서

클라이언트는 서버 주소를 빌드에 넣으므로 서버를 먼저 배포한다.

```powershell
npm --prefix server run deploy
```

출력의 `https://ssokssok-cut-api.<계정>.workers.dev`를 클라이언트 빌드에 넣는다. 루트에 `.env.production`(또는 `.env.production.local`)을 만들고 다음 한 줄을 적은 뒤 다시 빌드한다.

```
VITE_API_BASE=https://ssokssok-cut-api.<계정>.workers.dev
```

```powershell
npm run build
```

그다음 백오피스를 배포한다(처음이면 Pages 프로젝트가 만들어진다).

```powershell
npm --prefix admin run build
```

```powershell
npm --prefix admin run deploy
```

배포 뒤 확인할 것:

- CORS: `server/wrangler.jsonc`의 `ALLOWED_ORIGINS`가 `https://ssokssok-cut.apps.tossmini.com`, `https://ssokssok-cut.private-apps.tossmini.com`인지(SDK 3.1.0 이상 기준, 앱 이름이 바뀌면 같이 바꾼다). localhost는 `env.dev`에만 있다.
- 콘솔 QR로 폰에서 열어 로그인·저장이 되는지, 백오피스 사용자 목록에 보이는지.
- Access 로그인 없이 백오피스 주소를 열면 막히는지.

## 로컬 개발·확인

서버 코드에는 로그인 우회 분기가 없다. 로컬에서는 `server/dev/fake-toss.ts` 가짜 워커가 파트너 API(익명 키 교환, 주문 상태)와 Access 공개키·개발용 토큰을 대신하고, `env.dev`의 서비스 바인딩이 그쪽으로 보낸다. `env.dev`는 배포되지 않는다.

```powershell
npm --prefix server run db:migrate:local
```

```powershell
npm --prefix server run dev:fake
```

```powershell
npm --prefix server run dev
```

- 게임: `npm run dev:sync`(포트 5281, `.env.localsync`로 로컬 서버에 붙는다). devtools mock의 인증 코드는 항상 같은 개발 사용자로 교환된다.
- 백오피스: `npm --prefix admin run dev`(포트 5290). 개발 서버 프록시가 가짜 Access 토큰을 붙인다.
- 서버 통합 테스트: `npm --prefix server test`(인증 코드 교환 성공·실패 봉투, 이전, 작업 검증, 결제 확인, CORS, Access 검증, 백오피스 API).

## 운영 메모

- 서버가 거절한 작업은 백오피스 사용자 상세의 "서버가 거절한 작업"과 이상 징후 수로 보인다. 타당성 실패가 반복되면 차단을 검토한다.
- 환불된 결제는 자동으로 회수하지 않는다. 결제·포인트 화면에서 해당 주문의 "지급 회수"를 누르면 해금이 빠지고 같은 주문으로 다시 지급되지 않는다.
- 같은 비소모품의 서로 다른 주문이 한 사용자에게 두 번 지급되면 중복 의심에 뜬다(해금은 한 번만 반영된다).
- 기기 데이터 이전은 사용자당 한 번이다. 이전 때 기기에 있던 해금은 검증 없이 인정된다(코인·아이템·점수는 상한으로 자른다).
