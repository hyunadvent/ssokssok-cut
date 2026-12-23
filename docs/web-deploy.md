# 웹 버전 배포 (Cloudflare Pages)

- 주소: https://ssokssok-cut.weverystudio.com/ (회사 도메인의 하위 주소)
- 개인정보처리방침: https://ssokssok-cut.weverystudio.com/privacy (`/privacy.html`로 열어도 여기로 넘어간다)
- main에 푸시하면 `.github/workflows/deploy.yml`이 빌드한 `dist`를 Cloudflare Pages의 `ssokssok-cut` 프로젝트에 올린다.
- 웹 버전은 서버에 붙지 않는다(`VITE_API_BASE` 없음). 그래서 서버 `ALLOWED_ORIGINS`에 이 주소를 넣지 않는다. 나중에 웹에서도 서버를 쓰면 `https://ssokssok-cut.weverystudio.com`을 더한다.

## 1. 처음 한 번 할 일

deploy.yml을 main에 올리기 전에 1~3을 끝낸다. 없으면 배포가 실패한다.

1. Cloudflare Pages 프로젝트 `ssokssok-cut`을 만든다(production branch는 `main`).
   `npx wrangler@4 pages project create ssokssok-cut --production-branch=main`
   끝에 나오는 `*.pages.dev` 주소를 적어 둔다. 이름이 이미 쓰이면 뒤에 글자가 붙는다.
2. Cloudflare → My Profile → API Tokens에서 **Cloudflare Pages: Edit** 권한만 있는 토큰을 만든다.
3. 저장소 Settings → Secrets and variables → Actions → Secrets에 `CLOUDFLARE_API_TOKEN`과 `CLOUDFLARE_ACCOUNT_ID`를 넣는다.
4. Cloudflare → Workers & Pages → `ssokssok-cut` → Custom domains에 `ssokssok-cut.weverystudio.com`을 넣고 **My DNS provider** 방식을 고른다. DNS보다 먼저 한다(순서가 바뀌면 522 오류가 날 수 있다).
5. 가비아 DNS에 `CNAME ssokssok-cut → <1에서 적은 주소>.`를 더한다. 인증서는 Cloudflare가 만든다.

## 2. 주소를 바꿀 곳

| 곳 | 바꿀 값 |
|---|---|
| Microsoft Partner Center | 개인정보처리방침 URL. 새 주소로 PWABuilder 패키지를 다시 만들어(버전은 1.0.1보다 높게) 업데이트 제출 |
| Google Play Console | 개인정보처리방침 URL, 데이터 삭제 URL(`/privacy#delete`) |
| 앱인토스 콘솔 | 옛 주소를 넣은 칸이 있으면 새 주소로. 공유 그림 주소는 다음 토스 번들부터 바뀐다 |

## 3. 옛 주소(GitHub Pages)를 닫는 순서

1. 새 주소에서 게임, `/privacy`, `/og-image.jpg`가 열리는지 확인한다. 그동안 옛 주소도 `pages.yml`로 계속 배포한다.
2. 2절의 콘솔 주소를 모두 바꾼다.
3. 새 공유 그림 주소가 든 토스 번들을 출시한다. 이미 출시한 번들은 옛 주소의 `og-image.jpg`를 받는다.
4. 새 주소로 만든 Microsoft Store 업데이트가 게시되고 이용자가 받을 시간을 둔다.
5. 옛 주소를 새 주소로 넘기는 안내 페이지로 바꾸고(`og-image.jpg`와 처리방침은 남긴다) 한동안 둔다.
6. 마지막에 `pages.yml`을 지우고 GitHub Pages를 끈다. 저장소를 비공개로 바꾸면 무료 요금제에서는 GitHub Pages도 함께 꺼지므로 이때 이후에 한다.

웹 진행 데이터(코인·캐릭터·기록·설정)는 브라우저가 주소별로 저장하므로 새 주소로 이어지지 않는다.
