import { Capacitor, registerPlugin } from "@capacitor/core";
import { IAP_SKUS, type Grant } from "../state/model";
import { profile } from "../state/profile";
import { act, serverUserId } from "../state/sync";

/**
 * 구글 플레이 결제(비소모품) 구현. `iap.ts`(토스 구현)와 공개 이름·형태가 같다.
 * 네이티브 쪽은 `android/.../PlayBillingPlugin.java`(Play Billing Library)다.
 *
 * 흐름: 구매 → 기기에 바로 지급·저장(act) → 구매 확인(acknowledge) → 서버는 구매 토큰을 Google에 조회해 확정한다.
 * 3일 안에 확인하지 않은 구매는 Google이 자동 환불하므로, 서버 연결과 상관없이 지급이 저장되면 기기에서 확인한다.
 */
export { IAP_SKUS, type Grant } from "../state/model";

export interface ProductInfo {
  sku: string;
  displayAmount: string;
}

interface NativePurchase {
  productId: string;
  purchaseToken: string;
  /** 0 미정, 1 구매 완료, 2 결제 대기 */
  state: number;
  acknowledged: boolean;
}

interface PlayBillingPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  getProducts(o: { skus: string[] }): Promise<{ products: { sku: string; price: string }[] }>;
  purchase(o: { sku: string; accountId?: string }): Promise<{ purchases: NativePurchase[] }>;
  queryPurchases(): Promise<{ purchases: NativePurchase[] }>;
  acknowledge(o: { purchaseToken: string }): Promise<void>;
}
const Billing = registerPlugin<PlayBillingPlugin>("PlayBilling");
const PURCHASED = 1;

let products: ProductInfo[] = [];
const onGrantedListeners: ((g: Grant) => void)[] = [];

export function onGranted(fn: (g: Grant) => void) {
  onGrantedListeners.push(fn);
}

let available: Promise<boolean> | null = null;
function supported(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false);
  available ??= Billing.isAvailable()
    .then((r) => r.available)
    .catch(() => false);
  return available;
}

async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 주문 키: 구매 토큰의 해시. 서버도 같은 방법으로 계산해 맞춰 본다(server/src/google.ts의 playOrderKey) */
async function orderKey(token: string) {
  return `gp.${(await sha256Hex(token)).slice(0, 40)}`;
}

/** 구매자 표시: 서버 사용자 ID의 해시. 서버가 다른 사용자의 구매 토큰을 가로채 쓰지 못하게 확인한다 */
async function accountTag(): Promise<string | undefined> {
  const id = serverUserId();
  return id === null ? undefined : (await sha256Hex(`ssokssok-play:${id}`)).slice(0, 64);
}

export async function loadProducts() {
  if (!(await supported())) return;
  try {
    const r = await Billing.getProducts({ skus: Object.keys(IAP_SKUS) });
    products = (r?.products ?? []).filter((p) => p.sku in IAP_SKUS).map((p) => ({ sku: p.sku, displayAmount: p.price }));
  } catch (e) {
    console.warn("[iap] products", e);
  }
}

export function productFor(kind: Grant["kind"], id?: string): ProductInfo | null {
  for (const p of products) {
    const g = IAP_SKUS[p.sku];
    if (g.kind === kind && (g.kind === "adFree" || g.id === id)) return p;
  }
  return null;
}

/** 구매 하나를 지급·저장하고 확인(acknowledge)까지 한다. 이미 지급한 주문이면 다시 주지 않는다 */
async function grantPurchase(p: NativePurchase): Promise<boolean> {
  const g = IAP_SKUS[p.productId];
  if (!g || p.state !== PURCHASED) return false;
  const key = await orderKey(p.purchaseToken);
  const fresh = !profile.grantedOrders.includes(key);
  if (fresh) await act({ t: "iap", orderId: key, sku: p.productId, token: p.purchaseToken }).saved;
  if (!p.acknowledged) {
    try {
      await Billing.acknowledge({ purchaseToken: p.purchaseToken });
    } catch (e) {
      // 다음 실행 때 recoverPendingOrders가 다시 시도한다
      console.warn("[iap] acknowledge", e);
    }
  }
  if (fresh) for (const fn of onGrantedListeners) fn(g);
  return true;
}

/** 구매. 지급이 저장된 뒤에만 true. 취소·실패·결제 대기(나중에 완료되면 다음 실행 때 지급)면 false */
export async function purchase(sku: string): Promise<boolean> {
  if (!(await supported())) return false;
  try {
    const r = await Billing.purchase({ sku, accountId: await accountTag() });
    let ok = false;
    for (const p of r?.purchases ?? []) if (p.productId === sku && (await grantPurchase(p))) ok = true;
    return ok;
  } catch (e) {
    console.warn("[iap] purchase", e);
    return false;
  }
}

/** 앱 시작 시: 결제는 끝났지만 지급·확인되지 않은 구매를 마저 처리하고, 재설치·기기 변경이면 다시 반영한다 */
export async function recoverPendingOrders() {
  if (!(await supported())) return;
  try {
    const r = await Billing.queryPurchases();
    for (const p of r?.purchases ?? []) {
      if (p.state !== PURCHASED) continue;
      const key = await orderKey(p.purchaseToken);
      if (!p.acknowledged || !profile.grantedOrders.includes(key)) await grantPurchase(p);
    }
  } catch (e) {
    console.warn("[iap] pending", e);
  }
}

/** 플레이는 보유 중인 구매만 돌려주므로(환불된 것은 빠진다) recoverPendingOrders가 복원까지 맡는다 */
export async function restorePurchases() {}
