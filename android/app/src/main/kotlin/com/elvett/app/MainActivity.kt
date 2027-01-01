package com.elvett.app

import android.Manifest
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.IntentCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    companion object {
        private const val NOTIFICATION_PERMISSION_REQUEST = 4101
    }

    private val channelName = "com.elvett.app/native"
    private val installResultAction get() = "$packageName.INSTALL_RESULT"

    private var channel: MethodChannel? = null
    private var pendingInstallPath: String? = null
    private var awaitingInstallPermission = false
    private var installInProgress = false
    private var currentInstallPath: String? = null
    private var currentInstallSessionId = -1
    private var receiverRegistered = false
    private val pendingNotificationTaps = mutableListOf<Map<String, Any?>>()

    private val installResultReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != installResultAction) return
            val sessionId = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
            if (currentInstallSessionId != -1 && sessionId != -1 && sessionId != currentInstallSessionId) return
            val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
            when (status) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    val confirmIntent = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                    if (confirmIntent != null) {
                        confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        sendInstallEvent("confirm", currentInstallPath)
                        startActivity(confirmIntent)
                    } else {
                        finishInstall("failed", currentInstallPath, "Could not open the system installer.")
                    }
                }
                PackageInstaller.STATUS_SUCCESS -> finishInstall("installed", currentInstallPath, null)
                else -> {
                    val rawMessage = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                    val message = when (status) {
                        PackageInstaller.STATUS_FAILURE_ABORTED -> "Installation canceled."
                        PackageInstaller.STATUS_FAILURE_BLOCKED -> "Installation blocked by this device."
                        PackageInstaller.STATUS_FAILURE_CONFLICT -> "This app conflicts with an installed package."
                        PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "This app is not compatible with this device."
                        PackageInstaller.STATUS_FAILURE_INVALID -> "The APK is invalid or corrupted."
                        PackageInstaller.STATUS_FAILURE_STORAGE -> "Not enough storage to install this app."
                        else -> rawMessage?.takeIf { it.isNotBlank() } ?: "Installation failed."
                    }
                    finishInstall("failed", currentInstallPath, message)
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MeowPackNotifications.ensureChannels(this)
        if (!receiverRegistered) {
            ContextCompat.registerReceiver(
                this,
                installResultReceiver,
                IntentFilter(installResultAction),
                ContextCompat.RECEIVER_NOT_EXPORTED,
            )
            receiverRegistered = true
        }
        if (savedInstanceState == null) captureNotificationTap(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureNotificationTap(intent)
    }

    private fun captureNotificationTap(intent: Intent?) {
        val type = intent?.getStringExtra(MeowPackNotifications.EXTRA_TAP_TYPE) ?: return
        val appId = intent.getStringExtra(MeowPackNotifications.EXTRA_APP_ID).orEmpty()
        intent.removeExtra(MeowPackNotifications.EXTRA_TAP_TYPE)
        intent.removeExtra(MeowPackNotifications.EXTRA_APP_ID)
        val payload = mapOf<String, Any?>("type" to type, "appId" to appId)
        val methodChannel = channel
        if (methodChannel != null) {
            methodChannel.invokeMethod("notificationTap", payload)
        } else {
            pendingNotificationTaps.add(payload)
        }
    }

    private fun requestNotificationPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return MeowPackNotifications.areEnabled(this)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            return true
        }
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
            NOTIFICATION_PERMISSION_REQUEST,
        )
        return true
    }

    override fun onDestroy() {
        if (receiverRegistered) {
            try {
                unregisterReceiver(installResultReceiver)
            } catch (_: Exception) {
            }
            receiverRegistered = false
        }
        super.onDestroy()
    }

    override fun onResume() {
        super.onResume()
        if (!awaitingInstallPermission) return
        awaitingInstallPermission = false
        val path = pendingInstallPath
        pendingInstallPath = null
        if (!canInstallPackages()) {
            sendInstallEvent("permission_denied", path)
            return
        }
        if (path.isNullOrBlank() || !File(path).exists()) {
            sendInstallEvent("missing_file", path)
            return
        }
        // The user just granted install permission in Settings: continue the
        // pending installation without making them tap Install again.
        startInstaller(File(path))
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val methodChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
        channel = methodChannel
        methodChannel.setMethodCallHandler { call, result ->
            try {
                when (call.method) {
                    "deviceInfo" -> result.success(
                        mapOf(
                            "sdkInt" to Build.VERSION.SDK_INT,
                            "abis" to Build.SUPPORTED_ABIS.toList(),
                            "versionName" to appVersionName(),
                        ),
                    )
                    "downloadDirectory" -> {
                        val base = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                        val directory = File(base, "Elvett")
                        if (!directory.exists()) directory.mkdirs()
                        result.success(directory.absolutePath)
                    }
                    "canInstallPackages" -> result.success(canInstallPackages())
                    "requestInstallPermission" -> {
                        val path = call.argument<String>("path")
                        result.success(requestInstallPermission(path))
                    }
                    "installApk" -> {
                        val path = call.argument<String>("path")
                        if (path.isNullOrBlank()) {
                            result.error("bad_args", "Missing APK path.", null)
                            return@setMethodCallHandler
                        }
                        val file = File(path)
                        if (!file.exists()) {
                            result.error("missing_file", "The APK file is missing. Download it again.", null)
                            return@setMethodCallHandler
                        }
                        if (!canInstallPackages()) {
                            pendingInstallPath = file.absolutePath
                            awaitingInstallPermission = true
                            openInstallSettings()
                            result.success("permission_required")
                            return@setMethodCallHandler
                        }
                        result.success(startInstaller(file))
                    }
                    "openInstalled" -> {
                        val packageName = call.argument<String>("packageName")
                        if (packageName.isNullOrBlank()) {
                            result.error("bad_args", "Missing package name.", null)
                            return@setMethodCallHandler
                        }
                        val intent = packageManager.getLaunchIntentForPackage(packageName)
                            ?: packageManager.getLeanbackLaunchIntentForPackage(packageName)
                        if (intent == null) {
                            result.error("not_installed", "This application is not installed on this device.", null)
                            return@setMethodCallHandler
                        }
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(intent)
                        result.success(true)
                    }
                    "installedVersionCode" -> {
                        val packageName = call.argument<String>("packageName")
                        if (packageName.isNullOrBlank()) {
                            result.success(null)
                            return@setMethodCallHandler
                        }
                        result.success(installedVersionCode(packageName))
                    }
                    "installedPackages" -> {
                        val packages = call.argument<List<String>>("packages").orEmpty()
                        val installed = packages.filter { installedVersionCode(it) != null }
                        result.success(installed)
                    }
                    "shareText" -> {
                        val text = call.argument<String>("text").orEmpty()
                        val subject = call.argument<String>("subject").orEmpty()
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_SUBJECT, subject)
                            putExtra(Intent.EXTRA_TEXT, text)
                        }
                        startActivity(Intent.createChooser(intent, "Share with"))
                        result.success(true)
                    }
                    "notificationsEnabled" -> result.success(MeowPackNotifications.areEnabled(this))
                    "requestNotificationPermission" -> result.success(requestNotificationPermission())
                    "showDownloadNotification" -> {
                        @Suppress("UNCHECKED_CAST")
                        val args = (call.arguments as? Map<String, Any?>) ?: emptyMap()
                        MeowPackNotifications.showDownload(this, args)
                        result.success(true)
                    }
                    "cancelDownloadNotification" -> {
                        val id = call.argument<String>("id").orEmpty()
                        MeowPackNotifications.cancelDownload(this, id)
                        result.success(true)
                    }
                    "scheduleTrendingNotifications" -> {
                        @Suppress("UNCHECKED_CAST")
                        val args = (call.arguments as? Map<String, Any?>) ?: emptyMap()
                        MeowPackNotifications.scheduleTrending(this, args)
                        result.success(true)
                    }
                    "trendingNotificationStatus" -> result.success(MeowPackNotifications.trendingStatus(this))
                    "consumePendingNotificationTaps" -> {
                        val taps = pendingNotificationTaps.toList()
                        pendingNotificationTaps.clear()
                        result.success(taps)
                    }
                    else -> result.notImplemented()
                }
            } catch (error: Exception) {
                result.error("native_error", error.message ?: "Native operation failed.", null)
            }
        }
    }

    private fun canInstallPackages(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()

    private fun requestInstallPermission(path: String?): Boolean {
        if (canInstallPackages()) return false
        pendingInstallPath = path
        awaitingInstallPermission = true
        openInstallSettings()
        return true
    }

    private fun openInstallSettings() {
        val settings = Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:$packageName"),
        )
        startActivity(settings)
    }

    private fun startInstaller(file: File): String {
        if (installInProgress) {
            sendInstallEvent("busy", file.absolutePath)
            return "busy"
        }
        currentInstallPath = file.absolutePath
        try {
            val installer = packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setSize(file.length())
            }
            val sessionId = installer.createSession(params)
            val session = installer.openSession(sessionId)
            try {
                file.inputStream().use { input ->
                    session.openWrite("base.apk", 0, file.length()).use { output ->
                        input.copyTo(output)
                        output.flush()
                    }
                }
                currentInstallSessionId = sessionId
                installInProgress = true
                val statusIntent = Intent(installResultAction).setPackage(packageName)
                val pendingIntent = PendingIntent.getBroadcast(
                    this,
                    sessionId,
                    statusIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
                )
                session.commit(pendingIntent.intentSender)
            } catch (error: Exception) {
                currentInstallSessionId = -1
                installInProgress = false
                try {
                    session.abandon()
                } catch (_: Exception) {
                }
                throw error
            } finally {
                try {
                    session.close()
                } catch (_: Exception) {
                }
            }
            sendInstallEvent("opening", file.absolutePath)
            return "opening"
        } catch (_: Exception) {
            // Fallback to the system package installer when a session cannot be
            // created (for example, if another installer session is active).
            try {
                val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    clipData = ClipData.newRawUri("", uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(intent)
                installInProgress = false
                sendInstallEvent("opening", file.absolutePath)
                return "opening"
            } catch (fallbackError: Exception) {
                installInProgress = false
                sendInstallEvent(
                    "failed",
                    file.absolutePath,
                    fallbackError.message ?: "Could not open the installer.",
                )
                return "error:${fallbackError.message ?: "install_failed"}"
            }
        }
    }

    private fun finishInstall(status: String, path: String?, message: String?) {
        installInProgress = false
        currentInstallSessionId = -1
        if (status == "installed") currentInstallPath = null
        sendInstallEvent(status, path, message)
    }

    private fun sendInstallEvent(status: String, path: String?, message: String? = null) {
        val payload = mutableMapOf<String, Any?>("status" to status, "path" to path)
        if (!message.isNullOrBlank()) payload["message"] = message
        channel?.invokeMethod("installEvent", payload)
    }

    private fun appVersionName(): String = try {
        packageManager.getPackageInfo(packageName, 0).versionName ?: "0.3.0"
    } catch (_: PackageManager.NameNotFoundException) {
        "0.3.0"
    }

    @Suppress("DEPRECATION")
    private fun installedVersionCode(packageName: String): Long? = try {
        val info = packageManager.getPackageInfo(packageName, 0)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
    } catch (_: PackageManager.NameNotFoundException) {
        null
    }
}
