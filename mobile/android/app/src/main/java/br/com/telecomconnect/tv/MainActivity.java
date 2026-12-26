package br.com.telecomconnect.tv;

import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (bridge == null) return;
        WebView web = bridge.getWebView();

        // TV box genérica nem sempre se identifica como TV: o app web reconhece "Android TV" no user agent.
        WebSettings settings = web.getSettings();
        String ua = settings.getUserAgentString();
        if (isTv() && !ua.contains("Android TV")) ua += " Android TV";
        // Versão do app: o painel usa para exigir ou sugerir atualização.
        settings.setUserAgentString(ua + " ConnectTV/" + version());

        // Voltar fecha player, busca e painéis; só sai do app quando não há nada aberto.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                web.evaluateJavascript("typeof goBack==='function'&&goBack()", handled -> {
                    if (!"true".equals(handled)) finish();
                });
            }
        });
    }

    private String version() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "0";
        }
    }

    private boolean isTv() {
        PackageManager pm = getPackageManager();
        return pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK) || !pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN);
    }
}
