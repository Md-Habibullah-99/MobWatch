package app.mobwatch

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** What the person chose in the settings dialog, plus how far alerts have got. */
class Settings(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    val url get() = prefs.getString("url", "")!!
    val alerts get() = prefs.getBoolean("alerts", false)
    val group get() = prefs.getString("group", "")!!
    val country get() = prefs.getString("country", "")!!
    val minKilled get() = prefs.getInt("minKilled", 0)
    var cursor
        get() = prefs.getLong("cursor", -1)
        set(v) = prefs.edit().putLong("cursor", v).apply()

    fun toJson(): String = JSONObject()
        .put("url", url).put("alerts", alerts).put("group", group)
        .put("country", country).put("minKilled", minKilled).put("cursor", cursor).toString()

    fun save(json: String) {
        val o = JSONObject(json)
        val newUrl = o.optString("url").trim().trimEnd('/')
        prefs.edit().apply {
            // Incident numbers belong to one server, so start fresh when the server changes.
            if (newUrl != url) putLong("cursor", -1)
            putString("url", newUrl)
            putBoolean("alerts", o.optBoolean("alerts"))
            putString("group", o.optString("group"))
            putString("country", o.optString("country"))
            putInt("minKilled", o.optInt("minKilled"))
        }.apply()
    }

    fun open(pathAndQuery: String): HttpURLConnection =
        (URL("$url/api/$pathAndQuery").openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 30_000
            setRequestProperty("Accept", "application/json")
        }
}
