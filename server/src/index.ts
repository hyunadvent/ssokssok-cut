import { verifyAccess } from "./access";
import { handleAdmin } from "./admin";
import type { Env } from "./env";
import { authUser, handleAuth, handleMigrate, handlePlayAuth, handleProfile, handleSync } from "./game";
import { adminJson, json, preflight } from "./http";
import { forClient, latestTuning } from "./tuning";
import { now } from "./env";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      // 백오피스: Cloudflare Access JWT가 있어야 한다
      if (path.startsWith("/admin/")) {
        const admin = await verifyAccess(req, env);
        if (!admin) return adminJson({ error: "unauthorized" }, 401);
        return await handleAdmin(req, env, admin, path.slice("/admin".length), url);
      }

      if (req.method === "OPTIONS") return preflight(req, env);
      if (path === "/health") return json(req, env, { ok: true });
      if (path === "/v1/auth" && req.method === "POST") return await handleAuth(req, env);
      if (path === "/v1/auth/play" && req.method === "POST") return await handlePlayAuth(req, env);
      // 원격 설정(난이도): 로그인 없이 받는다(사용자 정보가 없는 공통 값)
      if (path === "/v1/tuning" && req.method === "GET") return json(req, env, forClient(await latestTuning(env, now()), url.searchParams.get("k")));

      if (path.startsWith("/v1/")) {
        const u = await authUser(req, env);
        if (u === "banned") return json(req, env, { error: "banned" }, 403);
        if (!u) return json(req, env, { error: "unauthorized" }, 401);
        if (path === "/v1/profile" && req.method === "GET") return await handleProfile(req, env, u);
        if (path === "/v1/migrate" && req.method === "POST") return await handleMigrate(req, env, u);
        if (path === "/v1/sync" && req.method === "POST") return await handleSync(req, env, u);
      }
      return json(req, env, { error: "not_found" }, 404);
    } catch (e) {
      console.error("[server]", path, e instanceof Error ? e.stack : String(e));
      return path.startsWith("/admin/") ? adminJson({ error: "server" }, 500) : json(req, env, { error: "server" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
