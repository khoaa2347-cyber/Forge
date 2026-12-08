package com.example

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.example.ui.theme.MyApplicationTheme
import java.io.File
import java.io.IOException

class MainActivity : ComponentActivity() {

  private var gameWebView: WebView? = null
  private var isImmersiveFullscreen: Boolean = true

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    ensureWebViewCacheDirectories(this)
    enableEdgeToEdge()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      window.attributes =
        window.attributes.apply {
          layoutInDisplayCutoutMode =
            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
    }

    applyFullscreenMode(true)

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val webView = gameWebView
          if (webView != null) {
            webView.evaluateJavascript("window.handleAndroidBack && window.handleAndroidBack();", null)
          }
        }
      },
    )

    setContent {
      MyApplicationTheme {
        GameWebViewScreen(
          onWebViewReady = { webView -> gameWebView = webView },
          bridge = AndroidGameBridge(),
        )
      }
    }
  }

  override fun onResume() {
    super.onResume()
    gameWebView?.onResume()
    applyFullscreenMode(isImmersiveFullscreen)
  }

  override fun onPause() {
    gameWebView?.evaluateJavascript("window.saveGameNow && window.saveGameNow();", null)
    gameWebView?.onPause()
    super.onPause()
  }

  override fun onDestroy() {
    val webView = gameWebView
    gameWebView = null
    if (webView != null) {
      (webView.parent as? ViewGroup)?.removeView(webView)
      webView.stopLoading()
      webView.destroy()
    }
    super.onDestroy()
  }

  private fun applyFullscreenMode(enabled: Boolean) {
    isImmersiveFullscreen = enabled
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    if (enabled) {
      controller.systemBarsBehavior =
        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      controller.hide(WindowInsetsCompat.Type.systemBars())
      window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    } else {
      controller.show(WindowInsetsCompat.Type.systemBars())
    }
  }

  inner class AndroidGameBridge {
    @JavascriptInterface
    fun setFullscreen(enabled: Boolean) {
      runOnUiThread { applyFullscreenMode(enabled) }
    }

    @JavascriptInterface
    fun isFullscreen(): Boolean = isImmersiveFullscreen

    @JavascriptInterface
    fun isAndroidApp(): Boolean = true

    @JavascriptInterface
    fun saveSettingsJson(json: String?) {
      if (json.isNullOrBlank()) return
      getSharedPreferences("tho_ren_settings_prefs", Context.MODE_PRIVATE)
        .edit()
        .putString("settings_json", json)
        .apply()
    }

    @JavascriptInterface
    fun loadSettingsJson(): String {
      return getSharedPreferences("tho_ren_settings_prefs", Context.MODE_PRIVATE)
        .getString("settings_json", "") ?: ""
    }

    @JavascriptInterface
    fun vibrate(durationMs: Long, amplitude: Int) {
      val clampedDuration = durationMs.coerceIn(8L, 250L)
      val clampedAmp = amplitude.coerceIn(1, 255)
      try {
        val vibrator =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val mgr = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            mgr?.defaultVibrator
          } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
          }
        if (vibrator != null && vibrator.hasVibrator()) {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator.vibrate(VibrationEffect.createOneShot(clampedDuration, clampedAmp))
          } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(clampedDuration)
          }
        }
      } catch (_: SecurityException) {
      }
    }
  }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun GameWebViewScreen(
  onWebViewReady: (WebView) -> Unit,
  bridge: MainActivity.AndroidGameBridge,
) {
  Box(modifier = Modifier.fillMaxSize().background(ComposeColor.Black)) {
    AndroidView(
      modifier = Modifier.fillMaxSize(),
      factory = { context ->
        ensureWebViewCacheDirectories(context)
        WebView(context).apply {
          setBackgroundColor(Color.BLACK)
          overScrollMode = View.OVER_SCROLL_NEVER
          isHapticFeedbackEnabled = true

          settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            useWideViewPort = true
            loadWithOverviewMode = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            cacheMode = WebSettings.LOAD_DEFAULT
          }

          addJavascriptInterface(bridge, "AndroidBridge")

          webChromeClient = WebChromeClient()
          webViewClient =
            object : WebViewClient() {
              override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?,
              ): WebResourceResponse? {
                val url = request?.url ?: return null
                if (url.host == "appassets.androidplatform.net") {
                  val path = url.path?.removePrefix("/") ?: return null
                  if (path.startsWith("assets/")) {
                    val assetPath = path.removePrefix("assets/")
                    return try {
                      val inputStream = context.assets.open(assetPath)
                      val mime = guessMimeType(assetPath)
                      val headers = mapOf(
                        "Access-Control-Allow-Origin" to "*",
                        "Cache-Control" to "no-store, no-cache, must-revalidate",
                        "Pragma" to "no-cache",
                      )
                      WebResourceResponse(mime, "UTF-8", 200, "OK", headers, inputStream)
                    } catch (_: IOException) {
                      WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
                    }
                  }
                }
                return super.shouldInterceptRequest(view, request)
              }
            }

          loadUrl("https://appassets.androidplatform.net/assets/index.html")
          onWebViewReady(this)
        }
      },
    )
  }
}

private fun guessMimeType(path: String): String {
  return when {
    path.endsWith(".html", ignoreCase = true) -> "text/html"
    path.endsWith(".js", ignoreCase = true) || path.endsWith(".mjs", ignoreCase = true) ->
      "application/javascript"
    path.endsWith(".css", ignoreCase = true) -> "text/css"
    path.endsWith(".json", ignoreCase = true) -> "application/json"
    path.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
    path.endsWith(".png", ignoreCase = true) -> "image/png"
    path.endsWith(".jpg", ignoreCase = true) || path.endsWith(".jpeg", ignoreCase = true) ->
      "image/jpeg"
    path.endsWith(".glb", ignoreCase = true) -> "model/gltf-binary"
    path.endsWith(".gltf", ignoreCase = true) -> "model/gltf+json"
    path.endsWith(".woff2", ignoreCase = true) -> "font/woff2"
    path.endsWith(".ttf", ignoreCase = true) -> "font/ttf"
    path.endsWith(".wav", ignoreCase = true) -> "audio/wav"
    path.endsWith(".mp3", ignoreCase = true) -> "audio/mpeg"
    path.endsWith(".ogg", ignoreCase = true) -> "audio/ogg"
    else -> "application/octet-stream"
  }
}

private fun ensureWebViewCacheDirectories(context: Context) {
  try {
    val cacheRoot = context.cacheDir ?: return
    if (!cacheRoot.exists()) {
      cacheRoot.mkdirs()
    }
    val cacheTargets = listOf(
      File(cacheRoot, "WebView/Default/HTTP Cache/Cache_Data"),
      File(cacheRoot, "WebView/Default/HTTP Cache/Code Cache/js"),
      File(cacheRoot, "WebView/Default/HTTP Cache/Code Cache/wasm"),
    )
    for (target in cacheTargets) {
      val chain = mutableListOf<File>()
      var cur: File? = target
      while (cur != null && cur != cacheRoot) {
        chain.add(cur)
        cur = cur.parentFile
      }
      for (node in chain.asReversed()) {
        if (node.exists() && !node.isDirectory) {
          node.delete()
        }
      }
      if (!target.exists()) {
        target.mkdirs()
      }
    }
  } catch (_: SecurityException) {
  }
}
