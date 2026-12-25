package com.elvett.app.ui.screens.details

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.ApplicationVersion
import com.elvett.app.data.model.DownloadRecord
import com.elvett.app.data.model.DownloadStatus
import com.elvett.app.data.model.RatingBucket
import com.elvett.app.data.model.Review
import com.elvett.app.data.model.Screenshot
import com.elvett.app.data.repository.InstallCoordinator
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.domain.repository.PreferencesRepository
import com.elvett.app.domain.repository.ReviewRepository
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class DetailsUiState(
    val loading: Boolean = true,
    val error: String? = null,
    val app: Application? = null,
    val screenshots: List<Screenshot> = emptyList(),
    val versions: List<ApplicationVersion> = emptyList(),
    val related: List<Application> = emptyList(),
    val topReviews: List<Review> = emptyList(),
    val distribution: List<RatingBucket> = emptyList(),
    val inWishlist: Boolean = false,
    val inSaved: Boolean = false,
    val downloadRecord: DownloadRecord? = null,
    val installedVersionCode: Long? = null,
    val installing: Boolean = false,
    val message: String? = null,
)

@HiltViewModel
class DetailsViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val catalog: CatalogRepository,
    private val reviews: ReviewRepository,
    private val downloads: DownloadsRepository,
    private val prefs: PreferencesRepository,
    private val installCoordinator: InstallCoordinator,
) : ViewModel() {

    val appId: String = savedStateHandle.get<String>("appId").orEmpty()
    private val _state = MutableStateFlow(DetailsUiState())
    val state: StateFlow<DetailsUiState> = _state.asStateFlow()

    init {
        load()
        viewModelScope.launch {
            combine(
                downloads.downloads,
                catalog.wishlistIds("wishlist"),
                catalog.wishlistIds("saved"),
            ) { records, wishlist, saved ->
                Triple(records.filter { it.applicationId == appId }.maxByOrNull { it.createdAt }, wishlist, saved)
            }.collect { (record, wishlist, saved) ->
                _state.update {
                    it.copy(
                        downloadRecord = record,
                        inWishlist = appId in wishlist,
                        inSaved = appId in saved,
                    )
                }
            }
        }
    }

    fun load() {
        if (appId.isBlank()) {
            _state.update { it.copy(loading = false, error = "This application link is incomplete.") }
            return
        }
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            val appResult = catalog.getApplication(appId)
            val app = appResult.getOrNull()
            if (app == null) {
                _state.update { it.copy(loading = false, error = appResult.exceptionOrNull()?.displayMessage() ?: "Application not found.") }
                return@launch
            }
            _state.update { it.copy(app = app, loading = false) }
            prefs.addRecentlyViewed(app.id)
            coroutineScope {
                launch { catalog.refreshWishlist("wishlist") }
                launch { catalog.refreshWishlist("saved") }
                launch {
                    catalog.getScreenshots(appId).onSuccess { shots -> _state.update { it.copy(screenshots = shots) } }
                }
                launch {
                    catalog.getVersions(appId).onSuccess { versions -> _state.update { it.copy(versions = versions) } }
                }
                launch {
                    catalog.getRelated(app).onSuccess { related -> _state.update { it.copy(related = related) } }
                }
                launch {
                    catalog.getRatingDistribution(appId).onSuccess { buckets -> _state.update { it.copy(distribution = buckets) } }
                }
                launch {
                    reviews.getReviews(appId, sort = "helpful", limit = 3, offset = 0)
                        .onSuccess { list -> _state.update { it.copy(topReviews = list) } }
                }
            }
            refreshInstalled()
        }
    }

    fun refreshOnResume() {
        refreshInstalled()
        if (_state.value.app == null) return
        viewModelScope.launch {
            catalog.getApplication(appId).onSuccess { fresh ->
                _state.update { it.copy(app = fresh) }
            }
            reviews.getReviews(appId, sort = "helpful", limit = 3, offset = 0)
                .onSuccess { list -> _state.update { it.copy(topReviews = list) } }
            catalog.getRatingDistribution(appId).onSuccess { buckets -> _state.update { it.copy(distribution = buckets) } }
        }
    }

    fun refreshInstalled() {
        val app = _state.value.app ?: return
        viewModelScope.launch {
            val installed = downloads.installedVersionCode(app.packageName)
            _state.update { it.copy(installedVersionCode = installed) }
            if (installed != null) {
                val record = _state.value.downloadRecord
                if (record != null && record.status == DownloadStatus.COMPLETED && record.versionCode <= installed) {
                    downloads.markInstalled(record.id)
                }
            }
        }
    }

    fun install() {
        val app = _state.value.app ?: return
        if (_state.value.installing) return
        _state.update { it.copy(installing = true, message = null) }
        viewModelScope.launch {
            val result = installCoordinator.start(app)
            _state.update { it.copy(installing = false) }
            result.onSuccess {
                _state.update { it.copy(message = "Download queued. Elvett verifies the file before installation.") }
            }.onFailure { error ->
                _state.update { it.copy(message = error.displayMessage()) }
            }
        }
    }

    fun retryDownload() {
        _state.value.downloadRecord?.let { downloads.retry(it.id) }
    }

    fun pauseDownload() {
        _state.value.downloadRecord?.let { downloads.pause(it.id) }
    }

    fun cancelDownload() {
        _state.value.downloadRecord?.let { downloads.cancel(it.id) }
    }

    fun launchInstaller() {
        val record = _state.value.downloadRecord ?: return
        downloads.install(record.id)
            .onSuccess { _state.update { it.copy(message = "Installer opened. Confirm the installation on your device.") } }
            .onFailure { error -> _state.update { it.copy(message = error.displayMessage()) } }
    }

    fun openInstalled() {
        val app = _state.value.app ?: return
        downloads.openInstalled(app.packageName)
            .onFailure { error -> _state.update { it.copy(message = error.displayMessage()) } }
    }

    fun toggleWishlist(kind: String) {
        viewModelScope.launch {
            catalog.toggleWishlist(appId, kind)
                .onSuccess { added ->
                    val text = when {
                        kind == "wishlist" && added -> "Added to your wishlist."
                        kind == "wishlist" -> "Removed from your wishlist."
                        added -> "Saved for later."
                        else -> "Removed from saved."
                    }
                    _state.update { it.copy(message = text) }
                }
                .onFailure { error -> _state.update { it.copy(message = error.displayMessage()) } }
        }
    }

    fun clearMessage() {
        _state.update { it.copy(message = null) }
    }
}
