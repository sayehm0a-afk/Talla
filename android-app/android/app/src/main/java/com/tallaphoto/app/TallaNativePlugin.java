package com.tallaphoto.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.webkit.WebView;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.content.FileProvider;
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
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * طلّة Talla — the native side of the Android photographer app.
 * Same names and answers as the iPhone app's TallaNative, so js/native.js and js/app.js need almost no changes:
 * Google sign-in in a browser tab (Google does not allow sign-in inside an app's web view), Google Play
 * subscriptions with the free week, restore, the Play subscription page, the Android share sheet, saving to
 * the gallery, links in a browser tab and haptics. Talla has no server: purchases are checked on the phone.
 */
@CapacitorPlugin(name = "TallaNative")
public class TallaNativePlugin extends Plugin implements PurchasesUpdatedListener {

    private static final String PREFS = "talla_native";
    private static final int NAVY = Color.rgb(13, 16, 34);

    private BillingClient billing;
    private boolean billingReady = false;
    private final List<Runnable> whenReady = new ArrayList<>();
    private final List<Runnable> whenFailed = new ArrayList<>();
    private final Map<String, ProductDetails> details = new HashMap<>();
    private PluginCall purchaseCall;
    private String purchaseTrialFor; // product id bought with the free-week offer
    private int purchaseTrialDays;

    private PluginCall authCall;
    private boolean authOpen = false;
    private String launchUrl; // a sign-in answer that arrived while the app had been closed by Android
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        billing = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
        Activity a = getActivity();
        if (a != null) launchUrl = oauthUrl(a.getIntent());
    }

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    // MARK: app info (and the screenshot mode used by the build machine)
    @PluginMethod
    public void info(PluginCall call) {
        JSObject o = new JSObject();
        try {
            PackageInfo p = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            o.put("version", p.versionName);
            o.put("build", String.valueOf(Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode));
        } catch (Exception e) {
            o.put("version", "");
            o.put("build", "");
        }
        Activity a = getActivity();
        Intent i = a != null ? a.getIntent() : null;
        o.put("shot", i != null && i.getStringExtra("tallaShot") != null ? i.getStringExtra("tallaShot") : "");
        o.put("shotLang", i != null && i.getStringExtra("tallaShotLang") != null ? i.getStringExtra("tallaShotLang") : "");
        o.put("platform", "android");
        call.resolve(o);
    }

    // MARK: Google sign-in in a browser tab; Google's answer comes back as talla://oauth?...
    @PluginMethod
    public void auth(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://accounts.google.com/")) { call.reject("bad_url", "bad_url"); return; }
        if (authCall != null) authCall.reject("cancelled", "cancelled");
        authCall = call;
        main.post(() -> {
            try {
                customTab().launchUrl(getActivity(), Uri.parse(url));
                authOpen = true;
            } catch (Exception e) {
                PluginCall c = authCall; authCall = null;
                if (c != null) c.reject("could_not_start", "failed");
            }
        });
    }

    /** a sign-in answer that reopened the app after Android had closed it */
    @PluginMethod
    public void takeLaunchUrl(PluginCall call) {
        JSObject o = new JSObject();
        o.put("url", launchUrl != null ? launchUrl : "");
        launchUrl = null;
        call.resolve(o);
    }

    private static String oauthUrl(Intent i) {
        if (i == null || i.getData() == null) return null;
        Uri u = i.getData();
        if (!"talla".equals(u.getScheme()) || !"oauth".equals(u.getHost())) return null;
        return u.toString();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String u = oauthUrl(intent);
        if (u == null) return;
        authOpen = false;
        if (authCall != null) {
            JSObject o = new JSObject();
            o.put("url", u);
            PluginCall c = authCall; authCall = null;
            c.resolve(o);
        } else {
            launchUrl = u;
            notifyListeners("oauth", new JSObject());
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (authCall == null || !authOpen) return;
        // they closed the tab without finishing: give a late answer a moment, then report it as cancelled
        main.postDelayed(() -> {
            if (authCall != null && authOpen) {
                authOpen = false;
                PluginCall c = authCall; authCall = null;
                c.reject("cancelled", "cancelled");
            }
        }, 1500);
    }

    private CustomTabsIntent customTab() {
        CustomTabColorSchemeParams colors = new CustomTabColorSchemeParams.Builder()
            .setToolbarColor(NAVY).setNavigationBarColor(NAVY).build();
        return new CustomTabsIntent.Builder()
            .setDefaultColorSchemeParams(colors)
            .setColorScheme(CustomTabsIntent.COLOR_SCHEME_DARK)
            .setShowTitle(true)
            .build();
    }

    // MARK: Google Play subscriptions
    private void withBilling(Runnable ok, Runnable fail) {
        if (billingReady && billing.isReady()) { ok.run(); return; }
        synchronized (whenReady) {
            whenReady.add(ok);
            whenFailed.add(fail);
            if (whenReady.size() > 1) return; // already connecting
        }
        billing.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult r) {
                List<Runnable> run;
                synchronized (whenReady) {
                    billingReady = r.getResponseCode() == BillingClient.BillingResponseCode.OK;
                    run = new ArrayList<>(billingReady ? whenReady : whenFailed);
                    whenReady.clear();
                    whenFailed.clear();
                }
                for (Runnable x : run) x.run();
            }

            @Override
            public void onBillingServiceDisconnected() { billingReady = false; }
        });
    }

    /** "P7D" → [7, "day"], "P1W" → [1, "week"], "P1M" → [1, "month"], "P1Y" → [1, "year"] */
    private static Object[] period(String iso) {
        Matcher m = Pattern.compile("P(\\d+)([DWMY])").matcher(iso == null ? "" : iso);
        if (!m.find()) return new Object[] { 0, "other" };
        String u = m.group(2);
        return new Object[] { Integer.parseInt(m.group(1)), "D".equals(u) ? "day" : "W".equals(u) ? "week" : "M".equals(u) ? "month" : "year" };
    }

    private static ProductDetails.SubscriptionOfferDetails basePlan(ProductDetails p) {
        List<ProductDetails.SubscriptionOfferDetails> offers = p.getSubscriptionOfferDetails();
        if (offers == null) return null;
        for (ProductDetails.SubscriptionOfferDetails o : offers) if (o.getOfferId() == null) return o;
        return offers.isEmpty() ? null : offers.get(0);
    }

    /** Play only lists offers this person may still use, so a listed free phase means the free week is theirs */
    private static ProductDetails.SubscriptionOfferDetails trialOffer(ProductDetails p) {
        List<ProductDetails.SubscriptionOfferDetails> offers = p.getSubscriptionOfferDetails();
        if (offers == null) return null;
        for (ProductDetails.SubscriptionOfferDetails o : offers) {
            List<ProductDetails.PricingPhase> ph = o.getPricingPhases().getPricingPhaseList();
            if (o.getOfferId() != null && !ph.isEmpty() && ph.get(0).getPriceAmountMicros() == 0) return o;
        }
        return null;
    }

    private void queryDetails(List<String> ids, Runnable done) {
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        for (String id : ids) list.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.SUBS).build());
        billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(list).build(), (r, res) -> {
            if (r.getResponseCode() == BillingClient.BillingResponseCode.OK && res != null)
                for (ProductDetails p : res.getProductDetailsList()) details.put(p.getProductId(), p);
            done.run();
        });
    }

    @PluginMethod
    public void products(PluginCall call) {
        List<String> ids = new ArrayList<>();
        try { for (Object x : call.getArray("ids", new JSArray()).toList()) ids.add(String.valueOf(x)); } catch (Exception ignored) {}
        withBilling(() -> queryDetails(ids, () -> {
            JSArray out = new JSArray();
            for (String id : ids) {
                ProductDetails p = details.get(id);
                if (p == null) continue;
                ProductDetails.SubscriptionOfferDetails base = basePlan(p);
                if (base == null) continue;
                List<ProductDetails.PricingPhase> phases = base.getPricingPhases().getPricingPhaseList();
                ProductDetails.PricingPhase price = phases.get(phases.size() - 1);
                JSObject o = new JSObject();
                o.put("id", id);
                o.put("title", p.getName());
                o.put("price", price.getFormattedPrice());
                o.put("amount", price.getPriceAmountMicros() / 1_000_000.0);
                o.put("currency", price.getPriceCurrencyCode());
                Object[] per = period(price.getBillingPeriod());
                o.put("count", per[0]);
                o.put("unit", per[1]);
                ProductDetails.SubscriptionOfferDetails trial = trialOffer(p);
                if (trial != null) {
                    Object[] tp = period(trial.getPricingPhases().getPricingPhaseList().get(0).getBillingPeriod());
                    o.put("introCount", tp[0]);
                    o.put("introUnit", tp[1]);
                    o.put("introFree", true);
                }
                o.put("eligible", trial != null);
                out.put(o);
            }
            JSObject r = new JSObject();
            r.put("products", out);
            call.resolve(r);
        }), () -> call.reject("Google Play is not available", "store"));
    }

    private static int days(Object[] per) {
        int n = (Integer) per[0];
        String u = (String) per[1];
        return "day".equals(u) ? n : "week".equals(u) ? n * 7 : "month".equals(u) ? n * 30 : "year".equals(u) ? n * 365 : 0;
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String id = call.getString("id");
        if (id == null) { call.reject("bad_id", "bad_id"); return; }
        withBilling(() -> {
            Runnable go = () -> {
                ProductDetails p = details.get(id);
                if (p == null) { call.reject("not_found", "not_found"); return; }
                ProductDetails.SubscriptionOfferDetails trial = trialOffer(p), base = basePlan(p);
                ProductDetails.SubscriptionOfferDetails offer = trial != null ? trial : base;
                if (offer == null) { call.reject("not_found", "not_found"); return; }
                currentPurchases(purchases -> {
                    BillingFlowParams.Builder b = BillingFlowParams.newBuilder().setProductDetailsParamsList(List.of(
                        BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(p).setOfferToken(offer.getOfferToken()).build()));
                    for (Purchase old : purchases) {
                        if (old.getPurchaseState() == Purchase.PurchaseState.PURCHASED && !old.getProducts().contains(id)) {
                            // switching between monthly and yearly: Play moves the time already paid across
                            b.setSubscriptionUpdateParams(BillingFlowParams.SubscriptionUpdateParams.newBuilder()
                                .setOldPurchaseToken(old.getPurchaseToken())
                                .setSubscriptionReplacementMode(BillingFlowParams.SubscriptionUpdateParams.ReplacementMode.WITH_TIME_PRORATION)
                                .build());
                            break;
                        }
                    }
                    if (purchaseCall != null) purchaseCall.resolve(statusWith("cancelled"));
                    purchaseCall = call;
                    purchaseTrialFor = trial != null ? id : null;
                    purchaseTrialDays = trial != null ? days(period(trial.getPricingPhases().getPricingPhaseList().get(0).getBillingPeriod())) : 0;
                    main.post(() -> {
                        BillingResult r = billing.launchBillingFlow(getActivity(), b.build());
                        if (r.getResponseCode() != BillingClient.BillingResponseCode.OK && purchaseCall == call) {
                            purchaseCall = null;
                            call.resolve(statusWith(r.getResponseCode() == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED ? "ok" : "unavailable"));
                        }
                    });
                });
            };
            if (details.containsKey(id)) go.run(); else queryDetails(List.of(id), go);
        }, () -> call.resolve(statusWith("unavailable")));
    }

    @Override
    public void onPurchasesUpdated(BillingResult r, List<Purchase> purchases) {
        PluginCall call = purchaseCall;
        purchaseCall = null;
        int code = r.getResponseCode();
        boolean pending = false;
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) { pending = true; continue; }
                if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                if (purchaseTrialFor != null && p.getProducts().contains(purchaseTrialFor))
                    prefs().edit().putLong("trial:" + p.getPurchaseToken(), p.getPurchaseTime() + purchaseTrialDays * 86_400_000L).apply();
                acknowledge(p);
            }
        }
        purchaseTrialFor = null;
        final boolean isPending = pending;
        if (call == null) { notifyListeners("subscription", new JSObject()); return; }
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) { call.resolve(statusWith("cancelled")); return; }
        if (code != BillingClient.BillingResponseCode.OK && code != BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            call.resolve(statusWith("error"));
            return;
        }
        currentPurchases(list -> {
            JSObject s = status(list);
            s.put("status", s.optBoolean("active", false) ? "ok" : isPending ? "pending" : "error");
            call.resolve(s);
        });
    }

    /** Play refunds a purchase that is not acknowledged within three days */
    private void acknowledge(Purchase p) {
        if (p.isAcknowledged() || p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) return;
        billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), res -> {});
    }

    private interface PurchasesCallback { void done(List<Purchase> list); }

    private void currentPurchases(PurchasesCallback cb) {
        billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(), (r, list) -> {
            List<Purchase> out = r.getResponseCode() == BillingClient.BillingResponseCode.OK && list != null ? list : new ArrayList<>();
            for (Purchase p : out) acknowledge(p);
            cb.done(out);
        });
    }

    private JSObject statusWith(String st) {
        JSObject o = new JSObject();
        o.put("active", false);
        o.put("status", st);
        return o;
    }

    /** same shape as the iPhone app: { active, productId, trial, expires? }; Play lists only subscriptions still running */
    private JSObject status(List<Purchase> list) {
        JSObject o = new JSObject();
        Purchase best = null;
        for (Purchase p : list) {
            if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
            if (best == null || p.getPurchaseTime() > best.getPurchaseTime()) best = p;
        }
        if (best == null) { o.put("active", false); return o; }
        o.put("active", true);
        o.put("productId", best.getProducts().isEmpty() ? "" : best.getProducts().get(0));
        o.put("renews", best.isAutoRenewing());
        long trialUntil = prefs().getLong("trial:" + best.getPurchaseToken(), 0);
        boolean trial = trialUntil > System.currentTimeMillis();
        o.put("trial", trial);
        if (trial) o.put("expires", trialUntil);
        return o;
    }

    @PluginMethod
    public void entitlements(PluginCall call) {
        withBilling(() -> currentPurchases(list -> call.resolve(status(list))), () -> call.resolve(statusWith("unavailable")));
    }

    @PluginMethod
    public void restore(PluginCall call) { entitlements(call); }

    @PluginMethod
    public void manage(PluginCall call) {
        withBilling(() -> currentPurchases(list -> {
            String sku = null;
            for (Purchase p : list) if (!p.getProducts().isEmpty()) { sku = p.getProducts().get(0); break; }
            String url = "https://play.google.com/store/account/subscriptions"
                + (sku != null ? "?sku=" + Uri.encode(sku) + "&package=" + Uri.encode(getContext().getPackageName()) : "");
            openExternal(url);
            call.resolve();
        }), () -> { openExternal("https://play.google.com/store/account/subscriptions"); call.resolve(); });
    }

    private void openExternal(String url) {
        main.post(() -> {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (ActivityNotFoundException ignored) {}
        });
    }

    // MARK: share sheet, gallery, links, haptics
    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", "");
        String url = call.getString("url", "");
        String body = (text + (text.isEmpty() || url.isEmpty() ? "" : "\n") + url).trim();
        ArrayList<Uri> uris = new ArrayList<>();
        try {
            File dir = new File(getContext().getCacheDir(), "share");
            dir.mkdirs();
            for (Object x : call.getArray("files", new JSArray()).toList()) {
                if (!(x instanceof org.json.JSONObject)) continue;
                org.json.JSONObject f = (org.json.JSONObject) x;
                byte[] data = Base64.decode(f.optString("data", ""), Base64.DEFAULT);
                if (data.length == 0) continue;
                String name = f.optString("name", "talla.png").replaceAll("[/\\\\]", "-");
                File out = new File(dir, name);
                try (FileOutputStream fo = new FileOutputStream(out)) { fo.write(data); }
                uris.add(FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", out));
            }
        } catch (Exception e) {
            call.reject("could not prepare the files", "failed");
            return;
        }
        if (body.isEmpty() && uris.isEmpty()) { call.reject("nothing_to_share", "bad_input"); return; }
        Intent send;
        if (uris.size() > 1) {
            send = new Intent(Intent.ACTION_SEND_MULTIPLE);
            send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            send.setType("image/*");
        } else {
            send = new Intent(Intent.ACTION_SEND);
            if (uris.size() == 1) { send.putExtra(Intent.EXTRA_STREAM, uris.get(0)); send.setType("image/*"); }
            else send.setType("text/plain");
        }
        if (!body.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, body);
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, null);
        main.post(() -> {
            try { getActivity().startActivity(chooser); } catch (Exception e) { call.reject("no_app", "failed"); return; }
            JSObject o = new JSObject();
            o.put("done", true);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void saveImage(PluginCall call) {
        byte[] data;
        try { data = Base64.decode(call.getString("data", ""), Base64.DEFAULT); } catch (Exception e) { data = new byte[0]; }
        if (data.length == 0) { call.reject("bad_data", "bad_input"); return; }
        if (Build.VERSION.SDK_INT < 29) { call.reject("unsupported", "unsupported"); return; }
        String name = call.getString("name", "talla-" + System.currentTimeMillis() + ".jpg");
        ContentResolver cr = getContext().getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        v.put(MediaStore.Images.Media.MIME_TYPE, name.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
        v.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Talla");
        v.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri uri = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        if (uri == null) { call.reject("save_failed", "failed"); return; }
        try (OutputStream os = cr.openOutputStream(uri)) {
            if (os == null) throw new Exception("no stream");
            os.write(data);
        } catch (Exception e) {
            cr.delete(uri, null, null);
            call.reject("save_failed", "failed");
            return;
        }
        v.clear();
        v.put(MediaStore.Images.Media.IS_PENDING, 0);
        cr.update(uri, v, null, null);
        call.resolve();
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        String s = call.getString("url");
        Uri u = s == null ? null : Uri.parse(s);
        String scheme = u == null || u.getScheme() == null ? "" : u.getScheme().toLowerCase();
        if ("https".equals(scheme) || "http".equals(scheme)) {
            main.post(() -> {
                try { customTab().launchUrl(getActivity(), u); } catch (Exception e) { openExternal(s); }
                call.resolve();
            });
        } else if ("tel".equals(scheme) || "mailto".equals(scheme) || "sms".equals(scheme)) {
            openExternal(s);
            call.resolve();
        } else {
            call.reject("bad_url", "bad_url");
        }
    }

    @PluginMethod
    public void haptic(PluginCall call) {
        String kind = call.getString("kind", "light");
        main.post(() -> {
            WebView w = getBridge().getWebView();
            int c;
            if ("success".equals(kind)) c = Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.LONG_PRESS;
            else if ("error".equals(kind) || "warning".equals(kind)) c = Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS;
            else if ("medium".equals(kind)) c = HapticFeedbackConstants.CONTEXT_CLICK;
            else c = HapticFeedbackConstants.KEYBOARD_TAP;
            if (w != null) w.performHapticFeedback(c);
            call.resolve();
        });
    }
}
