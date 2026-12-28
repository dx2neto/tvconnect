package br.com.telecomconnect.tv;

import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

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

        // Pouca memória (comum em TV box): o sistema derruba só o motor da página. Reabre a tela em vez de fechar o app.
        // Se cair de novo logo em seguida, deixa fechar, para não ficar reabrindo sem parar.
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                long now = SystemClock.elapsedRealtime();
                if (lastReopen != 0 && now - lastReopen < 30_000) return false;
                lastReopen = now;
                view.post(MainActivity.this::recreate);
                return true;
            }
        });
        fullScreenWhenLandscape(getResources().getConfiguration());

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

    private static long lastReopen;

    @Override
    public void onConfigurationChanged(@NonNull Configuration config) {
        super.onConfigurationChanged(config);
        fullScreenWhenLandscape(config);
    }

    // Celular deitado: some com as barras do sistema para o canal ocupar a tela toda. Deslizar da borda mostra por um instante.
    private void fullScreenWhenLandscape(Configuration config) {
        if (isTv() || config.smallestScreenWidthDp >= 600) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (config.orientation == Configuration.ORIENTATION_LANDSCAPE) bars.hide(WindowInsetsCompat.Type.systemBars());
        else bars.show(WindowInsetsCompat.Type.systemBars());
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
