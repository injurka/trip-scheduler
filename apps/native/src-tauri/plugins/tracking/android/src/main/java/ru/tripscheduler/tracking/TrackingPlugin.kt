package ru.tripscheduler.tracking

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.location.Location
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import android.graphics.Color
import androidx.core.view.WindowCompat
import com.google.firebase.messaging.FirebaseMessaging
import app.tauri.annotation.Command
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@TauriPlugin(
    permissions = [
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "postNotification"),
        Permission(strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE], alias = "exportStorage")
    ]
)
class TrackingPlugin(private val activity: Activity) : Plugin(activity) {

    private val ioExecutor = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val syncExecutor = java.util.concurrent.Executors.newSingleThreadExecutor()
    private var safeArea: WebViewSafeArea? = null

    override fun load(webView: WebView) {
        safeArea?.dispose()
        safeArea = WebViewSafeArea(webView) { area ->
            triggerObject(SAFE_AREA_EVENT, area)
        }
    }

    @Command
    override fun registerListener(invoke: Invoke) {
        val needsSafeArea = invoke.getArgs().getString("event") == SAFE_AREA_EVENT
        super.registerListener(invoke)
        if (needsSafeArea) activity.runOnUiThread { safeArea?.refresh() }
    }

    override fun onResume() {
        safeArea?.refresh()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        safeArea?.refresh()
    }

    override fun onDestroy(activity: AppCompatActivity) {
        safeArea?.dispose()
        safeArea = null
    }

    init {
        onPushTokenChanged = { token ->
            try {
                val payload = JSObject()
                payload.put("token", token)
                trigger("pushTokenUpdated", payload)
            } catch (e: Exception) {
                android.util.Log.w("TrackingPlugin", "Failed to forward refreshed FCM token", e)
            }
        }

        // Передача координат из фонового сервиса в WebView (когда активно)
        TrackingService.onLocationReceived = { location ->
            try {
                trigger("locationUpdate", locationToJs(location))
            } catch (e: Exception) {
                android.util.Log.w("TrackingPlugin", "Failed to trigger locationUpdate event", e)
            }
        }

        // Передача изменения состояния (например, при нажатии «Остановить» в шторке)
        TrackingService.onStateChanged = { running ->
            try {
                val obj = JSObject()
                obj.put("running", running)
                trigger("trackingStateChanged", obj)
            } catch (e: Exception) {
                android.util.Log.w("TrackingPlugin", "Failed to trigger trackingStateChanged event", e)
            }
        }
    }

    @Command
    fun startTracking(invoke: Invoke) {
        try {
            val ownerId = invoke.getArgs().getString("ownerId") ?: error("Missing GPS owner")
            val sessionId = invoke.getArgs().getString("sessionId") ?: error("Missing GPS session")
            java.util.UUID.fromString(ownerId)
            java.util.UUID.fromString(sessionId)
            TrackingService.markExplicitlyStopped(activity.applicationContext, false)
            val intent = Intent(activity, TrackingService::class.java).apply {
                action = TrackingService.ACTION_START
                putExtra("ownerId", ownerId)
                putExtra("sessionId", sessionId)
            }
            ContextCompat.startForegroundService(activity, intent)
            invoke.resolveObject(true)
        } catch (e: Exception) {
            android.util.Log.e("TrackingPlugin", "Failed to start tracking service", e)
            invoke.reject("Failed to start tracking service: ${e.message}")
        }
    }

    @Command
    fun stopTracking(invoke: Invoke) {
        try {
            TrackingService.markExplicitlyStopped(activity.applicationContext, true)
            val intent = Intent(activity, TrackingService::class.java).apply {
                action = TrackingService.ACTION_STOP
            }
            activity.stopService(intent)
            invoke.resolveObject(true)
        } catch (e: Exception) {
            android.util.Log.e("TrackingPlugin", "Failed to stop tracking service", e)
            invoke.reject("Failed to stop tracking service: ${e.message}")
        }
    }

