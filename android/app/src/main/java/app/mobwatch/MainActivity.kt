package app.mobwatch

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.IOException

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private lateinit var settings: Settings
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        settings = Settings(this)
        web = WebView(this)
        root = FrameLayout(this).apply { addView(web, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT) }
        setContentView(root)
        val night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        applyDark(night)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val i = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = "$userAgentString MobWatch/1.0"
        }
        web.addJavascriptInterface(Bridge(), "MobWatchNative")
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url
                if (u.host != WebViewAssetLoader.DEFAULT_DOMAIN) return null
                val path = u.encodedPath.orEmpty()
                if (path.startsWith(API)) return callServer(path.removePrefix(API) + (u.encodedQuery?.let { "?$it" } ?: ""))
                return assets.shouldInterceptRequest(u)
            }

            // The app only ever shows its own page. News links open in the browser.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                openOutside(request)
                return true
            }
        }
        onBackPressedDispatcher.addCallback(this) {
            web.evaluateJavascript("window.goBack ? goBack() : false") { if (it != "true") finish() }
        }
        if (settings.alerts) AlertWorker.schedule(this)
        web.loadUrl(pageFor(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.hasExtra(EXTRA_ID)) web.loadUrl(pageFor(intent))
    }

    override fun onResume() { super.onResume(); web.onResume() }
    override fun onPause() { web.onPause(); super.onPause() }
    override fun onDestroy() { root.removeView(web); web.destroy(); super.onDestroy() }

    private fun pageFor(intent: Intent): String {
        val id = intent.getLongExtra(EXTRA_ID, 0)
        return if (id > 0) "$PAGE#incident=$id" else PAGE
    }

    private fun openOutside(request: WebResourceRequest) {
        val scheme = request.url.scheme
        if (scheme != "https" && scheme != "http") return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_browser, Toast.LENGTH_SHORT).show()
        }
    }

    /** Runs on a WebView background thread. */
    private fun callServer(pathAndQuery: String): WebResourceResponse {
        if (settings.url.isEmpty()) return reply(503, "No server set")
        return try {
            val c = settings.open(pathAndQuery)
            val code = c.responseCode
            val body = (if (code < 400) c.inputStream else c.errorStream) ?: ByteArrayInputStream(ByteArray(0))
            if (code in 300..399) reply(502, "Redirected")
            else WebResourceResponse("application/json", "utf-8", code, "Server", mapOf("Cache-Control" to "no-store"), body)
        } catch (_: IOException) {
            reply(502, "Unreachable")
        } catch (_: RuntimeException) { // malformed address
            reply(502, "Bad address")
        }
    }

    private fun reply(code: Int, reason: String) =
        WebResourceResponse("application/json", "utf-8", code, reason, emptyMap(), ByteArrayInputStream("{}".toByteArray()))

    private fun applyDark(dark: Boolean) {
        root.setBackgroundColor(Color.parseColor(if (dark) "#191919" else "#FFFFFF"))
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    /** Called from the page. Only our own bundled page is ever loaded, so only it can reach this. */
    inner class Bridge {
        @JavascriptInterface fun getSettings(): String = settings.toJson()

        @JavascriptInterface fun saveSettings(json: String) {
            settings.save(json)
            runOnUiThread {
                if (settings.alerts && settings.url.isNotEmpty()) {
                    if (Build.VERSION.SDK_INT >= 33) askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
                    AlertWorker.schedule(this@MainActivity)
                } else AlertWorker.cancel(this@MainActivity)
            }
        }

        @JavascriptInterface fun setDark(dark: Boolean) = runOnUiThread { applyDark(dark) }
    }

    companion object {
        const val EXTRA_ID = "incident"
        private const val PAGE = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}/assets/www/index.html"
        private const val API = "/assets/www/api/"
    }
}
