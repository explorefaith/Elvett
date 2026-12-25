package com.elvett.app.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.AppNotification
import com.elvett.app.data.model.Application
import com.elvett.app.data.repository.InstallCoordinator
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeUiState(
    val type: String = "game",
    val loaded: Boolean = false,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val error: String? = null,
    val featured: List<Application> = emptyList(),
    val trending: List<Application> = emptyList(),
    val recommended: List<Application> = emptyList(),
    val unreadNotifications: Int = 0,
    val installingIds: Set<String> = emptySet(),
) {
    val hasContent: Boolean get() = featured.isNotEmpty() || trending.isNotEmpty() || recommended.isNotEmpty()
}

@HiltViewModel
class HomeViewModel @Inject constructor(
    private val catalog: CatalogRepository,
    private val installCoordinator: InstallCoordinator,
    downloads: DownloadsRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(HomeUiState())
    val state: StateFlow<HomeUiState> = _state.asStateFlow()
    val activeDownloads = downloads.activeCount.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    fun load(type: String) {
        if (_state.value.loaded && _state.value.type == type) return
        _state.value = HomeUiState(type = type, loading = true)
        fetch(type)
    }

    fun refresh() {
        val current = _state.value
        if (current.refreshing) return
        _state.value = current.copy(refreshing = true, error = null)
        fetch(current.type)
    }

    private fun fetch(type: String) {
        viewModelScope.launch {
            val result = runCatching {
                coroutineScope {
                    val featuredDeferred = async { catalog.discover(type, "featured", limit = 4) }
                    val trendingDeferred = async { catalog.discover(type, "trending", limit = 12) }
                    val recommendedDeferred = async { catalog.discover(type, "recommended", limit = 12) }
                    val notificationsDeferred = async {
                        catalog.getNotifications().getOrElse { emptyList<AppNotification>() }
                    }
                    val featuredResult = featuredDeferred.await()
                    val trendingResult = trendingDeferred.await()
                    val recommendedResult = recommendedDeferred.await()
                    if (featuredResult.isFailure && trendingResult.isFailure && recommendedResult.isFailure) {
                        throw featuredResult.exceptionOrNull() ?: IllegalStateException("Could not load the home feed.")
                    }
                    val featured = featuredResult.getOrElse { emptyList() }.filter { it.status == "published" }
                    val trending = trendingResult.getOrElse { emptyList() }.filter { it.status == "published" }
                    val recommended = recommendedResult.getOrElse { emptyList() }.filter { it.status == "published" }
                    // If nothing is marked featured, the top trending entry becomes the poster so the home
                    // layout stays complete on small catalogues. The data is still real and published.
                    val hero = if (featured.isNotEmpty()) featured else trending.take(1)
                    val unread = notificationsDeferred.await().count { it.readAt == null }
                    HomeUiState(
                        type = type,
                        loaded = true,
                        loading = false,
                        refreshing = false,
                        error = null,
                        featured = hero,
                        trending = trending,
                        recommended = recommended,
                        unreadNotifications = unread,
                    )
                }
            }
            result.onSuccess { next ->
                _state.value = next.copy(installingIds = _state.value.installingIds)
            }.onFailure { error ->
                _state.value = _state.value.copy(
                    loading = false,
                    refreshing = false,
                    error = error.displayMessage(),
                )
            }
        }
    }

    fun install(app: Application, onResult: (Result<String>) -> Unit) {
        if (app.id in _state.value.installingIds) return
        _state.value = _state.value.copy(installingIds = _state.value.installingIds + app.id)
        viewModelScope.launch {
            val result = installCoordinator.start(app)
            _state.value = _state.value.copy(installingIds = _state.value.installingIds - app.id)
            onResult(result)
        }
    }
}
