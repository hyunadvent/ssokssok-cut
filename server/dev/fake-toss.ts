/**
 * 로컬 전용 가짜 워커. 배포하지 않는다.
 * - 앱인토스 파트너 API(익명 키 교환, 인앱 주문 상태)를 문서의 응답 봉투 모양으로 흉내 낸다.
 * - Cloudflare Access 공개키(/cdn-cgi/access/certs)와 개발용 토큰(/dev/access-token)을 준다.
 * 게임 서버는 env.dev의 서비스 바인딩(TOSS_MTLS, ACCESS_CERTS)으로 이 워커를 부른다.
 * 서버 코드에는 로그인 우회 분기가 없다: 교환·봉투 처리 코드가 그대로 돈다.
 *
 * 인증 코드 규칙
 *   mock-anon-code-*      → devtools mock 코드. 항상 같은 개발 사용자(dev-anon-key-0001)
 *   test:<사용자>:<임의>   → anon-<사용자>
 *   그 밖 / 재사용         → FAIL 4011
 * 주문 번호 규칙: fake:<상태>:<sku>:<구매자 익명키>
 */
interface Env {
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
}

const used = new Set<string>();
let keyPair: CryptoKeyPair | null = null;
const KID = "dev-kid-1";

const ok = (success: unknown) => Response.json({ resultType: "SUCCESS", success });
const fail = (errorCode: string, reason: string) => Response.json({ resultType: "FAIL", error: { errorCode, reason }, success: null });

function b64url(data: ArrayBuffer | Uint8Array | string) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function keys() {
  if (!keyPair) {
    keyPair = (await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
  }
  return keyPair;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/api-partner/v1/apps-in-toss/users/anon-key/exchange" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
      const code = body?.code;
      if (typeof code !== "string") return Response.json({ resultType: "FAIL", error: { errorCode: "INVALID_PARAMETER", reason: "code" } }, { status: 400 });
      if (used.has(code)) return fail("4011", "익명 사용자 인증 코드가 유효하지 않아요.");
      if (code.startsWith("mock-anon-code-")) {
        used.add(code);
        return ok({ anonKey: "dev-anon-key-0001" });
      }
      const m = /^test:([\w-]+):[\w-]+$/.exec(code);
      if (m) {
        used.add(code);
        return ok({ anonKey: `anon-${m[1]}` });
      }
      if (code === "upstream-500") return Response.json({ resultType: "FAIL", error: { errorCode: "50000", reason: "x" } }, { status: 500 });
      return fail("4011", "익명 사용자 인증 코드가 유효하지 않아요.");
    }

    if (path === "/api-partner/v1/apps-in-toss/order/get-order-status" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as { orderId?: unknown } | null;
      const orderId = String(body?.orderId ?? "");
      const anon = req.headers.get("x-anon-key");
      const m = /^fake:([A-Z_]+):([^:]+):(.+)$/.exec(orderId);
      if (!m) return ok({ orderId, status: "NOT_FOUND", reason: "주문을 찾을 수 없어요." });
      const [, status, sku, owner] = m;
      if (status === "UPSTREAM") return Response.json({ resultType: "FAIL", error: { errorCode: "50000", reason: "x" } }, { status: 500 });
      const determined = !["NOT_FOUND", "MINIAPP_MISMATCH", "ERROR"].includes(status);
      return ok({
        orderId,
        status,
        reason: "가짜 주문",
        ...(determined ? { sku, statusDeterminedAt: "2026-12-12T12:00:00", ...(anon ? { purchaserMatched: anon === owner } : {}) } : {}),
      });
    }

    if (path === "/cdn-cgi/access/certs") {
      const k = await keys();
      const jwk = (await crypto.subtle.exportKey("jwk", k.publicKey)) as JsonWebKey;
      return Response.json({ keys: [{ kid: KID, kty: "RSA", alg: "RS256", use: "sig", n: jwk.n, e: jwk.e }] });
    }

    // 개발용 Access 토큰(로컬 백오피스·테스트에서만 쓴다)
    if (path === "/dev/access-token") {
      const k = await keys();
      const t = Math.floor(Date.now() / 1000);
      const header = b64url(JSON.stringify({ alg: "RS256", kid: KID, typ: "JWT" }));
      const payload = b64url(
        JSON.stringify({
          iss: env.ACCESS_TEAM_DOMAIN,
          aud: [url.searchParams.get("aud") ?? env.ACCESS_AUD],
          email: url.searchParams.get("email") ?? "admin@example.com",
          iat: t,
          nbf: t,
          exp: t + Number(url.searchParams.get("ttl") ?? 12 * 3600),
        }),
      );
      const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k.privateKey, new TextEncoder().encode(`${header}.${payload}`));
      return new Response(`${header}.${payload}.${b64url(sig)}`);
    }

    return new Response("not found", { status: 404 });
  },
};
