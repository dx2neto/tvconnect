package br.com.telecomconnect.tv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // Fire TV: a Amazon exige pausar quando o HDMI desliga ou o som muda de saída. Só nela, porque numa
    // Android TV esse aviso também vem da soundbar, com a imagem ainda na tela.
    private final BroadcastReceiver audioOut = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                js("document.getElementById('v').pause()");
                return;
            }
            boolean plugged = intent.getIntExtra(AudioManager.EXTRA_AUDIO_PLUG_STATE, 0) == 1;
            // O primeiro aviso é só o estado atual: TV com Fire TV embutido informa "desligado" sempre.
            if (plugged) js("tvHdmi(true)");
            else if (!isInitialStickyBroadcast()) js("tvHdmi(false)");
        }
    };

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

        if (isTv()) web.addJavascriptInterface(new Host(), "ConnectHost");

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

    @Override
    public void onStart() {
        super.onStart();
        if (isFireTv()) {
            IntentFilter filter = new IntentFilter(AudioManager.ACTION_HDMI_AUDIO_PLUG);
            filter.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            ContextCompat.registerReceiver(this, audioOut, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        }
    }

    @Override
    public void onStop() {
        if (isFireTv()) unregisterReceiver(audioOut);
        super.onStop();
    }

    // A página pode ainda não ter carregado: nesse caso a chamada não faz nada.
    private void js(String code) {
        if (bridge != null) bridge.getWebView().evaluateJavascript("try{" + code + "}catch(e){}", null);
    }

    private class Host {
        // Vídeo tocando não deixa a TV entrar em descanso; pausado, deixa.
        @JavascriptInterface
        public void playing(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    private boolean isFireTv() {
        return Build.MODEL != null && Build.MODEL.startsWith("AFT");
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
