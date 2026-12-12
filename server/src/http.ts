import type { Env } from "./env";

/** 허용 origin 목록(정확히 일치하는 것만). '*'는 쓰지 않는다 */
function allowedOrigin(req: Request, env: Env): string | null {
  const origin = req.headers.get("Origin");
  if (!origin) return null;
  const list = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.includes(origin) ? origin : null;
}

export function corsHeaders(req: Request, env: Env): Record<string, string> {
  const o = allowedOrigin(req, env);
  if (!o) return {};
  return {
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function preflight(req: Request, env: Env) {
  const h = corsHeaders(req, env);
  return new Response(null, { status: h["Access-Control-Allow-Origin"] ? 204 : 403, headers: h });
}

/** 게임 API 응답(CORS 포함) */
export function json(req: Request, env: Env, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(req, env) },
  });
}

/** 백오피스 응답(CORS 없음: 같은 출처의 Pages Function을 거쳐서만 부른다) */
export function adminJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
