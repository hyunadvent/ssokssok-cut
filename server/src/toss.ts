import type { Env } from "./env";

/**
 * 앱인토스 파트너 API. 반드시 env.TOSS_MTLS.fetch로 부른다(전역 fetch는 클라이언트 인증서가 실리지 않는다).
 * 성공 판정은 HTTP 상태가 아니라 resultType === "SUCCESS"이고, 데이터는 success 안에 있다.
 * 응답 본문은 클라이언트에 그대로 넘기지 않는다.
 */
const BASE = "https://apps-in-toss-api.toss.im";

export type TossResult<T> = { ok: true; data: T } | { ok: false; code: string; retryable: boolean };

async function call<T>(env: Env, path: string, body: unknown, headers: Record<string, string> = {}): Promise<TossResult<T>> {
  let res: Response;
  try {
    res = await env.TOSS_MTLS.fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  } catch (e) {
    console.error("[toss] network", path, String(e));
    return { ok: false, code: "NETWORK", retryable: true };
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* 봉투 없음 */
  }
  const env_ = (json ?? {}) as { resultType?: unknown; success?: unknown; error?: { errorCode?: unknown } | string };
  if (env_.resultType === "SUCCESS" && typeof env_.error !== "string" && res.status < 400) {
    return { ok: true, data: env_.success as T };
  }
  const code = typeof env_.error === "string" ? env_.error : String(env_.error?.errorCode ?? `HTTP_${res.status}`);
  // 요청 한도(4095), 상류 오류(5xx), 봉투 없는 실패는 다시 시도할 수 있다
  const retryable = code === "4095" || res.status >= 500 || json === null;
  console.warn("[toss] fail", path, res.status, code);
  return { ok: false, code, retryable };
}

/** 익명 사용자 인증 코드 → 익명 식별키(success.anonKey) */
export async function exchangeAnonCode(env: Env, code: string): Promise<TossResult<string>> {
  const r = await call<{ anonKey?: unknown }>(env, "/api-partner/v1/apps-in-toss/users/anon-key/exchange", { code });
  if (!r.ok) return r;
  const key = r.data?.anonKey;
  if (typeof key !== "string" || !key) return { ok: false, code: "NO_ANON_KEY", retryable: false };
  return { ok: true, data: key };
}

export interface IapOrderStatus {
  orderId: string;
  status: string;
  sku?: string;
  purchaserMatched?: boolean;
}

/** 인앱 결제 주문 상태 + 구매자 일치 여부(x-anon-key는 교환으로 받은 키만 싣는다) */
export async function getIapOrderStatus(env: Env, orderId: string, anonKey: string): Promise<TossResult<IapOrderStatus>> {
  const r = await call<IapOrderStatus>(env, "/api-partner/v1/apps-in-toss/order/get-order-status", { orderId }, { "x-anon-key": anonKey });
  if (!r.ok) return r;
  if (!r.data || typeof r.data.status !== "string") return { ok: false, code: "BAD_RESPONSE", retryable: true };
  return r;
}
