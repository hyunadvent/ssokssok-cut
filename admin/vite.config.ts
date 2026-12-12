import { defineConfig } from "vite";

/**
 * 로컬 개발: /api/* 를 로컬 게임 서버(wrangler dev, :8787)의 /admin/* 로 넘긴다.
 * 배포에서는 Cloudflare Access가 붙이는 Cf-Access-Jwt-Assertion을 로컬에서는 가짜 워커(:8790)가 발급한 개발용 토큰으로 대신한다.
 * 이 프록시는 개발 서버에만 있고 빌드 결과에는 들어가지 않는다.
 */
const API = process.env.ADMIN_API ?? "http://127.0.0.1:8787";
const FAKE = process.env.ADMIN_FAKE_ACCESS ?? "http://127.0.0.1:8790";

let devToken: { value: string; at: number } | null = null;
async function token() {
  if (devToken && Date.now() - devToken.at < 3600_000) return devToken.value;
  const res = await fetch(`${FAKE}/dev/access-token`);
  if (!res.ok) throw new Error(`가짜 Access 토큰을 받지 못했어요(${res.status})`);
  devToken = { value: await res.text(), at: Date.now() };
  return devToken.value;
}

export default defineConfig({
  server: {
    port: 5290,
    strictPort: true,
    fs: { allow: [".."] },
    proxy: {
      "/api": {
        target: API,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, "/admin"),
        configure: (proxy) => {
          proxy.on("proxyReq", (req) => {
            if (devToken) req.setHeader("Cf-Access-Jwt-Assertion", devToken.value);
          });
        },
        bypass: async () => {
          // 요청마다 토큰을 미리 받아 둔다(만료 전 재사용)
          try {
            await token();
          } catch (e) {
            console.warn(String(e));
          }
          return undefined;
        },
      },
    },
  },
  build: { target: "es2022" },
});
