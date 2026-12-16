package com.tallaphoto.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

// طلّة Talla — the Android app. The studio screens are bundled inside the app; TallaNativePlugin adds
// what only the phone can do (Google sign-in in a browser tab, Google Play subscriptions, sharing, saving).
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TallaNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv != null) wv.setBackgroundColor(0xFF0D1022);

        // Back button: close an open sheet, then go back a screen, then leave the app (it stays in recents).
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge() != null ? getBridge().getWebView() : null;
                if (w == null) { moveTaskToBack(true); return; }
                w.evaluateJavascript("(window.TallaApp&&TallaApp.onBack)?TallaApp.onBack():false", value -> {
                    if (!"true".equals(value)) moveTaskToBack(true);
                });
            }
        });
    }
}
