package com.elvett.app.ui.screens.search

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.Category
import com.elvett.app.data.model.SearchFilters
import com.elvett.app.data.model.SearchIntent
import com.elvett.app.data.model.Tag
import com.elvett.app.data.repository.InstallCoordinator
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.domain.repository.PreferencesRepository
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class SearchFallback(
    val intent: SearchIntent,
    val apps: List<Application>,
)

data class SearchUiState(
    val query: String = "",
    val filters: SearchFilters = SearchFilters(),
    val categories: List<Category> = emptyList(),
    val tags: List<Tag> = emptyList(),
    val recentSearches: List<String> = emptyList(),
    val loading: Boolean = false,
    val loadingMore: Boolean = false,
    val searched: Boolean = false,
    val results: List<Application> = emptyList(),
    val fallback: SearchFallback? = null,
    val error: String? = null,
    val endReached: Boolean = false,
    val installingIds: Set<String> = emptySet(),
)

@OptIn(FlowPreview::class)
@HiltViewModel
class SearchViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val catalog: CatalogRepository,
    private val preferences: PreferencesRepository,
    private val installCoordinator: InstallCoordinator,
    downloads: DownloadsRepository,
) : ViewModel() {

    private val initialType = savedStateHandle.get<String>("type")?.takeIf { it == "game" || it == "app" }
    private val queryFlow = MutableStateFlow("")
    private val filterFlow = MutableStateFlow(SearchFilters(type = initialType))
    private val nonceFlow = MutableStateFlow(0)

    private val _state = MutableStateFlow(SearchUiState(filters = filterFlow.value))
    val state: StateFlow<SearchUiState> = _state.asStateFlow()
    val activeDownloads = downloads.activeCount.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    private var mode: SearchMode = SearchMode.NONE

    private enum class SearchMode { NONE, NORMAL, FALLBACK }

    init {
        viewModelScope.launch {
            catalog.getCategories(null).onSuccess { list -> _state.update { it.copy(categories = list) } }
            catalog.getTopTags().onSuccess { list -> _state.update { it.copy(tags = list) } }
        }
        viewModelScope.launch {
            preferences.localSearchHistory.collect { history -> _state.update { it.copy(recentSearches = history) } }
        }
        viewModelScope.launch {
            combine(queryFlow.debounce(320), filterFlow, nonceFlow) { query, filters, nonce -> Triple(query.trim(), filters, nonce) }
                .distinctUntilChanged()
                .collect { (query, filters, _) ->
                    if (query.isBlank()) showIdle() else executeSearch(query, filters)
                }
        }
    }

    fun onQueryChange(value: String) {
        _state.update { it.copy(query = value.take(120)) }
        queryFlow.value = value.take(120)
    }

    fun onSubmit() {
        val query = _state.value.query.trim()
        if (query.length < 1) return
        viewModelScope.launch {
            preferences.addSearchTerm(query)
            catalog.recordSearch(query)
        }
        nonceFlow.value += 1
    }

    fun onSuggestion(text: String) {
        _state.update { it.copy(query = text) }
        queryFlow.value = text
        onSubmit()
    }

    fun clearRecentSearches() {
        viewModelScope.launch { preferences.clearSearchHistory() }
    }

    fun applyFilters(filters: SearchFilters) {
        _state.update { it.copy(filters = filters) }
        filterFlow.value = filters
    }

    fun clearFilters() {
        applyFilters(SearchFilters(type = initialType))
    }

    fun clearFiltersForFallback() {
        applyFilters(SearchFilters(type = _state.value.filters.type))
        nonceFlow.value += 1
    }

    fun refresh() {
        nonceFlow.value += 1
        val current = _state.value
        if (current.query.isBlank()) return
        viewModelScope.launch { executeSearch(current.query.trim(), filterFlow.value) }
    }

    private fun showIdle() {
        mode = SearchMode.NONE
        _state.update {
            it.copy(loading = false, loadingMore = false, searched = false, results = emptyList(), fallback = null, error = null, endReached = false)
        }
    }

    private suspend fun executeSearch(query: String, filters: SearchFilters) {
        mode = SearchMode.NONE
        _state.update {
            it.copy(loading = true, loadingMore = false, searched = true, results = emptyList(), fallback = null, error = null, endReached = false)
        }
        val result = catalog.search(query = query, filters = filters, limit = PAGE_SIZE, offset = 0)
        result.onSuccess { apps ->
            if (apps.isNotEmpty()) {
                mode = SearchMode.NORMAL
                _state.update {
                    it.copy(
                        loading = false,
                        results = apps,
                        fallback = null,
                        error = null,
                        endReached = apps.size < PAGE_SIZE,
                    )
                }
                return
            }
            val intent = catalog.searchIntent(query).getOrNull()
            if (intent != null && intent.categorySlug.isNotBlank()) {
                val fallbackFilters = SearchFilters(categorySlug = intent.categorySlug, freeOnly = true)
                val alternatives = catalog.search(query = "", filters = fallbackFilters, limit = PAGE_SIZE, offset = 0).getOrElse { emptyList() }
                if (alternatives.isNotEmpty()) {
                    mode = SearchMode.FALLBACK
                    _state.update {
                        it.copy(
                            loading = false,
                            results = emptyList(),
                            fallback = SearchFallback(intent, alternatives),
                            error = null,
                            endReached = alternatives.size < PAGE_SIZE,
                        )
                    }
                    return
                }
            }
            mode = SearchMode.NORMAL
            _state.update { it.copy(loading = false, results = emptyList(), fallback = null, endReached = true) }
        }.onFailure { error ->
            mode = SearchMode.NONE
            _state.update { it.copy(loading = false, error = error.displayMessage(), endReached = true) }
        }
    }

    fun loadMore() {
        val current = _state.value
        if (current.loading || current.loadingMore || current.endReached || !current.searched) return
        val query = current.query.trim()
        if (query.isBlank()) return
        val capturedMode = mode
        val offset = if (capturedMode == SearchMode.FALLBACK) current.fallback?.apps?.size ?: 0 else current.results.size
        _state.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            if (capturedMode == SearchMode.FALLBACK) {
                val intent = current.fallback?.intent ?: return@launch
                val filters = SearchFilters(categorySlug = intent.categorySlug, freeOnly = true)
                val more = catalog.search("", filters, PAGE_SIZE, offset)
                more.onSuccess { apps ->
                    if (mode != SearchMode.FALLBACK) return@onSuccess
                    _state.update { state ->
                        val merged = (state.fallback?.apps.orEmpty() + apps).distinctBy { it.id }
                        state.copy(
                            loadingMore = false,
                            fallback = state.fallback?.copy(apps = merged),
                            endReached = apps.size < PAGE_SIZE,
                        )
                    }
                }.onFailure { error ->
                    _state.update { it.copy(loadingMore = false, error = error.displayMessage()) }
                }
            } else if (capturedMode == SearchMode.NORMAL) {
                val more = catalog.search(query, filterFlow.value, PAGE_SIZE, offset)
                more.onSuccess { apps ->
                    if (mode != SearchMode.NORMAL) return@onSuccess
                    _state.update { state ->
                        state.copy(
                            loadingMore = false,
                            results = (state.results + apps).distinctBy { it.id },
                            endReached = apps.size < PAGE_SIZE,
                        )
                    }
                }.onFailure { error ->
                    _state.update { it.copy(loadingMore = false, error = error.displayMessage()) }
                }
            } else {
                _state.update { it.copy(loadingMore = false) }
            }
        }
    }

    fun install(app: Application, onResult: (Result<String>) -> Unit) {
        if (app.id in _state.value.installingIds) return
        _state.update { it.copy(installingIds = it.installingIds + app.id) }
        viewModelScope.launch {
            val result = installCoordinator.start(app)
            _state.update { it.copy(installingIds = it.installingIds - app.id) }
            onResult(result)
        }
    }

    private companion object {
        const val PAGE_SIZE = 24
    }
}
