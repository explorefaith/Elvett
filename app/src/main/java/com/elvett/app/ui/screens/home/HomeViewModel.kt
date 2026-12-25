package com.elvett.app.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.Category
import com.elvett.app.data.repository.InstallCoordinator
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class SectionStyle { COMPACT, RANKED, LIST }

data class HomeSection(
    val key: String,
    val title: String,
    val subtitle: String? = null,
    val style: SectionStyle = SectionStyle.COMPACT,
    val apps: List<Application> = emptyList(),
)

data class HomeUiState(
    val type: String = "game",
    val loaded: Boolean = false,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val error: String? = null,
    val categories: List<Category> = emptyList(),
    val selectedCategory: Category? = null,
    val categoryApps: List<Application> = emptyList(),
    val categoryLoading: Boolean = false,
    val featured: List<Application> = emptyList(),
    val sections: List<HomeSection> = emptyList(),
    val installingIds: Set<String> = emptySet(),
) {
    val isEmpty: Boolean get() = !loading && error == null && featured.isEmpty() && sections.all { it.apps.isEmpty() } && selectedCategory == null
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
        fetch(type, isRefresh = false)
    }

    fun refresh() {
        val current = _state.value
        if (current.refreshing) return
        _state.value = current.copy(refreshing = true, error = null)
        fetch(current.type, isRefresh = true)
    }

    private fun fetch(type: String, isRefresh: Boolean) {
        viewModelScope.launch {
            val definitions = buildDefinitions(type)
            val result = runCatching {
                coroutineScope {
                    val categoriesDeferred = async { catalog.getCategories(type) }
                    val featuredDeferred = async { catalog.discover(type, "featured", limit = 6) }
                    val sectionDefs = definitions.map { def ->
                        async {
                            def to (catalog.discover(
                                type = type,
                                section = def.key,
                                limit = if (def.style == SectionStyle.LIST) 12 else 10,
                            ).getOrElse { emptyList() })
                        }
                    }
                    val categories = categoriesDeferred.await().getOrThrow()
                    val featured = featuredDeferred.await().getOrThrow()
                    val sections = sectionDefs.awaitAll().map { (def, apps) ->
                        def.copy(apps = apps.filter { it.status == "published" })
                    }
                    Triple(categories, featured, sections)
                }
            }
            result.onSuccess { (categories, featured, sections) ->
                _state.value = _state.value.copy(
                    loaded = true,
                    loading = false,
                    refreshing = false,
                    error = null,
                    categories = categories,
                    featured = featured,
                    sections = sections,
                )
            }.onFailure { error ->
                _state.value = _state.value.copy(
                    loading = false,
                    refreshing = false,
                    error = error.displayMessage(),
                )
            }
        }
    }

    fun selectCategory(category: Category?) {
        val current = _state.value
        if (category?.slug == current.selectedCategory?.slug) {
            _state.value = current.copy(selectedCategory = null, categoryApps = emptyList(), categoryLoading = false)
            return
        }
        _state.value = current.copy(
            selectedCategory = category,
            categoryApps = emptyList(),
            categoryLoading = category != null,
        )
        if (category == null) return
        viewModelScope.launch {
            catalog.discover(current.type, "recommended", category.slug, limit = 40)
                .onSuccess { apps ->
                    if (_state.value.selectedCategory?.slug == category.slug) {
                        _state.value = _state.value.copy(categoryApps = apps, categoryLoading = false)
                    }
                }
                .onFailure { error ->
                    if (_state.value.selectedCategory?.slug == category.slug) {
                        _state.value = _state.value.copy(categoryApps = emptyList(), categoryLoading = false, error = error.displayMessage())
                    }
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

    private fun buildDefinitions(type: String): List<HomeSection> {
        val gameDefinitions = listOf(
            HomeSection("trending", "Trending now", "What players are picking up this week"),
            HomeSection("popular", "Popular games", "The most installed games on Elvett", style = SectionStyle.RANKED),
            HomeSection("new", "New releases", "Fresh from GitHub Releases"),
            HomeSection("editors_pick", "Editor's picks", "Chosen for craft, not hype", style = SectionStyle.RANKED),
            HomeSection("top_rated", "Top rated", "Loved by the people who play them"),
            HomeSection("recently_updated", "Recently updated", "New versions, new reasons to play"),
            HomeSection("recommended", "Recommended for you", "A considered mix across genres", style = SectionStyle.LIST),
        )
        val appDefinitions = listOf(
            HomeSection("trending", "Trending apps", "What people are installing now"),
            HomeSection("new", "New applications", "Just published and verified"),
            HomeSection("popular", "Most downloaded", "The apps Elvett users rely on", style = SectionStyle.RANKED),
            HomeSection("top_rated", "Highest rated", "Quietly excellent tools"),
            HomeSection("recently_updated", "Recently updated", "Actively maintained software"),
            HomeSection("editors_pick", "Editor's choice", "Small teams, careful work", style = SectionStyle.RANKED),
            HomeSection("recommended", "Recommended for you", "Useful additions for your phone", style = SectionStyle.LIST),
        )
        return if (type == "game") gameDefinitions else appDefinitions
    }
}
