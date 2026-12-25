package com.elvett.app.data.repository

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import androidx.core.content.FileProvider
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.elvett.app.data.local.DownloadStore
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.DownloadRecord
import com.elvett.app.data.model.DownloadStatus
import com.elvett.app.di.ApplicationScope
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.download.DownloadWorker
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DownloadsRepositoryImpl @Inject constructor(
    @ApplicationContext private val context: Context,
    private val store: DownloadStore,
    @ApplicationScope private val appScope: CoroutineScope,
) : DownloadsRepository {

    private val workManager: WorkManager get() = WorkManager.getInstance(context)

    override val downloads: Flow<List<DownloadRecord>> = store.records

    override val activeCount: Flow<Int> = store.records.map { list ->
        list.count { it.status == DownloadStatus.QUEUED || it.status == DownloadStatus.RUNNING || it.status == DownloadStatus.PAUSED }
    }

    override suspend fun enqueue(
        app: Application,
        assetUrl: String,
        sha256: String,
        sizeBytes: Long,
        versionName: String,
    ): Result<String> = runCatching {
        val uri = Uri.parse(assetUrl)
        if (uri.scheme != "https" || !DownloadWorker.isAllowedAssetHost(uri.host)) {
            throw IllegalArgumentException("This application does not have a verified GitHub release asset.")
        }
        if (app.minSdk > Build.VERSION.SDK_INT) {
            throw IllegalArgumentException("This application needs Android API ${app.minSdk} or newer.")
        }
        if (app.supportedArchitectures.isNotEmpty()) {
            val deviceAbis = Build.SUPPORTED_ABIS.toSet()
            if (app.supportedArchitectures.none { it in deviceAbis }) {
                throw IllegalArgumentException("This application does not support this device's CPU architecture (${Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown"}).")
            }
        }
        val id = UUID.randomUUID().toString()
        val record = DownloadRecord(
            id = id,
            applicationId = app.id,
            appName = app.name,
            iconUrl = app.displayIcon,
            packageName = app.packageName,
            versionName = versionName.ifBlank { app.versionName },
            versionCode = app.versionCode,
            assetUrl = assetUrl,
            sha256 = sha256,
            sizeBytes = sizeBytes,
            status = DownloadStatus.QUEUED,
        )
        store.upsert(record)
        val requestId = launchWorker(id)
        store.update(id) { it.copy(workId = requestId.toString()) }
        id
    }

    override fun cancel(recordId: String) {
        appScope.launch {
            val record = store.get(recordId) ?: return@launch
            record.workId?.let { workManager.cancelUniqueWork(workName(recordId)) }
            store.update(recordId) {
                it.copy(status = DownloadStatus.CANCELED, error = null, progress = 0)
            }
        }
    }

    override fun pause(recordId: String) {
        appScope.launch {
            val record = store.get(recordId) ?: return@launch
            if (record.status != DownloadStatus.RUNNING && record.status != DownloadStatus.QUEUED) return@launch
            record.workId?.let { workManager.cancelUniqueWork(workName(recordId)) }
            store.update(recordId) {
                it.copy(status = DownloadStatus.PAUSED, error = "Paused. Resume continues from the saved part.")
            }
        }
    }

    override fun retry(recordId: String) {
        appScope.launch {
            val record = store.get(recordId) ?: return@launch
            if (record.status == DownloadStatus.RUNNING || record.status == DownloadStatus.QUEUED) return@launch
            store.update(recordId) {
                it.copy(status = DownloadStatus.QUEUED, error = null, progress = 0, workId = null)
            }
            val requestId = launchWorker(recordId)
            store.update(recordId) { it.copy(workId = requestId.toString()) }
        }
    }

    override fun remove(recordId: String) {
        appScope.launch {
            val record = store.get(recordId)
            record?.workId?.let { workManager.cancelUniqueWork(workName(recordId)) }
            record?.localPath?.let { path -> runCatching { File(path).delete() } }
            store.remove(recordId)
        }
    }

    override fun install(recordId: String): Result<Unit> = runCatching {
        val record = kotlinx.coroutines.runBlocking { store.get(recordId) }
            ?: throw IllegalStateException("Download record not found.")
        val path = record.localPath ?: throw IllegalStateException("The APK file is not downloaded yet.")
        val file = File(path)
        if (!file.exists()) throw IllegalStateException("The APK file is missing. Download it again.")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    override fun openInstalled(packageName: String): Result<Unit> = runCatching {
        val intent = context.packageManager.getLaunchIntentForPackage(packageName)
            ?: throw IllegalStateException("No launch screen was found for this application.")
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }

    override fun markInstalled(recordId: String) {
        appScope.launch {
            store.update(recordId) { it.copy(status = DownloadStatus.INSTALLED, error = null) }
        }
    }

    override suspend fun installedPackages(packageNames: Set<String>): Set<String> {
        if (packageNames.isEmpty()) return emptySet()
        val pm = context.packageManager
        return packageNames.filter { pkg ->
            runCatching {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkg, 0)
                true
            }.getOrDefault(false)
        }.toSet()
    }

    override suspend fun installedVersionCode(packageName: String): Long? {
        if (packageName.isBlank()) return null
        return runCatching {
            @Suppress("DEPRECATION")
            val info = context.packageManager.getPackageInfo(packageName, 0)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
        }.getOrNull()
    }

    override fun downloadDirectory(): String =
        File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir, "Elvett").absolutePath

    private fun launchWorker(recordId: String): UUID {
        val data = Data.Builder().putString(DownloadWorker.KEY_RECORD_ID, recordId).build()
        val request = OneTimeWorkRequestBuilder<DownloadWorker>()
            .setInputData(data)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .addTag(TAG_DOWNLOAD)
            .build()
        workManager.enqueueUniqueWork(workName(recordId), ExistingWorkPolicy.REPLACE, request)
        return request.id
    }

    private fun workName(recordId: String): String = "elvett-download-$recordId"

    private companion object {
        const val TAG_DOWNLOAD = "elvett_download"
    }
}
