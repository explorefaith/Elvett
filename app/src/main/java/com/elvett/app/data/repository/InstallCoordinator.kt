package com.elvett.app.data.repository

import com.elvett.app.data.model.Application
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.DownloadsRepository
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Resolves the verified current APK asset for an application and hands it to the download queue.
 * No install starts without a GitHub Release asset URL and checksum stored by the backend.
 */
@Singleton
class InstallCoordinator @Inject constructor(
    private val catalog: CatalogRepository,
    private val downloads: DownloadsRepository,
) {
    suspend fun start(app: Application): Result<String> = runCatching {
        val versions = catalog.getVersions(app.id).getOrThrow()
        val version = versions.firstOrNull { it.isCurrent && !it.apkDownloadUrl.isNullOrBlank() }
            ?: versions.firstOrNull { !it.apkDownloadUrl.isNullOrBlank() }
            ?: throw IllegalStateException("No verified APK release is available for this application yet.")
        val assetUrl = version.apkDownloadUrl
            ?: throw IllegalStateException("This release does not include a verified APK asset.")
        val sha = version.sha256.ifBlank { app.sha256 }
        if (sha.isBlank()) throw IllegalStateException("This release has no SHA-256 checksum, so Elvett cannot verify the download.")
        val id = downloads.enqueue(
            app = app,
            assetUrl = assetUrl,
            sha256 = sha,
            sizeBytes = if (version.downloadSize > 0) version.downloadSize else app.downloadSize,
            versionName = version.versionName.ifBlank { app.versionName },
        ).getOrThrow()
        catalog.recordDownload(app.id, version.id)
        id
    }
}