    @Command
    fun isTrackingRunning(invoke: Invoke) {
        invoke.resolveObject(TrackingService.isRunning)
    }

    @Command
    fun getBufferedLocations(invoke: Invoke) {
        val appContext = activity.applicationContext
        ioExecutor.execute {
            try {
                val locations = TrackingService.drainBuffer(appContext, invoke.getArgs().getString("ownerId") ?: error("Missing GPS owner"))
                invoke.resolveObject(locations.map { locationToMap(it) })
            } catch (e: Exception) {
                invoke.reject("Failed to read GPS buffer: ${e.message}")
            }
        }
    }

    @Command
    fun acknowledgeBufferedLocations(invoke: Invoke) {
        val clientPointIds = try {
            val values = invoke.getArgs().getJSONArray("clientPointIds")
            (0 until values.length()).map { values.getString(it) }.toSet()
        } catch (e: Exception) {
            invoke.reject("Failed to acknowledge GPS buffer: ${e.message}")
            return
        }
        val appContext = activity.applicationContext
        ioExecutor.execute {
            try {
                TrackingService.acknowledgeBuffer(appContext, clientPointIds, invoke.getArgs().getString("ownerId") ?: error("Missing GPS owner"))
                invoke.resolveObject(true)
            } catch (e: Exception) {
                invoke.reject("Failed to acknowledge GPS buffer: ${e.message}")
            }
        }
    }

    @Command
    fun setTrackingMode(invoke: Invoke) {
        try { TrackingService.setRecordingMode(activity.applicationContext, invoke.getArgs().getString("mode")); invoke.resolveObject(true) }
        catch (error: Exception) { invoke.reject("Не удалось изменить режим GPS: ${error.message}") }
    }

    @Command
    fun setTrackingOffline(invoke: Invoke) {
        try {
            GpsBackgroundSync.setOffline(activity.applicationContext, invoke.getArgs().getBoolean("offline"))
            invoke.resolveObject(true)
        } catch (failure: Exception) {
            invoke.reject("Не удалось сохранить режим отправки GPS: ${failure.message}")
        }
    }

    @Command
    fun syncTrackingNow(invoke: Invoke) {
        val context = activity.applicationContext
        syncExecutor.execute { invoke.resolveObject(GpsBackgroundSync.sync(context)) }
    }

    @Command
    fun configureTracking(invoke: Invoke) {
        val context = activity.applicationContext
        val config = invoke.getArgs().optJSONObject("config")
        ioExecutor.execute {
            try {
                if (config != null) {
                    java.util.UUID.fromString(config.getString("ownerId"))
                    require(config.getString("syncToken").length in 64..200)
                    val activeOwner = TrackingService.ownerId(context)
                    check(!TrackingService.isRunning || activeOwner == config.getString("ownerId")) { "Stop the previous owner's recording first" }
                }
                GpsBackgroundSync.configure(context, config)
                invoke.resolveObject(true)
            } catch (error: Exception) { invoke.reject("Не удалось настроить отправку GPS: ${error.message}") }
        }
    }

    @Command
    fun getLocalTrackingPoints(invoke: Invoke) {
        val context = activity.applicationContext
        val args = invoke.getArgs()
        ioExecutor.execute {
            try {
                val replay = if (args.isNull("replaySession")) null else args.getString("replaySession")
                val limit = if (replay == null) 100_000 else 500
                val points = TrackingService.drainBuffer(context, args.getString("ownerId"), limit, args.getLong("from"), args.getLong("until"), replay)
                invoke.resolveObject(points.map { locationToMap(it) })
            } catch (error: Exception) { invoke.reject("Не удалось прочитать локальный GPS: ${error.message}") }
        }
    }

