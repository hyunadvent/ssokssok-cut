# 구글 플레이 버전 빌드와 설정

쏙쏙 새치기 Android 앱(Capacitor)을 빌드하고, 콘솔에서 받은 값을 넣는 방법이다. 방식을 고른 이유와 출시 일정은 `docs/google-play-plan.md`에 있다.

## 구조

| 위치 | 내용 |
|---|---|
| `src/platform/sdk.ts`, `iap.ts` | 토스 구현(그대로) |
| `src/platform/sdk.play.ts`, `iap.play.ts` | 플레이 구현. 공개 이름·형태가 토스 구현과 같다 |
| `src/platform/contract.check.ts` | 두 구현의 형태가 같은지 `tsc`가 확인한다(한쪽만 바꾸면 빌드 실패) |
| `src/platform/play.config.ts` | 광고 단위 ID, 리더보드 ID, 서버 클라이언트 ID, 스토어 주소 |
| `vite.config.ts` | `--mode play`이면 `sdk.ts`·`iap.ts`를 가져오는 곳을 `.play.ts`로 바꿔 묶는다. 결과는 `dist-play/` |
| `capacitor.config.ts` | 패키지 이름 `com.wevery.ssokssokcut`, 웹 번들 위치, 시스템 바(Safe Area) 설정 |
| `android/` | Android 프로젝트. 앱 안 플러그인 `PlayGamesPlugin.java`(로그인·서버 인증 코드·리더보드), `PlayBillingPlugin.java`(Play 결제) |
| `android/app/src/main/res/values/play_ids.xml` | AdMob 앱 ID, Play 게임즈 프로젝트 ID |
| `server/src/google.ts` | Play 게임즈 인증 코드 교환, Play 구매 조회 |
| `assets/google-play/` | 스토어 등록용 이미지 |

토스 번들(`npm run build`)에는 Capacitor 코드가 들어가지 않고, 플레이 번들에는 토스 SDK가 들어가지 않는다.

### 토스 버전과 다른 점

| 기능 | 플레이 버전 |
|---|---|
| 광고 | AdMob 보상형 3종(이어하기, 애교부리기, 코인 2배). 광고 단위 ID가 비어 있거나 개발 서버면 Google 테스트 광고 |
| 저장 | `@capacitor/preferences` + `localStorage` |
| 서버 로그인 | Play 게임즈 서버 인증 코드 → 서버 `POST /v1/auth/play`가 Google과 교환해 플레이어 ID 확인. 서버에는 `users.anon_key = "gpgs:<플레이어 ID>"`로 저장 |
| 리더보드 | Play 게임즈 리더보드(새치기한 사람 수). 열지 못하면 '열 수 없어요' 안내 |
| 결제 | Play 결제(비소모품 9종, SKU는 `IAP_SKUS`와 같다). 기기에 지급·저장 → 구매 확인(acknowledge) → 서버가 Google Play Developer API로 구매 토큰을 조회해 확정 |
| 공유 | 기기 공유 시트 + 스토어 주소. 이미지는 공유 시트로 넘긴다(갤러리 저장은 사용자가 고른다) |
| 뒤로가기·종료 | `@capacitor/app`의 `backButton`, `App.exitApp()` |
| 햅틱 | `@capacitor/haptics` |
| 화면 방향 | `AndroidManifest.xml`에서 세로 고정 |
| 분석, 공유 리워드, 토스 포인트 | 쓰지 않는다 |
| 오늘의 줄 날짜 | 기기 시각 |

## 필요한 도구

- Node.js 18 이상(지금 24)
- Android SDK(`%LOCALAPPDATA%\Android\Sdk`, platforms `android-36`)
- JDK 21: Android Studio에 들어 있는 것을 쓴다(`C:\Program Files\Android\Android Studio\jbr`). 시스템 JDK 17로는 빌드되지 않는다.
- `android/local.properties`에 SDK 경로(`sdk.dir=...`). 저장소에 올리지 않는 파일이다. Android Studio로 `android/`를 한 번 열면 자동으로 만들어진다.

## 빌드

```powershell
npm run build:play
```

웹 번들을 만들고 `android/`에 복사한다(`tsc` → `vite build --mode play` → `cap sync android`).

디버그 APK(에뮬레이터·실기기 설치용):

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"; npm run android:debug
```

결과: `android/app/build/outputs/apk/debug/app-debug.apk`

### 플레이 콘솔에 올릴 AAB

업로드 키로 서명한다. 키 파일과 비밀번호는 저장소 밖에 두고, 아래 환경변수로만 넘긴다(대화·파일·커밋에 넣지 않는다).

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:SSOKSSOK_UPLOAD_KEYSTORE = "D:\keys\ssokssok-upload.jks"
$env:SSOKSSOK_UPLOAD_KEY_ALIAS = "upload"
$env:SSOKSSOK_UPLOAD_STORE_PASSWORD = Read-Host "store password"
$env:SSOKSSOK_UPLOAD_KEY_PASSWORD = Read-Host "key password"
npm run android:bundle
```

