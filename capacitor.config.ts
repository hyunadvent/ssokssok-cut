import type { CapacitorConfig } from "@capacitor/cli";

/**
 * 구글 플레이(Android) 앱 설정. 웹 번들은 `npm run build:play`가 dist-play에 만든다.
 * appId(패키지 이름)는 플레이 콘솔에 올린 뒤에는 바꿀 수 없다.
 */
const config: CapacitorConfig = {
  appId: "com.wevery.ssokssokcut",
  appName: "쏙쏙 새치기",
  webDir: "dist-play",
  android: {
    // 앱 안 웹 화면의 origin은 https://localhost가 된다(서버 CORS 허용 목록에 넣는다)
    // 크롬 원격 디버깅(chrome://inspect)은 기본값대로 디버그 빌드에서만 켜진다
  },
  plugins: {
    SystemBars: {
      // 전체 화면(edge-to-edge)에서 CSS env(safe-area-inset-*)가 올바른 값을 갖게 한다(index.html은 viewport-fit=cover)
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
    },
  },
};

export default config;
