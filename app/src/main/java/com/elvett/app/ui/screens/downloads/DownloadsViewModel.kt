package com.elvett.app.ui.screens.downloads

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.DownloadRecord
import com.elvett.app.data.model.DownloadStatus
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class DownloadsViewModel @Inject constructor(
    private val downloads: DownloadsRepository,
) : ViewModel() {

    val records = downloads.downloads.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
    val activeRecords = downloads.downloads.map { list -> list.filter { it.status in ACTIVE_STATUSES } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
    val readyRecords = downloads.downloads.map { list ->
        list.filter { it.status == DownloadStatus.COMPLETED || it.status == DownloadStatus.FAILED }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val _message = MutableStateFlow<String?>(null)
    val message: StateFlow<String?> = _message.asStateFlow()

    val directory: String get() = downloads.downloadDirectory()

    fun pause(id: String) = downloads.pause(id)
    fun cancel(id: String) = downloads.cancel(id)
    fun retry(id: String) = downloads.retry(id)
    fun remove(id: String) = downloads.remove(id)

    fun install(record: DownloadRecord) {
        downloads.install(record.id)
            .onSuccess { _message.value = "Installer opened for ${record.appName}. Confirm the installation on your device." }
            .onFailure { error -> _message.value = error.displayMessage() }
    }

    fun open(record: DownloadRecord) {
        downloads.openInstalled(record.packageName)
            .onFailure { error -> _message.value = error.displayMessage() }
    }

    fun refreshInstalled() {
        val snapshot = records.value
        if (snapshot.isEmpty()) return
        viewModelScope.launch {
            snapshot.filter { it.status == DownloadStatus.COMPLETED || it.status == DownloadStatus.INSTALLED }
                .groupBy { it.packageName }
                .forEach { (pkg, list) ->
                    val installed = downloads.installedVersionCode(pkg) ?: return@forEach
                    list.filter { it.versionCode > 0 && it.versionCode <= installed && it.status == DownloadStatus.COMPLETED }
                        .forEach { downloads.markInstalled(it.id) }
                }
        }
    }

    fun clearMessage() {
        _message.value = null
    }

    private companion object {
        val ACTIVE_STATUSES = setOf(
            DownloadStatus.QUEUED,
            DownloadStatus.RUNNING,
            DownloadStatus.PAUSED,
            DownloadStatus.FAILED,
        )
    }
}
