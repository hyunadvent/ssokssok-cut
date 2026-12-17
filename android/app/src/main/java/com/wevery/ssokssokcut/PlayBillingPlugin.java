package com.wevery.ssokssokcut;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONException;

/**
 * Play 결제(비소모품). 웹 쪽은 src/platform/iap.play.ts가 registerPlugin("PlayBilling")로 부른다.
 * 지급 판단은 웹 쪽과 서버가 한다. 이 플러그인은 상품 조회, 구매 화면, 보유 구매 조회, 구매 확인(acknowledge)만 맡는다.
 */
@CapacitorPlugin(name = "PlayBilling")
public class PlayBillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private BillingClient client;
    private final Map<String, ProductDetails> details = new HashMap<>();
    /** 진행 중인 구매 화면 호출(한 번에 하나) */
    private PluginCall pendingPurchase;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
    }

    private interface Ready {
        void run();
    }

    private void whenReady(PluginCall call, Ready r) {
        if (client.isReady()) {
            r.run();
            return;
        }
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) r.run();
                else call.reject("billing unavailable: " + result.getDebugMessage(), String.valueOf(result.getResponseCode()));
            }

            @Override
            public void onBillingServiceDisconnected() {}
        });
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        whenReady(call, () -> {
            JSObject r = new JSObject();
            r.put("available", true);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void getProducts(PluginCall call) {
        JSArray skus = call.getArray("skus");
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        try {
            for (int i = 0; i < skus.length(); i++) {
                list.add(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(skus.getString(i))
                        .setProductType(BillingClient.ProductType.INAPP)
                        .build()
                );
            }
        } catch (JSONException | NullPointerException e) {
            call.reject("bad skus", "BAD_ARGS");
            return;
        }
        if (list.isEmpty()) {
            JSObject r = new JSObject();
            r.put("products", new JSArray());
            call.resolve(r);
            return;
        }
        whenReady(call, () ->
            client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(list).build(), (result, res) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    call.reject("query failed: " + result.getDebugMessage(), String.valueOf(result.getResponseCode()));
                    return;
                }
                JSArray out = new JSArray();
                for (ProductDetails pd : res.getProductDetailsList()) {
                    ProductDetails.OneTimePurchaseOfferDetails offer = pd.getOneTimePurchaseOfferDetails();
                    if (offer == null) continue;
                    details.put(pd.getProductId(), pd);
                    JSObject p = new JSObject();
                    p.put("sku", pd.getProductId());
                    p.put("price", offer.getFormattedPrice());
                    out.put(p);
                }
                JSObject r = new JSObject();
                r.put("products", out);
                call.resolve(r);
            })
        );
    }

    /** 구매 화면을 띄운다. 결과는 onPurchasesUpdated로 온다 */
    @PluginMethod
    public void purchase(PluginCall call) {
        String sku = call.getString("sku");
        ProductDetails pd = sku == null ? null : details.get(sku);
        if (pd == null) {
            call.reject("unknown product (call getProducts first)", "UNKNOWN_PRODUCT");
            return;
        }
        if (pendingPurchase != null) {
            call.reject("purchase in progress", "IN_PROGRESS");
            return;
        }
        BillingFlowParams.ProductDetailsParams.Builder pp = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(pd);
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = pd.getOneTimePurchaseOfferDetailsList();
        if (offers != null && !offers.isEmpty() && offers.get(0).getOfferToken() != null) pp.setOfferToken(offers.get(0).getOfferToken());
        List<BillingFlowParams.ProductDetailsParams> params = new ArrayList<>();
        params.add(pp.build());
        BillingFlowParams.Builder flow = BillingFlowParams.newBuilder().setProductDetailsParamsList(params);
        String account = call.getString("accountId");
        if (account != null && !account.isEmpty()) flow.setObfuscatedAccountId(account);
        whenReady(call, () -> {
            pendingPurchase = call;
            BillingResult r = client.launchBillingFlow(getActivity(), flow.build());
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                pendingPurchase = null;
                call.reject("launch failed: " + r.getDebugMessage(), String.valueOf(r.getResponseCode()));
            }
        });
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        PluginCall call = pendingPurchase;
        pendingPurchase = null;
        if (call == null) return; // 구매 화면 밖에서 온 갱신(결제 대기 완료 등)은 다음 실행의 queryPurchases가 처리한다
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            JSObject r = new JSObject();
            r.put("purchases", toJs(purchases));
            call.resolve(r);
        } else if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            call.reject("canceled", "USER_CANCELED");
        } else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            call.reject("already owned", "ITEM_ALREADY_OWNED");
        } else {
            call.reject("purchase failed: " + result.getDebugMessage(), String.valueOf(code));
        }
    }

    @PluginMethod
    public void queryPurchases(PluginCall call) {
        whenReady(call, () ->
            client.queryPurchasesAsync(
                QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
                (result, list) -> {
                    if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        call.reject("query failed: " + result.getDebugMessage(), String.valueOf(result.getResponseCode()));
                        return;
                    }
                    JSObject r = new JSObject();
                    r.put("purchases", toJs(list));
                    call.resolve(r);
                }
            )
        );
    }

    @PluginMethod
    public void acknowledge(PluginCall call) {
        String token = call.getString("purchaseToken");
        if (token == null || token.isEmpty()) {
            call.reject("no token", "BAD_ARGS");
            return;
        }
        whenReady(call, () ->
            client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(), result -> {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) call.resolve();
                else call.reject("acknowledge failed: " + result.getDebugMessage(), String.valueOf(result.getResponseCode()));
            })
        );
    }

    private JSArray toJs(List<Purchase> purchases) {
        JSArray out = new JSArray();
        for (Purchase p : purchases) {
            for (String productId : p.getProducts()) {
                JSObject o = new JSObject();
                o.put("productId", productId);
                o.put("purchaseToken", p.getPurchaseToken());
                o.put("state", p.getPurchaseState());
                o.put("acknowledged", p.isAcknowledged());
                out.put(o);
            }
        }
        return out;
    }
}
