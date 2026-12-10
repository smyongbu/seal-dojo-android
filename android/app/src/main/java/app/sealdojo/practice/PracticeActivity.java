package app.sealdojo.practice;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import org.json.JSONObject;

public final class PracticeActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;
    private static final int CAMERA = 1;
    private static final int IMPORT = 2;
    private WebView web;
    private LocalModels models;
    private PermissionRequest cameraRequest;
    private String importing;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        models = new LocalModels(getFilesDir());
        importing = state == null ? null : state.getString("importing");
        web = new WebView(this);
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(0xfff3f2e9);
        container.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        container.addView(web, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(container);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "SealAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost()) || path == null ||
                    !path.matches("/(?:index\\.html|[a-z-]+\\.(?:js|css)|dojo\\.webp|seal-illustrations/[a-z]+\\.png)")) {
                    return new WebResourceResponse("text/plain", "UTF-8", null);
                }
                String mime = path.endsWith(".js") ? "text/javascript" :
                    path.endsWith(".css") ? "text/css" : path.endsWith(".png") ? "image/png" :
                    path.endsWith(".webp") ? "image/webp" : "text/html";
                try {
                    return new WebResourceResponse(mime, mime.startsWith("image/") ? null : "UTF-8",
                        getAssets().open(path.substring(1)));
                } catch (java.io.IOException error) {
                    return new WebResourceResponse("text/plain", "UTF-8", null);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                if (!"https".equals(request.getOrigin().getScheme()) || !HOST.equals(request.getOrigin().getHost()) ||
                    !java.util.Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                    request.deny();
                } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    allowCamera(request);
                } else if (cameraRequest == null) {
                    cameraRequest = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
                } else {
                    request.deny();
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (cameraRequest == request) cameraRequest = null;
            }
        });
        web.loadUrl(ORIGIN + "/index.html?android-ui");
    }

    private void allowCamera(PermissionRequest request) {
        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != CAMERA || cameraRequest == null) return;
        PermissionRequest request = cameraRequest;
        cameraRequest = null;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) allowCamera(request);
        else request.deny();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("importing", importing);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != IMPORT) return;
        String model = importing;
        importing = null;
        if (model == null || result != RESULT_OK || data == null || data.getData() == null) return;
        web.evaluateJavascript("window.sealImportStatus?.('正在校验模型…')", null);
        new Thread(() -> {
            String message;
            try (var input = getContentResolver().openInputStream(data.getData())) {
                models.install(model, input);
                message = "模型已导入，可离线使用";
            } catch (Exception error) {
                Log.w("SealDojo", "模型导入失败", error);
                message = "导入失败，请选择该选项对应的 ONNX 模型";
            }
            String script = "window.sealImportStatus?.(" + JSONObject.quote(message) + ")";
            runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(script, null); });
        }, "seal-model-import").start();
    }

    @Override protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.dispatchEvent(new Event('seal-pause'))", null);
        web.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override protected void onDestroy() {
        web.removeJavascriptInterface("SealAndroid");
        web.destroy();
        super.onDestroy();
    }

    public final class Bridge {
        @JavascriptInterface public boolean hasModel(String model) {
            return models.hasModel(model);
        }
        @JavascriptInterface public void importModel(String model) {
            if (!LocalModels.valid(model)) return;
            runOnUiThread(() -> {
                if (importing != null || isDestroyed()) return;
                importing = model;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                picker.setType("*/*");
                try {
                    startActivityForResult(picker, IMPORT);
                } catch (android.content.ActivityNotFoundException error) {
                    importing = null;
                    web.evaluateJavascript("window.sealImportStatus?.('手机上没有可用的文件选择器')", null);
                }
            });
        }
        @JavascriptInterface public String predict(String model, String jpeg) {
            long start = android.os.SystemClock.elapsedRealtime();
            try {
                if (jpeg.length() > 2_800_000) throw new IllegalArgumentException("画面过大");
                var detection = models.predict(model, Base64.decode(jpeg, Base64.DEFAULT));
                return new JSONObject().put("detection", detection == null ? JSONObject.NULL : detection)
                    .put("ms", android.os.SystemClock.elapsedRealtime() - start).toString();
            } catch (Exception error) {
                Log.w("SealDojo", "本地识别失败", error);
                return "{\"error\":\"本地识别失败，请确认当前模型已导入\"}";
            }
        }
    }
}
