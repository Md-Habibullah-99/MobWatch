package app.mobwatch

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Looks for new incidents, on the server or directly, every 15 minutes, the shortest interval Android allows. */
class AlertWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val s = Settings(applicationContext)
        if (!s.alerts) return Result.success()
        return try {
            val o = JSONObject((if (s.url.isEmpty()) fromPhone(s) else fromServer(s)) ?: return Result.success())
            val cursor = o.getLong("cursor")
            val list = o.getJSONArray("incidents")
            // A smaller number means the server's database was reset.
            if (cursor >= s.cursor) show((0 until list.length()).map { list.getJSONObject(it) })
            s.cursor = cursor
            Result.success()
        } catch (_: IOException) {
            Result.success() // offline or server down: the next run picks up where this one stopped
        } catch (_: JSONException) {
            Result.success()
        }
    }

    /** The first call only learns where the list ends, so old news never triggers alerts. */
    private fun fromServer(s: Settings): String? {
        val after = if (s.cursor >= 0) "after=${s.cursor}&" else ""
        val c = s.open("alerts?${after}group=${Uri.encode(s.group)}&country=${Uri.encode(s.country)}&minKilled=${s.minKilled}")
        return if (c.responseCode == 200) c.inputStream.bufferedReader().use { it.readText() } else null
    }

    /** While the app is open it loads the news itself, and both must not save at the same time. */
    private fun fromPhone(s: Settings): String? =
        if (MainActivity.visible) null else PhoneNews.check(applicationContext, s)

    private fun show(list: List<JSONObject>) {
        val ctx = applicationContext
        if (list.isEmpty()) return
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val nm = NotificationManagerCompat.from(ctx)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, ctx.getString(R.string.channel_name), NotificationManager.IMPORTANCE_DEFAULT))
        if (list.size <= 3) {
            for (i in list) {
                val id = i.getLong("id")
                val killed = i.optInt("killed", 0)
                val line = (if (killed > 0) "$killed killed, " else "") + i.getString("place")
                nm.notify(id.toInt(), build(i.getString("title"), line, id))
            }
        } else {
            val text = list.take(6).joinToString("\n") { "• ${it.getString("title")}" }
            nm.notify(SUMMARY, build(ctx.getString(R.string.many_new, list.size), text, 0))
        }
    }

    private fun build(title: String, text: String, incident: Long) =
        NotificationCompat.Builder(applicationContext, CHANNEL)
            .setSmallIcon(R.drawable.ic_notify)
            .setColor(0xFFD6303A.toInt())
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(
                PendingIntent.getActivity(
                    applicationContext, incident.toInt(),
                    Intent(applicationContext, MainActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                        .apply { if (incident > 0) putExtra(MainActivity.EXTRA_ID, incident) },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            .build()

    companion object {
        private const val CHANNEL = "incidents"
        private const val SUMMARY = -1
        private const val WORK = "alerts"

        fun schedule(context: Context) {
            val work = PeriodicWorkRequestBuilder<AlertWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, work)
        }

        fun cancel(context: Context) { WorkManager.getInstance(context).cancelUniqueWork(WORK) }
    }
}
