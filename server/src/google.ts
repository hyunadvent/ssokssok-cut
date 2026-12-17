import type { Env } from "./env";

/**
 * 구글 플레이 버전용 Google API.
 * - Play 게임즈 서버 인증 코드 → OAuth 토큰 교환 → 플레이어 ID 확인(사용자 식별)
 * - 서비스 계정으로 Google Play Developer API 구매 조회(인앱 결제 확인)
 * 비밀값(GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_SERVICE_ACCOUNT_KEY)은 `wrangler secret put`으로만 넣는다.
 * 응답 본문은 클라이언트에 그대로 넘기지 않는다.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const PLAYER_URL = "https://games.googleapis.com/games/v1/players/me";
const PUBLISHER = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

export type GoogleResult<T> = { ok: true; data: T } | { ok: false; code: string; retryable: boolean };

/** 테스트에서는 GOOGLE_API 서비스 바인딩(가짜 워커)으로, 배포에서는 전역 fetch로 부른다 */
function gfetch(env: Env, url: string, init: RequestInit) {
  return env.GOOGLE_API ? env.GOOGLE_API.fetch(url, init) : fetch(url, init);
}

async function call<T>(env: Env, url: string, init: RequestInit, tag: string): Promise<GoogleResult<T>> {
  let res: Response;
  try {
    res = await gfetch(env, url, { ...init, signal: AbortSignal.timeout(10000) });
  } catch (e) {
    console.error("[google] network", tag, String(e));
    return { ok: false, code: "NETWORK", retryable: true };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* 본문 없음 */
  }
  if (res.ok && body && typeof body === "object") return { ok: true, data: body as T };
  console.warn("[google] fail", tag, res.status);
  // 요청 한도(429)와 상류 오류(5xx)는 다시 시도할 수 있다
  return { ok: false, code: `HTTP_${res.status}`, retryable: res.status === 429 || res.status >= 500 || res.status === 0 };
}

export function playConfigured(env: Env) {
  return !!(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);
}

/** Play 게임즈 서버 인증 코드 → 플레이어 ID */
export async function exchangePlayCode(env: Env, code: string): Promise<GoogleResult<string>> {
  const tok = await call<{ access_token?: unknown }>(
    env,
    TOKEN_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: env.GOOGLE_OAUTH_CLIENT_ID ?? "",
        client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
        redirect_uri: "",
      }).toString(),
    },
    "token",
  );
  if (!tok.ok) return tok.code === "HTTP_400" ? { ok: false, code: "INVALID_CODE", retryable: false } : tok;
  const access = tok.data.access_token;
  if (typeof access !== "string" || !access) return { ok: false, code: "NO_ACCESS_TOKEN", retryable: false };
  const me = await call<{ playerId?: unknown }>(env, PLAYER_URL, { headers: { Authorization: `Bearer ${access}` } }, "player");
  if (!me.ok) return me;
  const id = me.data.playerId;
  if (typeof id !== "string" || !/^[\w.-]{1,128}$/.test(id)) return { ok: false, code: "NO_PLAYER_ID", retryable: false };
  return { ok: true, data: id };
}

// ───────── 서비스 계정(Google Play Developer API) ─────────

function b64url(data: ArrayBuffer | Uint8Array | string) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string) {
  const b = atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

let svcToken: { value: string; exp: number } | null = null;

async function serviceToken(env: Env): Promise<GoogleResult<string>> {
  const t = Math.floor(Date.now() / 1000);
  if (svcToken && svcToken.exp - 60 > t) return { ok: true, data: svcToken.value };
  let key: { client_email?: string; private_key?: string };
  try {
    key = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_KEY ?? "");
  } catch {
    return { ok: false, code: "NO_SERVICE_ACCOUNT", retryable: false };
  }
  if (!key.client_email || !key.private_key) return { ok: false, code: "NO_SERVICE_ACCOUNT", retryable: false };
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: key.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: TOKEN_URL, iat: t, exp: t + 3600 }),
  );
  const pk = await crypto.subtle.importKey("pkcs8", pemToDer(key.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pk, new TextEncoder().encode(`${header}.${claims}`));
  const r = await call<{ access_token?: unknown; expires_in?: unknown }>(
    env,
    TOKEN_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${b64url(sig)}` }).toString(),
    },
    "service-token",
  );
  if (!r.ok) return r;
  if (typeof r.data.access_token !== "string") return { ok: false, code: "NO_ACCESS_TOKEN", retryable: true };
  svcToken = { value: r.data.access_token, exp: t + (typeof r.data.expires_in === "number" ? r.data.expires_in : 3600) };
  return { ok: true, data: svcToken.value };
}

export interface PlayPurchase {
  /** 0 구매 완료, 1 취소(환불), 2 결제 대기 */
  purchaseState: number;
  orderId?: string;
  /** 구매할 때 붙인 구매자 표시(iap.play.ts의 accountTag) */
  obfuscatedExternalAccountId?: string;
}

/** 구매 토큰 조회(purchases.products.get). 상품 ID가 틀리거나 없는 토큰이면 NOT_FOUND */
export async function getPlayPurchase(env: Env, productId: string, token: string): Promise<GoogleResult<PlayPurchase>> {
  if (!env.PLAY_PACKAGE_NAME) return { ok: false, code: "NO_PACKAGE", retryable: false };
  const access = await serviceToken(env);
  if (!access.ok) return access;
  const url = `${PUBLISHER}/${encodeURIComponent(env.PLAY_PACKAGE_NAME)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`;
  const r = await call<PlayPurchase>(env, url, { headers: { Authorization: `Bearer ${access.data}` } }, "purchase");
  if (!r.ok) {
    if (r.code === "HTTP_401") svcToken = null;
    if (r.code === "HTTP_404" || r.code === "HTTP_410" || r.code === "HTTP_400") return { ok: false, code: "NOT_FOUND", retryable: false };
    return r;
  }
  if (typeof r.data.purchaseState !== "number") return { ok: false, code: "BAD_RESPONSE", retryable: true };
  return r;
}

async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 주문 키: 클라이언트(iap.play.ts의 orderKey)와 같은 계산 */
export async function playOrderKey(token: string) {
  return `gp.${(await sha256Hex(token)).slice(0, 40)}`;
}

/** 구매자 표시: 클라이언트(iap.play.ts의 accountTag)와 같은 계산 */
export async function playAccountTag(userId: number) {
  return (await sha256Hex(`ssokssok-play:${userId}`)).slice(0, 64);
}

/** users.anon_key에 플레이 사용자를 저장할 때 붙이는 접두어(토스 익명 키와 겹치지 않게) */
export const PLAY_KEY_PREFIX = "gpgs:";