결과: `android/app/build/outputs/bundle/release/app-release.aab`

- 업로드 키 만들기(처음 한 번, 사용자가 직접): `keytool -genkeypair -v -keystore D:\keys\ssokssok-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
- 앱 서명 키는 'Play 앱 서명'에 맡긴다(콘솔 기본값). 업로드 키를 잃어버리면 콘솔에서 재설정을 요청할 수 있다.
- 올릴 때마다 `android/app/build.gradle`의 `versionCode`를 1씩 올린다. `versionName`은 사용자에게 보이는 버전이다.

## 콘솔 값 넣기

모두 공개돼도 되는 ID다. 비밀값은 서버 secret으로만 넣는다.

| 값 | 받는 곳 | 넣는 곳 |
|---|---|---|
| AdMob 앱 ID `ca-app-pub-…~…` | AdMob > 앱 | `android/app/src/main/res/values/play_ids.xml`의 `admob_app_id`(지금은 Google 테스트 앱 ID) |
| 보상형 광고 단위 3개 `ca-app-pub-…/…` | AdMob > 광고 단위 | `src/platform/play.config.ts`의 `admob` |
| Play 게임즈 프로젝트 ID(숫자) | 플레이 콘솔 > Play 게임즈 서비스 > 설정 및 관리 > 구성 | `play_ids.xml`의 `game_services_project_id`(지금 `0` = 끔) |
| 리더보드 ID | 플레이 콘솔 > Play 게임즈 서비스 > 리더보드 | `play.config.ts`의 `leaderboardId` |
| OAuth 웹 클라이언트 ID | Google Cloud > 사용자 인증 정보(Play 게임즈 서비스 '게임 서버' 사용자 인증 정보) | `play.config.ts`의 `serverClientId`, 서버 `GOOGLE_OAUTH_CLIENT_ID` |
| 패키지 이름 | 정한 값 | `capacitor.config.ts`의 `appId`, `android/app/build.gradle`의 `applicationId`·`namespace`, Java 패키지, `play.config.ts`의 `storeUrl`, 서버 `PLAY_PACKAGE_NAME` |

Play 게임즈 서비스 설정 때 'Android' 사용자 인증 정보에는 패키지 이름과 **앱 서명 키의 SHA-1**(플레이 콘솔 > 앱 무결성)을 넣는다. 디버그 APK로 시험하려면 디버그 키 SHA-1도 따로 등록한다.

## 서버 설정

`server/wrangler.jsonc`(배포 설정)는 이 브랜치에서 고치지 않았다. 배포 전에 직접 넣는다.

1. `ALLOWED_ORIGINS`에 `https://localhost`를 더한다(앱 안 웹 화면의 origin). Origin은 인증 수단이 아니고, 보안은 세션 토큰과 서버 확인이 맡는다.
2. `vars`에 `PLAY_PACKAGE_NAME`(예: `com.wevery.ssokssokcut`)과 `GOOGLE_OAUTH_CLIENT_ID`를 넣는다.
3. 비밀값은 직접 입력한다.

   ```powershell
   cd server
   npx wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET
   npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_KEY
   ```

   - `GOOGLE_OAUTH_CLIENT_SECRET`: 위 OAuth 웹 클라이언트의 비밀
   - `GOOGLE_SERVICE_ACCOUNT_KEY`: 서비스 계정 JSON 키 파일 내용 전체. Google Cloud에서 서비스 계정을 만들고 'Google Play Android Developer API'를 켠 뒤, 플레이 콘솔 > 사용자 및 권한에서 그 계정을 초대해 '재무 데이터, 주문, 취소 설문조사 응답 보기' 권한을 준다. 키 파일은 입력한 뒤 지운다.
4. `npm --prefix server test`로 확인하고 배포한다.

`GOOGLE_OAUTH_CLIENT_ID`·`SECRET`이 없으면 `/v1/auth/play`는 503을 돌려주고, 앱은 기기 저장소만 쓴다.

클라이언트가 서버에 붙으려면 플레이 빌드에도 `VITE_API_BASE`가 있어야 한다(토스 빌드와 같은 방식, 예: `.env.play.local`에 `VITE_API_BASE=https://ssokssok-cut-api.hyunadvent.workers.dev`).

## 아직 확인하지 못한 것

- 실기기에서 AdMob 실제 광고, Play 게임즈 로그인, Play 결제(라이선스 테스터 계정 필요). 비공개 테스트 트랙에 올린 뒤 확인한다.
- Play 결제 흐름에서 결제 대기(편의점 결제 등) 구매는 다음 실행 때 지급된다. 앱이 켜져 있는 동안 완료돼도 바로 지급되지 않는다.
- 광고 단위 3개는 각각 따로 미리 불러온다. AdMob 정책상 보상형 광고 단위를 여러 개 동시에 불러와도 된다.
