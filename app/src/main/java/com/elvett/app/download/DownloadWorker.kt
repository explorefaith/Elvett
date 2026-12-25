package com.elvett.app.download

import android.content.Context
import android.os.Environment
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.elvett.app.data.local.DownloadStore
import com.elvett.app.data.model.DownloadRecord
import com.elvett.app.data.model.DownloadStatus
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

@HiltWorker
class DownloadWorker @AssistedInject constructor(
    @Assisted private val context: Context,
    @Assisted params: WorkerParameters,
    private val store: DownloadStore,
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val recordId = inputData.getString(KEY_RECORD_ID) ?: return@withContext Result.failure()
        val record = store.get(recordId) ?: return@withContext Result.failure()
        if (record.assetUrl.isBlank()) {
            fail(recordId, "This release has no APK download link.")
            return@withContext Result.failure()
        }
        val directory = File(
            context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir,
            "Elvett",
        ).apply { mkdirs() }
        val target = File(directory, "${record.id}.apk")
        var connection: HttpURLConnection? = null
        try {
            store.update(recordId) {
                it.copy(status = DownloadStatus.RUNNING, error = null, localPath = target.absolutePath)
            }
            val existing = if (target.exists()) target.length() else 0L
            connection = (URL(record.assetUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 25_000
                readTimeout = 35_000
                setRequestProperty("User-Agent", "Elvett-Android/1.0")
                setRequestProperty("Accept", "application/octet-stream")
                if (existing > 0) setRequestProperty("Range", "bytes=$existing-")
            }
            val response = connection.responseCode
            if (connection !is HttpsURLConnection || !isAllowedAssetHost(connection.url.host)) {
                fail(recordId, "The download link redirected to an untrusted host.")
                return@withContext Result.failure()
            }
            val append = response == HttpURLConnection.HTTP_PARTIAL && existing > 0
            if (response != HttpURLConnection.HTTP_OK && response != HttpURLConnection.HTTP_PARTIAL) {
                if (response == 416 && record.sizeBytes > 0 && existing == record.sizeBytes) {
                    // The partial file already contains the full asset. Verify it below.
                } else {
                    throw IOException("Server returned HTTP $response.")
                }
            }
            var total = when {
                response == HttpURLConnection.HTTP_PARTIAL -> existing + connection.contentLengthLong.coerceAtLeast(0)
                else -> connection.contentLengthLong.coerceAtLeast(0)
            }
            if (total <= 0) total = record.sizeBytes
            var hashVerified = false
            if (response == 416 && record.sizeBytes > 0 && existing == record.sizeBytes) {
                // Skip copying below.
            } else {
                val startAt = if (append) existing else 0L
                if (!append) target.delete()
                var copied = startAt
                var lastProgressAt = 0L
                var lastPercent = -1
                connection.inputStream.use { input ->
                    FileOutputStream(target, append).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            if (isStopped) return@withContext Result.failure()
                            val read = input.read(buffer)
                            if (read < 0) break
                            output.write(buffer, 0, read)
                            copied += read
                            val now = System.currentTimeMillis()
                            if (now - lastProgressAt > 400L) {
                                val percent = if (total > 0) ((copied * 100) / total).toInt().coerceIn(0, 99) else 0
                                if (percent != lastPercent) {
                                    lastPercent = percent
                                    setProgress(workDataOf(KEY_PROGRESS to percent))
                                    store.update(recordId) {
                                        if (it.status == DownloadStatus.RUNNING) it.copy(progress = percent) else it
                                    }
                                }
                                lastProgressAt = now
                            }
                        }
                    }
                }
                hashVerified = true
            }
            val size = target.length()
            if (size == 0L) {
                fail(recordId, "The downloaded APK file is empty.")
                return@withContext Result.failure()
            }
            if (record.sizeBytes > 0 && size != record.sizeBytes) {
                target.delete()
                fail(recordId, "Downloaded size does not match the release asset size. The partial file was removed.")
                return@withContext Result.failure()
            }
            if (!looksLikeZip(target)) {
                target.delete()
                fail(recordId, "The downloaded file is not a valid APK archive.")
                return@withContext Result.failure()
            }
            if (record.sha256.isNotBlank()) {
                val digest = sha256(target)
                if (!digest.equals(record.sha256, ignoreCase = true)) {
                    target.delete()
                    fail(recordId, "The downloaded file did not pass its SHA-256 integrity check. The file was removed.")
                    return@withContext Result.failure()
                }
            } else if (!hashVerified) {
                fail(recordId, "This release has no checksum to verify the download.")
                return@withContext Result.failure()
            }
            setProgress(workDataOf(KEY_PROGRESS to 100))
            store.update(recordId) {
                it.copy(
                    status = DownloadStatus.COMPLETED,
                    progress = 100,
                    error = null,
                    localPath = target.absolutePath,
                    sizeBytes = size,
                )
            }
            Result.success(workDataOf(KEY_RECORD_ID to recordId))
        } catch (error: IOException) {
            connection?.disconnect()
            if (runAttemptCount < MAX_RETRIES && !isStopped) {
                store.update(recordId) {
                    if (it.status == DownloadStatus.RUNNING) {
                        it.copy(status = DownloadStatus.QUEUED, error = "Connection lost. Retrying automatically.")
                    } else it
                }
                Result.retry()
            } else {
                fail(recordId, "Download failed: ${error.message ?: "network error"}. Tap retry to resume from the saved part.")
                Result.failure()
            }
        } catch (error: Exception) {
            connection?.disconnect()
            if (error is kotlinx.coroutines.CancellationException) throw error
            fail(recordId, error.message ?: "Download failed.")
            Result.failure()
        }
    }

    private suspend fun fail(recordId: String, message: String) {
        store.update(recordId) {
            if (it.status == DownloadStatus.PAUSED || it.status == DownloadStatus.CANCELED) it
            else it.copy(status = DownloadStatus.FAILED, error = message)
        }
    }

    private fun looksLikeZip(file: File): Boolean {
        return runCatching {
            file.inputStream().use { input ->
                val header = ByteArray(4)
                input.read(header) == 4 && header[0] == 'P'.code.toByte() && header[1] == 'K'.code.toByte()
            }
        }.getOrDefault(false)
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(128 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    companion object {
        const val KEY_RECORD_ID = "record_id"
        const val KEY_PROGRESS = "progress"
        private const val MAX_RETRIES = 3
        private val ALLOWED_HOSTS = setOf(
            "github.com",
            "objects.githubusercontent.com",
            "release-assets.githubusercontent.com",
            "github-releases.githubusercontent.com",
        )

        fun isAllowedAssetHost(host: String?): Boolean =
            host != null && ALLOWED_HOSTS.any { it.equals(host, ignoreCase = true) }
    }
}
