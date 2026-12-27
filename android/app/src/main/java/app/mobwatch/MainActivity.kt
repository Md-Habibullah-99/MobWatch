package app.mobwatch

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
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

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private lateinit var settings: Settings
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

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

        val content = WebContent(this, settings)
        WebContent.prepare(web)
        web.addJavascriptInterface(Bridge(), "MobWatchNative")
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = content.answer(request)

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

    override fun onResume() { super.onResume(); visible = true; web.onResume() }
    override fun onPause() { visible = false; web.onPause(); super.onPause() }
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
                if (settings.alerts) {
                    if (Build.VERSION.SDK_INT >= 33) askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
                    AlertWorker.schedule(this@MainActivity)
                } else AlertWorker.cancel(this@MainActivity)
            }
        }

        /** The page has shown everything up to here, so alerts can skip it. */
        @JavascriptInterface fun setCursor(id: Double) { if (settings.url.isEmpty()) settings.cursor = id.toLong() }

        @JavascriptInterface fun setDark(dark: Boolean) = runOnUiThread { applyDark(dark) }
    }

    companion object {
        const val EXTRA_ID = "incident"
        private const val PAGE = "${WebContent.ROOT}index.html"

        @Volatile var visible = false
            private set
    }
}
