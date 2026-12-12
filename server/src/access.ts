import type { Env } from "./env";

/**
 * Cloudflare Access JWT 검증(백오피스 관리자 인증).
 * Access가 요청에 붙이는 Cf-Access-Jwt-Assertion 헤더를 팀 도메인 공개키로 검증하고 aud·iss·exp를 본다.
 * 설정(팀 도메인, AUD)이 비어 있으면 모두 거부한다.
 */
interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

let cache: { url: string; keys: Jwk[]; at: number } | null = null;

function b64urlBytes(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

function b64urlJson(s: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(s)));
}

async function loadKeys(env: Env, team: string): Promise<Jwk[]> {
  const url = `${team}/cdn-cgi/access/certs`;
  if (cache && cache.url === url && Date.now() - cache.at < 10 * 60 * 1000) return cache.keys;
  const res = await (env.ACCESS_CERTS ? env.ACCESS_CERTS.fetch(url) : fetch(url));
  if (!res.ok) throw new Error(`certs ${res.status}`);
  const body = (await res.json()) as { keys?: Jwk[] };
  cache = { url, keys: body.keys ?? [], at: Date.now() };
  return cache.keys;
}

export interface AdminIdentity {
  email: string;
}

export async function verifyAccess(req: Request, env: Env): Promise<AdminIdentity | null> {
  const team = (env.ACCESS_TEAM_DOMAIN || "").replace(/\/$/, "");
  const aud = env.ACCESS_AUD || "";
  if (!team.startsWith("https://") || !aud) return null;
  const token = req.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = b64urlJson(parts[0]);
    const payload = b64urlJson(parts[1]);
    if (header.alg !== "RS256") return null;
    const keys = await loadKeys(env, team);
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const t = Date.now() / 1000;
    if (typeof payload.exp !== "number" || payload.exp < t) return null;
    if (typeof payload.nbf === "number" && payload.nbf > t + 60) return null;
    if (payload.iss !== team) return null;
    const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!auds.includes(aud)) return null;
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    if (!email) return null;
    const allow = (env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allow.length && !allow.includes(email)) return null;
    return { email };
  } catch (e) {
    console.warn("[access]", String(e));
    return null;
  }
}
