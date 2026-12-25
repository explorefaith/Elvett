package com.elvett.app.ui.screens.search

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.elvett.app.data.model.Application
import com.elvett.app.ui.components.AppListCard
import com.elvett.app.ui.components.ErrorState
import com.elvett.app.ui.components.FilterChipElvett
import com.elvett.app.ui.components.InlineMessage
import com.elvett.app.ui.components.LoadingFeed
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.components.SecondaryButton
import com.elvett.app.ui.components.SectionHeader
import com.elvett.app.ui.util.displayMessage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SearchScreen(
    onClose: () -> Unit,
    onOpenApp: (String) -> Unit,
    onOpenDownloads: () -> Unit,
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val focusRequester = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    var showFilters by remember { mutableStateOf(false) }

    BackHandler(onBack = onClose)

    LaunchedEffect(Unit) {
        delay(280)
        runCatching { focusRequester.requestFocus() }
        keyboard?.show()
    }

    val onGet: (Application) -> Unit = { app ->
        viewModel.install(app) { result ->
            result.onSuccess {
                scope.launch {
                    val shown = snackbarHostState.showSnackbar("Download started for ${app.name}", actionLabel = "View", withDismissAction = true)
                    if (shown == SnackbarResult.ActionPerformed) onOpenDownloads()
                }
            }.onFailure { error ->
                scope.launch { snackbarHostState.showSnackbar(error.displayMessage()) }
            }
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .statusBarsPadding()
                .imePadding(),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 6.dp, end = 16.dp, top = 8.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onClose) {
                    Icon(Icons.Rounded.ArrowBack, contentDescription = "Close search", tint = MaterialTheme.colorScheme.onBackground)
                }
                Surface(
                    modifier = Modifier.weight(1f).height(50.dp),
                    shape = RoundedCornerShape(15.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                    Row(
                        modifier = Modifier.fillMaxSize().padding(start = 13.dp, end = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.Search, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(10.dp))
                        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (state.query.isEmpty()) {
                                Text("Apps, games, developers, packages", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            BasicTextField(
                                value = state.query,
                                onValueChange = viewModel::onQueryChange,
                                modifier = Modifier.fillMaxWidth().focusRequester(focusRequester),
                                singleLine = true,
                                textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                                cursorBrush = SolidColor(MaterialTheme.colorScheme.secondary),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(onSearch = {
                                    viewModel.onSubmit()
                                    keyboard?.hide()
                                }),
                            )
                        }
                        if (state.query.isNotEmpty()) {
                            IconButton(onClick = { viewModel.onQueryChange("") }, modifier = Modifier.size(38.dp)) {
                                Icon(Icons.Rounded.Close, contentDescription = "Clear search", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }

            if (state.query.isBlank()) {
                SearchIdleContent(
                    state = state,
                    onSuggestion = viewModel::onSuggestion,
                    onClearRecent = viewModel::clearRecentSearches,
                )
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(start = 20.dp, end = 16.dp, top = 4.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = when {
                            state.loading -> "Searching…"
                            state.fallback != null -> "No exact match"
                            state.results.isNotEmpty() -> "${state.results.size}${if (state.endReached) "" else "+"} result${if (state.results.size == 1) "" else "s"}"
                            state.error != null -> "Search paused"
                            state.searched -> "No results"
                            else -> ""
                        },
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                    )
                    Surface(
                        onClick = { showFilters = true },
                        shape = RoundedCornerShape(100),
                        color = if (state.filters.activeCount > 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                        contentColor = if (state.filters.activeCount > 0) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                        border = BorderStroke(1.dp, if (state.filters.activeCount > 0) androidx.compose.ui.graphics.Color.Transparent else MaterialTheme.colorScheme.outline),
                    ) {
                        Row(Modifier.padding(horizontal = 13.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.Tune, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(
                                if (state.filters.activeCount > 0) "Filters · ${state.filters.activeCount}" else "Filters",
                                style = MaterialTheme.typography.labelLarge,
                            )
                        }
                    }
                }
                if (state.filters.activeCount > 0) {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val labels = filterLabels(state)
                        labels.forEach { label -> FilterChipElvett(text = label, selected = true, onClick = { showFilters = true }) }
                        TextButton(onClick = viewModel::clearFilters) { Text("Clear all", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary) }
                    }
                }

                Box(Modifier.weight(1f).fillMaxWidth()) {
                    when {
                        state.loading -> LoadingFeed(rows = 5)
                        state.error != null && state.results.isEmpty() && state.fallback == null -> ErrorState(message = state.error ?: "", onRetry = viewModel::refresh)
                        state.fallback != null -> {
                            val fallback = state.fallback
                            LazyColumn(contentPadding = PaddingValues(bottom = 108.dp)) {
                                item(key = "fallback-notice") {
                                    FallbackNotice(
                                        query = state.query.trim(),
                                        fallback = fallback!!,
                                        hasFilters = state.filters.activeCount > 0,
                                        onClearFilters = { viewModel.clearFiltersForFallback() },
                                        onEditFilters = { showFilters = true },
                                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                                    )
                                }
                                if (fallback!!.intent.relatedTerms.isNotEmpty()) {
                                    item(key = "fallback-related") {
                                        Column(Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                                            Text("Related searches", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Spacer(Modifier.height(8.dp))
                                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                                fallback.intent.relatedTerms.take(6).forEach { term ->
                                                    FilterChipElvett(term, false, { viewModel.onSuggestion(term) })
                                                }
                                            }
                                        }
                                    }
                                }
                                item(key = "fallback-head") {
                                    SectionHeader(
                                        title = "Alternatives in ${fallback.intent.categoryName}",
                                        subtitle = "Relevant applications from the same category",
                                        modifier = Modifier.padding(top = 14.dp, bottom = 8.dp),
                                    )
                                }
                                items(fallback.apps, key = { "fb-${it.id}" }) { app ->
                                    AppListCard(
                                        app = app,
                                        onClick = { onOpenApp(app.id) },
                                        onGet = { onGet(app) },
                                        installLabel = if (app.id in state.installingIds) "…" else "Get",
                                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                                    )
                                }
                                item(key = "fallback-footer") { SearchFooter(state, viewModel::loadMore) }
                            }
                        }
                        state.results.isEmpty() && state.searched -> EmptySearchContent(
                            query = state.query.trim(),
                            state = state,
                            onSuggestion = viewModel::onSuggestion,
                            onEditFilters = { showFilters = true },
                            onClearFilters = viewModel::clearFilters,
                        )
                        else -> LazyColumn(contentPadding = PaddingValues(bottom = 108.dp)) {
                            item(key = "top-space") { Spacer(Modifier.height(6.dp)) }
                            items(state.results, key = { it.id }) { app ->
                                AppListCard(
                                    app = app,
                                    onClick = { onOpenApp(app.id) },
                                    onGet = { onGet(app) },
                                    installLabel = if (app.id in state.installingIds) "…" else "Get",
                                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                                )
                                if (app.id == state.results.lastOrNull()?.id) {
                                    LaunchedEffect(state.results.size) {
                                        if (!state.endReached && state.error == null) viewModel.loadMore()
                                    }
                                }
                            }
                            item(key = "footer") { SearchFooter(state, viewModel::loadMore) }
                        }
                    }
                }
            }
        }
    }

    if (showFilters) {
        FiltersSheet(
            initial = state.filters,
            categories = state.categories,
            onApply = {
                viewModel.applyFilters(it)
                showFilters = false
            },
            onDismiss = { showFilters = false },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SearchIdleContent(
    state: SearchUiState,
    onSuggestion: (String) -> Unit,
    onClearRecent: () -> Unit,
) {
    LazyColumn(contentPadding = PaddingValues(bottom = 108.dp)) {
        if (state.recentSearches.isNotEmpty()) {
            item(key = "recent-head") {
                SectionHeader(
                    title = "Recent searches",
                    actionLabel = "Clear",
                    onAction = onClearRecent,
                    modifier = Modifier.padding(top = 8.dp, bottom = 8.dp),
                )
            }
            item(key = "recent") {
                FlowRow(
                    modifier = Modifier.padding(horizontal = 20.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.recentSearches.forEach { term ->
                        Surface(
                            onClick = { onSuggestion(term) },
                            shape = RoundedCornerShape(100),
                            color = MaterialTheme.colorScheme.surface,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        ) {
                            Row(Modifier.padding(horizontal = 13.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.History, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(term, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
        if (state.categories.isNotEmpty()) {
            item(key = "categories-head") {
                SectionHeader(
                    title = "Browse categories",
                    subtitle = "Start with a category that fits",
                    modifier = Modifier.padding(top = 24.dp, bottom = 10.dp),
                )
            }
            item(key = "categories") {
                FlowRow(
                    modifier = Modifier.padding(horizontal = 20.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.categories.forEach { category ->
                        FilterChipElvett(text = category.name, selected = false, onClick = { onSuggestion(category.name) })
                    }
                }
            }
        }
        if (state.tags.isNotEmpty()) {
            item(key = "tags-head") {
                SectionHeader(
                    title = "Popular searches",
                    subtitle = "Tags people look for",
                    modifier = Modifier.padding(top = 26.dp, bottom = 10.dp),
                )
            }
            item(key = "tags") {
                FlowRow(
                    modifier = Modifier.padding(horizontal = 20.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.tags.take(18).forEach { tag ->
                        FilterChipElvett(text = tag.name, selected = false, onClick = { onSuggestion(tag.name) })
                    }
                }
            }
        }
        item(key = "search-tip") {
            Text(
                text = "Search by application name, developer, description, category, package identifier, keyword or tag.",
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 26.dp),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun FallbackNotice(
    query: String,
    fallback: SearchFallback,
    hasFilters: Boolean,
    onClearFilters: () -> Unit,
    onEditFilters: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
    ) {
        Column(Modifier.padding(16.dp)) {
            Text("No exact match for “$query”", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
            Spacer(Modifier.height(5.dp))
            Text(
                text = fallback.intent.reason.ifBlank { "Your search seems closest to ${fallback.intent.categoryName}. Here are relevant applications from that category." },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SecondaryButton(text = "Modify filters", onClick = onEditFilters, modifier = Modifier.weight(1f))
                if (hasFilters) PrimaryButton(text = "Clear filters", onClick = onClearFilters, modifier = Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun EmptySearchContent(
    query: String,
    state: SearchUiState,
    onSuggestion: (String) -> Unit,
    onEditFilters: () -> Unit,
    onClearFilters: () -> Unit,
) {
    val related = remember(query, state.tags, state.categories) {
        val words = query.lowercase().split(Regex("[^a-z0-9]+")).filter { it.length >= 2 }
        val fromCategories = state.categories.filter { c -> words.any { c.name.lowercase().contains(it) || c.slug.contains(it) } }.map { it.name }
        val fromTags = state.tags.filter { t -> words.any { t.name.lowercase().contains(it) || t.slug.contains(it) } }.map { it.name }
        (fromCategories + fromTags).distinct().take(6)
    }
    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Surface(shape = androidx.compose.foundation.shape.CircleShape, color = MaterialTheme.colorScheme.surfaceVariant, modifier = Modifier.size(64.dp)) {
            Box(contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.SearchOff, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(28.dp))
            }
        }
        Spacer(Modifier.height(16.dp))
        Text("No results for “$query”", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground)
        Spacer(Modifier.height(6.dp))
        Text(
            "Check the spelling or try a broader term. Filters can also hide matches.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(16.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SecondaryButton("Edit filters", onEditFilters)
            if (state.filters.activeCount > 0) PrimaryButton("Clear filters", onClearFilters)
        }
        if (related.isNotEmpty()) {
            Spacer(Modifier.height(22.dp))
            Text("Related searches", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                related.forEach { term -> FilterChipElvett(term, false, { onSuggestion(term) }) }
            }
        }
    }
}

@Composable
private fun SearchFooter(state: SearchUiState, onLoadMore: () -> Unit) {
    Box(Modifier.fillMaxWidth().padding(vertical = 14.dp), contentAlignment = Alignment.Center) {
        when {
            state.loadingMore -> CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
            state.error != null -> InlineMessage(text = state.error, isError = true, modifier = Modifier.padding(horizontal = 20.dp))
            !state.endReached -> TextButton(onClick = onLoadMore) { Text("Load more results", color = MaterialTheme.colorScheme.secondary, style = MaterialTheme.typography.labelLarge) }
            (state.results.isNotEmpty() || state.fallback != null) -> Text("End of results", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f))
        }
    }
}

private fun filterLabels(state: SearchUiState): List<String> {
    val f = state.filters
    val labels = mutableListOf<String>()
    f.type?.let { labels += if (it == "game") "Games" else "Apps" }
    f.categorySlug?.let { slug -> labels += state.categories.firstOrNull { it.slug == slug }?.name ?: slug }
    f.minRating?.let { labels += "$it+ stars" }
    f.minDownloads?.let { labels += "${com.elvett.app.ui.util.formatCount(it)}+ downloads" }
    f.updatedWithinDays?.let { labels += "Updated in ${it}d" }
    f.publishedWithinDays?.let { labels += "New in ${it}d" }
    f.minSdk?.let { labels += "Android with API $it+" }
    f.architecture?.let { labels += it }
    if (!f.freeOnly) labels += "Including all pricing" else labels += "Free only"
    return labels
}
