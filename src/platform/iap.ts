import { IAP, type CompletedOrRefundedOrdersResult, type IapProductListItem } from "@apps-in-toss/web-framework";
import { IAP_SKUS, type Grant } from "../state/model";
import { profile } from "../state/profile";
import { act } from "../state/sync";

/**
 * 인앱 결제(비소모품): 캐릭터·테마 줄 즉시 해금, 광고 제거.
 * SKU 표(IAP_SKUS)는 state/model.ts에 있다(서버도 같은 표로 지급한다). 목록에 없는 SKU는 화면에 노출하지 않는다.
 * 토스 포인트와 결합하거나 현금성으로 바꿀 수 있는 상품은 만들지 않는다.
 */
export { IAP_SKUS, type Grant } from "../state/model";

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

/** 화면에 필요한 상품 정보(토스·플레이 공통) */
export interface ProductInfo {
  sku: string;
  /** 표시 가격(예: "1,100원") */
  displayAmount: string;
}

/** 해당 대상의 판매 상품(없으면 null) */
export function productFor(kind: Grant["kind"], id?: string): ProductInfo | null {
  for (const p of products) {
    const g = IAP_SKUS[p.sku];
    if (g.kind === kind && (g.kind === "adFree" || g.id === id)) return p;
  }
  return null;
}

/** 주문 하나를 지급하고 저장까지 끝낸다. 이미 지급한 주문이면 다시 주지 않는다. */
async function grantOrder(orderId: string, sku: string): Promise<boolean> {
  const g = IAP_SKUS[sku];
  if (!g) return false;
  // 기기에 바로 반영·저장하고, 서버는 주문 상태 조회로 확인한 뒤 확정한다(sync.ts)
  if (!profile.grantedOrders.includes(orderId)) await act({ t: "iap", orderId, sku }).saved;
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