    @Command
    fun getPushToken(invoke: Invoke) {
        try {
            FirebaseMessaging.getInstance().token
                .addOnSuccessListener { token ->
                    activity.getSharedPreferences(PUSH_PREFERENCES, Context.MODE_PRIVATE)
                        .edit()
                        .putString(PUSH_TOKEN_KEY, token)
                        .apply()
                    invoke.resolveObject(token)
                }
                .addOnFailureListener { error ->
                    android.util.Log.w("TrackingPlugin", "Could not obtain FCM token", error)
                    invoke.reject("Не удалось получить FCM-токен: ${error.message ?: error.javaClass.simpleName}")
                }
        } catch (e: Exception) {
            android.util.Log.w("TrackingPlugin", "FCM SDK is unavailable", e)
            invoke.reject("FCM не настроен для этой Android-сборки")
        }
    }

    @Command
    override fun checkPermissions(invoke: Invoke) {
        val context = activity.applicationContext
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager

        val hasLocation = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED

        val hasNotification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }

        val isBatteryIgnored = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pm.isIgnoringBatteryOptimizations(context.packageName)
        } else {
            true
        }

        val hasActivityRecognition = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.ACTIVITY_RECOGNITION
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }

        ioExecutor.execute {
        try {
        val ret = JSObject()
        ret.put("location", hasLocation)
        ret.put("notifications", hasNotification)
        ret.put("batteryOptimizationsIgnored", isBatteryIgnored)
        ret.put("activityRecognition", hasActivityRecognition)
        val owner = TrackingService.ownerId(context)
        val session = TrackingService.sessionId(context)
        ret.put("ownerId", owner)
        ret.put("sessionId", session)
        ret.put("sessionStartedAt", TrackingService.sessionStartedAt(context))
        ret.put("unsentCount", owner?.let { TrackingService.unsentCount(context, it) } ?: 0)
        ret.put("nativeSyncConfigured", GpsBackgroundSync.configured(owner))
        ret.put("nativeNeedsAuth", GpsBackgroundSync.needsAuth)
        ret.put("nativeSyncError", GpsBackgroundSync.error)
        ret.put("nativeDropped", GpsBackgroundSync.droppedCount)
        ret.put("nativeDuplicates", GpsBackgroundSync.duplicateCount)
        ret.put("nativeSyncing", GpsBackgroundSync.syncing)
        ret.put("recordingMode", TrackingService.recordingMode(context))
        ret.put("samplingIntervalMs", TrackingService.samplingInterval(context))
        ret.put("batteryUsedMah", TrackingService.batteryUsedMah(context))
        ret.put("lastSyncAt", GpsBackgroundSync.lastSyncAt)
        ret.put("damagedRecords", TrackingService.damagedRecords)
        ret.put("storageError", TrackingService.storageError)
        ret.put("pendingWrites", TrackingService.pendingWrites)
        ret.put("legacyQueuePreserved", TrackingService.legacyQueuePreserved)
        val health = owner?.let { TrackingService.sessionHealth(context, it, session) }
        ret.put("lastSavedTsUtc", health?.first)
        ret.put("oldestPendingTsUtc", health?.second)
        invoke.resolve(ret)
        } catch (error: Exception) { invoke.reject("Не удалось получить состояние GPS-хранилища: ${error.message}") }
        }
    }

    @Command
    fun requestNotificationPermission(invoke: Invoke) {
        if (hasNotificationPermission()) {
            invoke.resolveObject(true)
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissionForAlias("postNotification", invoke, "onNotificationPermissionResult")
        } else {
            invoke.resolveObject(hasNotificationPermission())
        }
    }

    @PermissionCallback
    private fun onNotificationPermissionResult(invoke: Invoke) {
        invoke.resolveObject(hasNotificationPermission())
    }

    private fun hasNotificationPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            NotificationManagerCompat.from(activity).areNotificationsEnabled()
        }
    }

    @SuppressLint("MissingPermission")
    @Command
    fun requestActivityPermission(invoke: Invoke) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            // До Android 10 разрешение не нужно: Activity Recognition доступен сразу
            invoke.resolveObject(true)
            return
        }

        val hasActivityRecognition = ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.ACTIVITY_RECOGNITION
        ) == PackageManager.PERMISSION_GRANTED

        if (hasActivityRecognition) {
            invoke.resolveObject(true)
            return
        }

        ActivityCompat.requestPermissions(
            activity,
            arrayOf(Manifest.permission.ACTIVITY_RECOGNITION),
            90212
        )
        invoke.resolveObject(true)
    }

    @SuppressLint("BatteryLife")
    @Command
    fun requestIgnoreBatteryOptimizations(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val pm = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
            if (!pm.isIgnoringBatteryOptimizations(activity.packageName)) {
                try {
                    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                        data = Uri.parse("package:${activity.packageName}")
                    }
                    activity.startActivity(intent)
                    invoke.resolveObject(true)
                    return
                } catch (e: Exception) {
                    try {
                        val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                        activity.startActivity(intent)
                        invoke.resolveObject(true)
                        return
                    } catch (e2: Exception) {
                        invoke.reject("Failed to open battery settings: ${e2.message}")
                        return
                    }
                }
            }
        }
        invoke.resolveObject(true)
    }

    @Command
    fun openAppSettings(invoke: Invoke) {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", activity.packageName, null)
            }
            activity.startActivity(intent)
            invoke.resolveObject(true)
        } catch (e: Exception) {
            invoke.reject("Failed to open app settings: ${e.message}")
        }
    }

    @Command
    fun installApk(invoke: Invoke) {
        try {
            val path = invoke.getArgs().getString("path")
            val apk = File(path)
            if (!apk.isFile) {
                invoke.reject("Downloaded APK does not exist")
                return
            }

            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                apk,
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            invoke.resolveObject(true)
        } catch (e: Exception) {
            android.util.Log.e("TrackingPlugin", "Failed to open APK installer", e)
            invoke.reject("Failed to open APK installer: ${e.message}")
        }
    }

    @Command
    fun exportMemory(invoke: Invoke) {
        val args = invoke.getArgs()
        val fileName = args.getString("fileName") ?: return invoke.reject("Нет имени файла")
        val url = args.getString("url") ?: return invoke.reject("Нет адреса файла")
        val mimeType = args.getString("mimeType") ?: "application/octet-stream"
        if (fileName.contains('/') || fileName.contains('\\') || fileName == "." || fileName == "..") {
            invoke.reject("Некорректное имя файла")
            return
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && ContextCompat.checkSelfPermission(
                activity, Manifest.permission.WRITE_EXTERNAL_STORAGE
            ) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("exportStorage", invoke, "onExportStoragePermissionResult")
            return
        }
        Thread {
            try {
                invoke.resolveObject(MemoryExporter.save(activity.applicationContext, url, fileName, mimeType))
            } catch (e: Exception) {
                invoke.reject("Не удалось сохранить воспоминание: ${e.message}")
            }
        }.start()
    }

    @Command
    fun memoryUpload(invoke: Invoke) {
        val args = invoke.getArgs()
        try {
            when (args.getString("operation")) {
                "stage" -> {
                    Thread {
                        try { MemoryUploadFiles.append(activity.applicationContext, args.getJSONObject("payload")); invoke.resolveObject(true) }
                        catch (e: Exception) { invoke.reject(e.message ?: "Не удалось подготовить файл") }
                    }.start()
                    return
                }
                "start" -> {
                    check(hasNotificationPermission()) { "Разрешите уведомления для фоновой загрузки" }
                    MemoryUploadService.start(activity.applicationContext, args.getJSONObject("payload"))
                }
                "cancel" -> MemoryUploadService.cancelItem(activity.applicationContext, args.getJSONObject("payload").getString("id"))
                "stop" -> MemoryUploadService.cancelAll()
                "status" -> {
                    val status = MemoryUploadService.status()
                    val result = JSObject()
                    status.keys().forEach { key -> result.put(key, status.get(key)) }
                    invoke.resolve(result)
                    return
                }
                else -> throw IllegalArgumentException("Unknown operation")
            }
            invoke.resolveObject(true)
        } catch (e: Exception) { invoke.reject(e.message ?: "Ошибка фоновой загрузки") }
    }

    @Command
    fun startMemoryExport(invoke: Invoke) {
        if (!hasNotificationPermission()) {
            invoke.reject("Разрешите уведомления для фонового скачивания")
            return
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && ContextCompat.checkSelfPermission(
                activity, Manifest.permission.WRITE_EXTERNAL_STORAGE
            ) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("exportStorage", invoke, "onBatchExportStoragePermissionResult")
            return
        }
        try {
            val files = invoke.getArgs().getJSONArray("files")
            MemoryExportService.start(activity.applicationContext, files)
            invoke.resolveObject(true)
        } catch (e: Exception) {
            invoke.reject("Не удалось начать скачивание: ${e.message}")
        }
    }

    @Command
    fun memoryExportStatus(invoke: Invoke) {
        val status = MemoryExportService.status()
        val result = JSObject()
        status.keys().forEach { key -> result.put(key, status.get(key)) }
        invoke.resolve(result)
    }

    @PermissionCallback
    private fun onBatchExportStoragePermissionResult(invoke: Invoke) {
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
            startMemoryExport(invoke)
        } else {
            invoke.reject("Разрешите сохранение файлов в память устройства и повторите скачивание")
        }
    }

    @PermissionCallback
    private fun onExportStoragePermissionResult(invoke: Invoke) {
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) {
            exportMemory(invoke)
        } else {
            invoke.reject("Разрешите сохранение файлов в память устройства и повторите скачивание")
        }
    }

    @Command
    fun exportTrackingGpx(invoke: Invoke) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("exportStorage", invoke, "onGpxStoragePermissionResult")
            return
        }
        val context = activity.applicationContext
        ioExecutor.execute {
            try {
                val args = invoke.getArgs()
                val name = args.getString("fileName")
                require(name.length <= 160 && name.matches(Regex("[A-Za-z0-9_.-]+\\.gpx"))) { "Invalid GPX name" }
                val contents = args.getString("contents")
                val path = saveToDownloads(context, name, contents.toByteArray(Charsets.UTF_8), "application/gpx+xml") ?: error("Не удалось сохранить GPX в Загрузки")
                invoke.resolveObject(path)
            } catch (error: Exception) { invoke.reject("Не удалось сохранить GPX: ${error.message}") }
        }
    }
    @PermissionCallback
    private fun onGpxStoragePermissionResult(invoke: Invoke) {
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) exportTrackingGpx(invoke)
        else invoke.reject("Разрешите сохранение файлов и повторите экспорт GPX")
    }

    @PermissionCallback
    private fun onKmzStoragePermissionResult(invoke: Invoke) {
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) openKmzInMapsMe(invoke)
        else invoke.reject("Разрешите сохранение файлов и повторите экспорт KMZ")
    }

    @Command
    fun openKmzInMapsMe(invoke: Invoke) {
        try {
            val args = invoke.getArgs()
            val fileName = args.getString("fileName") ?: "trip.kmz"
            val base64Data = args.getString("base64Data")
            if (base64Data.isNullOrBlank()) {
                invoke.reject("Данные файла отсутствуют")
                return
            }

            val bytes = Base64.decode(base64Data, Base64.DEFAULT)

            if (args.optBoolean("googleEarth", false)) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
                    ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissionForAlias("exportStorage", invoke, "onKmzStoragePermissionResult")
                    return
                }
                val path = saveToDownloads(activity, fileName, bytes) ?: error("Не удалось сохранить KMZ в Загрузки")
                invoke.resolve(JSObject().apply {
                    put("fileName", fileName)
                    put("downloadsPath", path)
                    put("status", "saved_only")
                    put("message", "Файл Google Earth сохранён в Загрузки")
                })
                return
            }

            // 1. Сохраняем во внутренний кэш приложения под управлением FileProvider
            val exportsDir = File(activity.cacheDir, "exports")
            if (!exportsDir.exists()) {
                exportsDir.mkdirs()
            }
            val cacheFile = File(exportsDir, fileName)
            cacheFile.writeBytes(bytes)

            // 2. Сохраняем копию в общую системную папку Загрузок (Downloads)
            val downloadsPath = saveToDownloads(activity, fileName, bytes)

            // 3. Получаем защищенный content:// URI через FileProvider
            val contentUri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                cacheFile
            )

            // 4. Формируем Intent для навигаторов
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(contentUri, "application/vnd.google-earth.kmz")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            val pm = activity.packageManager
            val isMapsMeInstalled = isAppInstalled(pm, "com.mapswithme.maps.pro")
            val isOrganicMapsInstalled = isAppInstalled(pm, "app.organicmaps")

            val result = JSObject()
            result.put("fileName", fileName)
            if (downloadsPath != null) {
                result.put("downloadsPath", downloadsPath)
            }

            if (isMapsMeInstalled) {
                viewIntent.setPackage("com.mapswithme.maps.pro")
                activity.startActivity(viewIntent)
                result.put("status", "opened_mapsme")
                result.put("message", "Маршрут открыт в Maps.me и сохранён в Загрузки")
                invoke.resolve(result)
                return
            }

            if (isOrganicMapsInstalled) {
                viewIntent.setPackage("app.organicmaps")
                activity.startActivity(viewIntent)
                result.put("status", "opened_organicmaps")
                result.put("message", "Маршрут открыт в Organic Maps и сохранён в Загрузки")
                invoke.resolve(result)
                return
            }

            // Если Maps.me / Organic Maps не установлены как отдельные пакеты,
            // запускаем системный Chooser (где пользователь увидит все поддерживаемые приложения)
            val chooser = Intent.createChooser(viewIntent, "Импорт в навигатор").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            try {
                activity.startActivity(chooser)
                result.put("status", "opened_chooser")
                result.put("message", "Маршрут сохранён в Загрузки. Выберите приложение для просмотра")
                invoke.resolve(result)
            } catch (e: Exception) {
                result.put("status", "saved_only")
                result.put("message", "Файл сохранён в Загрузки. Установите Maps.me для прямого импорта")
                invoke.resolve(result)
            }
        } catch (e: Exception) {
            android.util.Log.e("TrackingPlugin", "Failed to open KMZ in Maps.me", e)
            invoke.reject("Ошибка экспорта KMZ: ${e.message}")
        }
    }

    private fun saveToDownloads(context: Context, fileName: String, bytes: ByteArray, mimeType: String = "application/vnd.google-earth.kmz"): String? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val contentValues = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, contentValues)
                    ?: return null

                try {
                    val output = resolver.openOutputStream(uri) ?: error("Cannot open Downloads output")
                    output.use { stream -> stream.write(bytes); stream.flush() }
                } catch (failure: Exception) {
                    resolver.delete(uri, null, null)
                    throw failure
                }

                contentValues.clear()
                contentValues.put(MediaStore.MediaColumns.IS_PENDING, 0)
                resolver.update(uri, contentValues, null, null)

                "Downloads/$fileName"
            } else {
                val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!downloadsDir.exists()) {
                    downloadsDir.mkdirs()
                }
                val targetFile = File(downloadsDir, fileName)
                targetFile.writeBytes(bytes)
                targetFile.absolutePath
            }
        } catch (e: Exception) {
            android.util.Log.w("TrackingPlugin", "Failed to save file to public Downloads", e)
            null
        }
    }

    private fun isAppInstalled(pm: PackageManager, packageName: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        }
    }

    private fun parseColorSafely(colorStr: String?): Int? {
        if (colorStr.isNullOrBlank()) return null
        return try {
            var clean = colorStr.trim().removePrefix("#")
            if (clean.length == 3) {
                clean = clean.map { "$it$it" }.joinToString("")
            }
            if (clean.length == 6) {
                Color.parseColor("#$clean")
            } else if (clean.length == 8) {
                val rrggbb = clean.substring(0, 6)
                val aa = clean.substring(6, 8)
                Color.parseColor("#$aa$rrggbb")
            } else {
                Color.parseColor(colorStr)
            }
        } catch (_: Exception) {
            null
        }
    }

    @Command
    fun setSystemBarsTheme(invoke: Invoke) {
        val args = invoke.getArgs()
        val isDark = args.getBoolean("isDark", false)
        val statusBarColor = args.getString("statusBarColor", null)
        val navigationBarColor = args.getString("navigationBarColor", null)

        activity.runOnUiThread {
            try {
                val window = activity.window
                val insetsController = WindowCompat.getInsetsController(window, window.decorView)

                // Если тема тёмная — иконки светлые/белые (isAppearanceLightStatusBars = false)
                // Если тема светлая — иконки тёмные (isAppearanceLightStatusBars = true)
                insetsController.isAppearanceLightStatusBars = !isDark
                insetsController.isAppearanceLightNavigationBars = !isDark

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.isStatusBarContrastEnforced = false
                    window.isNavigationBarContrastEnforced = false
                }

                // Статус-бар всегда прозрачный: приложение работает в режиме edge-to-edge,
                // контент должен начинаться от самого верха экрана под статус-баром,
                // без системных наложений или принудительных контрастных скримов.
                window.statusBarColor = Color.TRANSPARENT

                val parsedNavColor = parseColorSafely(navigationBarColor)
                if (parsedNavColor != null) {
                    window.navigationBarColor = parsedNavColor
                }

                invoke.resolveObject(true)
            } catch (e: Exception) {
                android.util.Log.e("TrackingPlugin", "Failed to set system bars theme", e)
                invoke.reject("Failed to set system bars theme: ${e.message}")
            }
        }
    }

    private fun locationToJs(loc: Location): JSObject {
        val ret = JSObject()
        for ((key, value) in locationToMap(loc)) {
            ret.put(key, value)
        }
        return ret
    }

    /**
     * Плоская map-версия точки: сериализуется Jackson'ом в JSON-объект напрямую,
     * без обёрток org.json (JSObject/JSArray), которые Jackson не умеет в JSON.
     */
    private fun locationToMap(loc: Location): Map<String, Any?> {
        val ret = LinkedHashMap<String, Any?>()
        ret["latitude"] = loc.latitude
        ret["longitude"] = loc.longitude
        ret["accuracy"] = loc.accuracy.toDouble().takeIf { loc.hasAccuracy() && it.isFinite() }
        ret["altitude"] = loc.altitude.takeIf { loc.hasAltitude() && it.isFinite() }
        ret["speed"] = loc.speed.toDouble().takeIf { loc.hasSpeed() && it.isFinite() }
        ret["heading"] = loc.bearing.toDouble().takeIf { loc.hasBearing() && it.isFinite() }
        ret["timestamp"] = loc.time

        // Активность по акселерометру (Activity Recognition) — независимое от GPS свидетельство
        // о способе передвижения. Нет данных — полей нет, потребитель обязан это учитывать.
        val extras = loc.extras
        ret["ownerId"] = extras?.getString("ownerId")
        ret["sessionId"] = extras?.getString("sessionId")
        ret["clientPointId"] = extras?.getString("clientPointId")
        ret["samplingIntervalMs"] = extras?.getLong("samplingIntervalMs", 3000L)
        val deviceActivity = extras?.getString(TrackingService.EXTRA_DEVICE_ACTIVITY)
        if (extras != null && !deviceActivity.isNullOrEmpty()) {
            ret["activity"] = deviceActivity
            ret["activityConfidence"] =
                extras.getInt(TrackingService.EXTRA_DEVICE_ACTIVITY_CONFIDENCE, 0)
        }

        return ret
    }

    companion object {
        private const val SAFE_AREA_EVENT = "safeAreaChanged"
        private const val PUSH_PREFERENCES = "push_tokens"
        private const val PUSH_TOKEN_KEY = "token"

        @Volatile
        var onPushTokenChanged: ((String) -> Unit)? = null
            private set
    }
}
