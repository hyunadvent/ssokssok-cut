import { defineConfig, type Plugin } from "vite";
import aitDevtools from "@apps-in-toss/devtools/unplugin";

/**
 * 구글 플레이(Capacitor) 빌드: `vite build --mode play`.
 * `src/platform/sdk.ts`·`iap.ts`(토스 구현)를 가져오는 곳을 `sdk.play.ts`·`iap.play.ts`로 바꿔 묶는다.
 * 그래서 토스 번들에는 Capacitor 코드가, Play 번들에는 토스 SDK가 들어가지 않는다.
 */
function playPlatform(): Plugin {
  return {
    name: "ssokssok-play-platform",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || !/(^|\/)(sdk|iap)(\.ts)?$/.test(source)) return null;
      const r = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!r) return null;
      const m = /[\\/]src[\\/]platform[\\/](sdk|iap)\.ts$/.exec(r.id);
      if (!m) return null;
      // 플레이 구현 파일이 자기 짝(토스 구현)을 타입으로만 참조하는 것은 그대로 둔다
      if (/\.play\.ts$/.test(importer) && importer.replace(/\.play\.ts$/, ".ts") === r.id) return null;
      return r.id.replace(/\.ts$/, ".play.ts");
    },
  };
}

export default defineConfig(({ mode }) => {
  const play = mode === "play";
  return {
    // 플레이 빌드는 토스 devtools(목업 SDK)를 쓰지 않는다
    plugins: play ? [playPlatform()] : [aitDevtools.vite()],
    // 웹 버전(ssokssok-cut.weverystudio.com)과 토스 번들은 루트를 쓴다.
    // 옛 주소(GitHub Pages)만 하위 경로라, 닫을 때까지 pages.yml이 PAGES_BASE를 넘긴다.
    // 플레이 빌드는 앱 안(https://localhost/)에서 열리므로 루트를 쓴다.
    base: play ? "/" : (process.env.PAGES_BASE ?? "/"),
    // 5173은 다른 로컬 앱과 겹쳐서 고정 포트를 쓴다. 이미 쓰이면 다른 포트로 넘어가지 않고 실패한다.
    server: {
      port: 5280,
      strictPort: true,
    },
    build: {
      target: "es2020",
      chunkSizeWarningLimit: 1024,
      // 토스 빌드(ait build)는 dist를 쓰므로 플레이 빌드는 따로 둔다
      outDir: play ? "dist-play" : "dist",
    },
  };
});
