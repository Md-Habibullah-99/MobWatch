package app.mobwatch

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream

/** Serves the bundled pages, the person's own server and the GDELT news files to a WebView. */
class WebContent(context: Context, private val settings: Settings) {
    private val assets = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context)).build()

    /** Runs on a WebView background thread, so waiting for the network is fine. */
    fun answer(request: WebResourceRequest): WebResourceResponse? {
        val u = request.url
        if (u.host != WebViewAssetLoader.DEFAULT_DOMAIN) return null
        val path = u.encodedPath.orEmpty()
        return when {
            path.startsWith(API) -> server(path.removePrefix(API) + (u.encodedQuery?.let { "?$it" } ?: ""))
            path.startsWith(NEWS) -> news(path.removePrefix(NEWS))
            else -> assets.shouldInterceptRequest(u)
        }
    }

    private fun server(pathAndQuery: String): WebResourceResponse {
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

    /** "20261225123000" becomes that quarter hour's event file, unzipped. */
    private fun news(name: String): WebResourceResponse {
        val list = name == "lastupdate.txt" || name == "lastupdate-translation.txt"
        if (!list && !FILE.matches(name)) return reply(404, "Unknown file")
        var c: HttpURLConnection? = null
        return try {
            c = (URL(if (list) "$GDELT/$name" else "$GDELT/$name.export.CSV.zip").openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
            }
            if (c.responseCode != 200) return reply(if (c.responseCode == 404) 404 else 502, "News file")
            val bytes = c.inputStream.use { raw ->
                if (list) raw.readBytes() else ZipInputStream(raw).run { nextEntry ?: throw IOException("empty zip"); readBytes() }
            }
            WebResourceResponse("text/plain", "utf-8", 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(bytes))
        } catch (_: IOException) {
            reply(502, "Unreachable")
        } finally {
            c?.disconnect()
        }
    }

    private fun reply(code: Int, reason: String) =
        WebResourceResponse("application/json", "utf-8", code, reason, emptyMap(), ByteArrayInputStream("{}".toByteArray()))

    companion object {
        const val ROOT = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}/assets/www/"
        private const val API = "/assets/www/api/"
        private const val NEWS = "/assets/www/gdelt/"
        private const val GDELT = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv2"
        private val FILE = Regex("""\d{14}(\.translation)?""")

        @SuppressLint("SetJavaScriptEnabled")
        fun prepare(web: WebView) = web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = "$userAgentString MobWatch/1.1"
        }
    }
}
