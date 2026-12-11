import { IAP, type CompletedOrRefundedOrdersResult, type IapProductListItem } from "@apps-in-toss/web-framework";
import { profile, saveProfile } from "../state/profile";

/**
 * 인앱 결제(비소모품): 캐릭터·테마 줄 즉시 해금, 광고 제거.
 * SKU는 콘솔에 등록한 값으로 바꿀 것. 목록에 없는 SKU는 화면에 노출하지 않는다.
 * 토스 포인트와 결합하거나 현금성으로 바꿀 수 있는 상품은 만들지 않는다.
 */
export type Grant = { kind: "character"; id: string } | { kind: "theme"; id: string } | { kind: "adFree" };

export const IAP_SKUS: Record<string, Grant> = {
  "ssokssok.char.cat": { kind: "character", id: "cat" },
  "ssokssok.char.panda": { kind: "character", id: "panda" },
  "ssokssok.char.muscle": { kind: "character", id: "muscle" },
  "ssokssok.char.thug": { kind: "character", id: "thug" },
  "ssokssok.char.wizard": { kind: "character", id: "wizard" },
  "ssokssok.theme.amusement": { kind: "theme", id: "amusement" },
  "ssokssok.theme.blackfriday": { kind: "theme", id: "blackfriday" },
  "ssokssok.theme.toilet": { kind: "theme", id: "toilet" },
  "ssokssok.remove_ads": { kind: "adFree" },
};

/** 판매 중인 상품(콘솔 목록 ∩ IAP_SKUS) */
let products: IapProductListItem[] = [];
const onGrantedListeners: ((g: Grant) => void)[] = [];

export function onGranted(fn: (g: Grant) => void) {
  onGrantedListeners.push(fn);
}

function supported() {
  try {
    return IAP.getProductItemList.isSupported() && IAP.createOneTimePurchaseOrder.isSupported();
  } catch {
    return false;
  }
}

export async function loadProducts() {
  if (!supported()) return;
  try {
    const r = await IAP.getProductItemList();
    products = (r?.products ?? []).filter((p) => p.sku in IAP_SKUS && p.type === "NON_CONSUMABLE");
  } catch (e) {
    console.warn("[iap] products", e);
  }
}

/** 해당 대상의 판매 상품(없으면 null) */
export function productFor(kind: Grant["kind"], id?: string): IapProductListItem | null {
  for (const p of products) {
    const g = IAP_SKUS[p.sku];
    if (g.kind === kind && (g.kind === "adFree" || g.id === id)) return p;
  }
  return null;
}

function applyGrant(g: Grant) {
  if (g.kind === "character" && !profile.unlocked.includes(g.id)) profile.unlocked.push(g.id);
  if (g.kind === "theme" && !profile.unlockedThemes.includes(g.id)) profile.unlockedThemes.push(g.id);
  if (g.kind === "adFree") profile.adFree = true;
}

/** 주문 하나를 지급하고 저장까지 끝낸다. 이미 지급한 주문이면 다시 주지 않는다. */
async function grantOrder(orderId: string, sku: string): Promise<boolean> {
  const g = IAP_SKUS[sku];
  if (!g) return false;
  if (!profile.grantedOrders.includes(orderId)) {
    applyGrant(g);
    profile.grantedOrders.push(orderId);
    await saveProfile();
  }
  for (const fn of onGrantedListeners) fn(g);
  return true;
}

/**
 * 구매. processProductGrant는 지급이 저장된 뒤에만 true를 돌려준다.
 * 실패·취소면 false. 결제 중 게임·소리 정지는 호출 쪽에서 한다.
 */
export function purchase(sku: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!supported()) return resolve(false);
    let cleanup: () => void = () => {};
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      try {
        cleanup();
      } catch {
        /* noop */
      }
      resolve(ok);
    };
    try {
      cleanup = IAP.createOneTimePurchaseOrder({
        options: { sku, processProductGrant: ({ orderId }) => grantOrder(orderId, sku) },
        onEvent: (e) => {
          if (e.type === "success") finish(true);
        },
        onError: (err) => {
          console.warn("[iap] purchase", err);
          finish(false);
        },
      });
    } catch (e) {
      console.warn("[iap]", e);
      finish(false);
    }
  });
}

/** 앱 시작 시: 결제는 끝났지만 지급되지 않은 주문을 복구한다 */
export async function recoverPendingOrders() {
  try {
    if (!IAP.getPendingOrders.isSupported()) return;
    const { orders } = await IAP.getPendingOrders();
    for (const o of orders ?? []) {
      const ok = await grantOrder(o.orderId, o.sku);
      if (ok && IAP.completeProductGrant.isSupported()) await IAP.completeProductGrant({ params: { orderId: o.orderId } });
    }
  } catch (e) {
    console.warn("[iap] pending", e);
  }
}

/** 재설치·기기 변경 대비: 완료된 비소모품 주문을 다시 반영한다(환불된 주문은 반영하지 않는다) */
export async function restorePurchases() {
  try {
    if (!IAP.getCompletedOrRefundedOrders.isSupported()) return;
    let key: string | null | undefined = null;
    for (let page = 0; page < 10; page++) {
      const r: CompletedOrRefundedOrdersResult = await IAP.getCompletedOrRefundedOrders({ key });
      for (const o of r?.orders ?? []) {
        if (o.status === "COMPLETED" && IAP_SKUS[o.sku] && !profile.grantedOrders.includes(o.orderId)) await grantOrder(o.orderId, o.sku);
      }
      if (!r?.hasNext) break;
      key = r.nextKey;
    }
  } catch (e) {
    console.warn("[iap] restore", e);
  }
}
