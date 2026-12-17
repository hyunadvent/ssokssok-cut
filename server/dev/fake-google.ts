/**
 * 테스트 전용 가짜 Google API. 배포하지 않는다.
 * 서버 코드(google.ts)의 교환·조회 코드가 그대로 돌고, 응답만 흉내 낸다.
 *
 * Play 게임즈 서버 인증 코드: play:<플레이어>:<임의>  → 플레이어 ID <플레이어>(한 번만 쓸 수 있음)
 *                            그 밖 / 재사용         → 400 invalid_grant
 * 구매 토큰: ptok.<상태>.<구매자 표시 또는 none>.<임의>
 *   상태 ok(0 구매 완료) | cancel(1) | pending(2) | missing(404) | upstream(500)
 */
const used = new Set<string>();

function claims(jwt: string) {
  try {
    const p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p)) as { iss?: string; scope?: string };
  } catch {
    return null;
  }
}

export default {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.hostname === "oauth2.googleapis.com" && url.pathname === "/token" && req.method === "POST") {
      const f = new URLSearchParams(await req.text());
      if (f.get("grant_type") === "authorization_code") {
        const code = f.get("code") ?? "";
        const m = /^play:([\w-]+):[\w-]+$/.exec(code);
        if (!m || used.has(code) || !f.get("client_id") || !f.get("client_secret")) return Response.json({ error: "invalid_grant" }, { status: 400 });
        used.add(code);
        return Response.json({ access_token: `gat-${m[1]}`, expires_in: 3600, token_type: "Bearer" });
      }
      if (f.get("grant_type") === "urn:ietf:params:oauth:grant-type:jwt-bearer") {
        const c = claims(f.get("assertion") ?? "");
        if (!c?.iss || c.scope !== "https://www.googleapis.com/auth/androidpublisher") return Response.json({ error: "invalid_grant" }, { status: 400 });
        return Response.json({ access_token: "svc-token", expires_in: 3600, token_type: "Bearer" });
      }
      return Response.json({ error: "unsupported_grant_type" }, { status: 400 });
    }
    if (url.hostname === "games.googleapis.com" && url.pathname === "/games/v1/players/me") {
      const m = /^Bearer gat-([\w-]+)$/.exec(req.headers.get("Authorization") ?? "");
      if (!m) return Response.json({ error: { code: 401 } }, { status: 401 });
      return Response.json({ kind: "games#player", playerId: `g${m[1]}`, displayName: m[1] });
    }
    const pm = /^\/androidpublisher\/v3\/applications\/([^/]+)\/purchases\/products\/([^/]+)\/tokens\/([^/]+)$/.exec(url.pathname);
    if (url.hostname === "androidpublisher.googleapis.com" && pm) {
      if (req.headers.get("Authorization") !== "Bearer svc-token") return Response.json({ error: { code: 401 } }, { status: 401 });
      const token = decodeURIComponent(pm[3]);
      const m = /^ptok\.(\w+)\.(\w+)\.\w+$/.exec(token);
      if (!m || m[1] === "missing") return Response.json({ error: { code: 404 } }, { status: 404 });
      if (m[1] === "upstream") return Response.json({ error: { code: 500 } }, { status: 500 });
      const state = { ok: 0, cancel: 1, pending: 2 }[m[1]] ?? 1;
      return Response.json({
        kind: "androidpublisher#productPurchase",
        purchaseState: state,
        acknowledgementState: 1,
        orderId: `GPA.${m[3]}`,
        ...(m[2] !== "none" ? { obfuscatedExternalAccountId: m[2] } : {}),
      });
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  },
};
