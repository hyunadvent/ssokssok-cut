import { defineConfig } from "vite";
import aitDevtools from "@apps-in-toss/devtools/unplugin";

export default defineConfig({
  plugins: [aitDevtools.vite()],
  // GitHub Pages(https://<owner>.github.io/ssokssok-cut/)는 하위 경로라 배포 워크플로가 PAGES_BASE를 넘긴다.
  base: process.env.PAGES_BASE ?? "/",
  // 5173은 다른 로컬 앱과 겹쳐서 고정 포트를 쓴다. 이미 쓰이면 다른 포트로 넘어가지 않고 실패한다.
  server: {
    port: 5280,
    strictPort: true,
  },
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 1024,
  },
});
