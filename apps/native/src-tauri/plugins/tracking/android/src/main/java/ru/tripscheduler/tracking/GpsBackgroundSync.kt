package ru.tripscheduler.tracking

import android.content.Context
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

internal object GpsBackgroundSync {
    @Volatile private var blocked: Boolean? = null
    @Volatile private var revision = 0L
    private fun preferences(context: Context) =
        context.getSharedPreferences("tracking_native_sync_state", Context.MODE_PRIVATE)

    // Fail closed until the first WebView hand-off, including after an app upgrade.
    private fun offline(context: Context) = blocked ?: preferences(context).getBoolean("offline", true)

    @Synchronized fun setOffline(context: Context, offline: Boolean) {
        if (offline) {
            blocked = true
            revision++
            val connection = GpsSyncEngine.connection
            Thread { runCatching { connection?.disconnect() } }.start()
        }
        check(preferences(context).edit().putBoolean("offline", offline).commit())
        blocked = offline
    }

    @Volatile private var config: JSONObject? = null
    @Volatile var needsAuth = false
        private set
    @Volatile var error: String? = null
        private set
    @Volatile var droppedCount = 0
        private set
    @Volatile var duplicateCount = 0
        private set
    @Volatile var lastSyncAt: Long? = null
        private set
    private val inFlight = AtomicBoolean(false)
    val syncing: Boolean get() = inFlight.get()
    @Volatile private var executor: java.util.concurrent.ScheduledExecutorService? = null
    fun configured(owner: String?): Boolean = owner != null && config?.optString("ownerId") == owner
    @Synchronized fun configure(context: Context, value: JSONObject?) {
        needsAuth = false
        droppedCount = 0
        duplicateCount = 0
        if (value == null) { config = null; lastSyncAt = null }
        GpsSyncConfig.save(context, value)
        config = value
        lastSyncAt = value?.optString("ownerId")?.let { savedSyncTime(context, it) }
        error = null
        if (value == null) {
            val connection = GpsSyncEngine.connection
            Thread { runCatching { connection?.disconnect() } }.start()
        }
        else if (TrackingService.isRunning) { start(context); executor?.execute { sync(context) } }
    }
    private fun savedSyncTime(context: Context, owner: String): Long? = context.getSharedPreferences("tracking_native_sync_state", Context.MODE_PRIVATE).getLong("lastSync:$owner", 0L).takeIf { it > 0L }
    private fun recordStored(context: Context, owner: String) {
        val now = System.currentTimeMillis()
        lastSyncAt = now
        preferences(context).edit().putLong("lastSync:$owner", now).apply()
    }
    @Synchronized fun start(context: Context) {
        if (config == null) try { config = GpsSyncConfig.load(context) } catch (_: Exception) { needsAuth = true; error = "Не удалось прочитать ключ отправки GPS. Откройте приложение и войдите в аккаунт." }
        config?.optString("ownerId")?.let { lastSyncAt = savedSyncTime(context, it) }
        if (executor != null) return
        executor = Executors.newSingleThreadScheduledExecutor().apply { scheduleWithFixedDelay({ sync(context.applicationContext) }, 0, 60, TimeUnit.SECONDS) }
    }
    @Synchronized fun stop() {
        executor?.shutdownNow(); executor = null
        val connection = GpsSyncEngine.connection
        Thread { runCatching { connection?.disconnect() } }.start()
    }
    fun sync(context: Context): Int {
        val version = revision
        if (offline(context)) return 0
        val captured = config ?: return 0
        fun allowed() = config === captured && revision == version && !offline(context)
        if (!inFlight.compareAndSet(false, true)) return 0
        return try {
            val engine = GpsSyncEngine(
                { owner -> TrackingService.journalRows(context, owner) },
                { owner, ids -> TrackingService.acknowledgeBuffer(context, ids, owner) },
                { if (allowed()) captured.optString("ownerId") else null },
                { config, body -> GpsSyncEngine.post(config, body, ::allowed) }
            )
            try {
                engine.run(captured).also { if (allowed()) error = null }
            } finally {
                if (allowed()) {
                    if (engine.storedCount > 0) recordStored(context, captured.getString("ownerId"))
                    droppedCount += engine.droppedCount
                    duplicateCount += engine.duplicateCount
                }
            }
        } catch (failure: Exception) {
            if (allowed()) {
                if (failure is SecurityException) needsAuth = true
                error = "${failure.message ?: "Не удалось отправить GPS"}. Точки сохранены на устройстве."
            }
            0
        } finally { inFlight.set(false) }
    }
}
