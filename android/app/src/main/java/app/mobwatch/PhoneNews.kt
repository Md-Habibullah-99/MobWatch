package app.mobwatch

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Runs the phone's news reader without a screen, for alerts when no server is set. */
object PhoneNews {
    /** Blocks until done. Returns the same JSON as the server's /api/alerts, or null if it failed. */
    fun check(context: Context, settings: Settings): String? {
        val done = CountDownLatch(1)
        val main = Handler(Looper.getMainLooper())
        var result: String? = null
        var web: WebView? = null
        main.post {
            try {
                val content = WebContent(context, settings)
                web = WebView(context).apply {
                    WebContent.prepare(this)
                    addJavascriptInterface(object {
                        @JavascriptInterface fun getSettings(): String = settings.toJson()
                        @JavascriptInterface fun backgroundDone(json: String) {
                            result = json.ifEmpty { null }
                            done.countDown()
                        }
                    }, "MobWatchNative")
                    webViewClient = object : WebViewClient() {
                        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = content.answer(request)
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
                        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                            done.countDown()
                            return true
                        }
                    }
                    loadUrl("${WebContent.ROOT}worker.html")
                }
            } catch (_: RuntimeException) { // the system browser is missing or being updated
                done.countDown()
            }
        }
        done.await(5, TimeUnit.MINUTES)
        main.post { web?.destroy() }
        return result
    }
}
