package com.elvett.app.ui.screens.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.elvett.app.data.model.Application
import com.elvett.app.ui.components.AppListCard
import com.elvett.app.ui.components.CategoryTile
import com.elvett.app.ui.components.CompactAppCard
import com.elvett.app.ui.components.ElvettWordmark
import com.elvett.app.ui.components.EmptyState
import com.elvett.app.ui.components.ErrorState
import com.elvett.app.ui.components.FeaturedCard
import com.elvett.app.ui.components.FeaturedEditorialCard
import com.elvett.app.ui.components.LoadingFeed
import com.elvett.app.ui.components.RankedAppRow
import com.elvett.app.ui.components.SectionHeader
import com.elvett.app.ui.util.displayMessage
import com.elvett.app.ui.util.greeting
import kotlinx.coroutines.launch

@Composable
fun HomeScreen(
    appType: String,
    onOpenApp: (String) -> Unit,
    onOpenDownloads: () -> Unit,
    onExplore: (String?) -> Unit,
    viewModel: HomeViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val activeDownloads by viewModel.activeDownloads.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val isGames = appType == "game"

    LaunchedEffect(appType) { viewModel.load(appType) }

    val onGet: (Application) -> Unit = remember(viewModel, snackbarHostState, scope) {
        { app ->
            viewModel.install(app) { result ->
                result.onSuccess {
                    scope.launch {
                        val shown = snackbarHostState.showSnackbar(
                            message = "Download started for ${app.name}",
                            actionLabel = "View",
                            withDismissAction = true,
                        )
                        if (shown == SnackbarResult.ActionPerformed) onOpenDownloads()
                    }
                }.onFailure { error ->
                    scope.launch { snackbarHostState.showSnackbar(error.displayMessage()) }
                }
            }
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 118.dp),
            ) {
                item(key = "header") {
                    HomeHeader(
                        isGames = isGames,
                        activeDownloads = activeDownloads,
                        onOpenDownloads = onOpenDownloads,
                        onRefresh = viewModel::refresh,
                        refreshing = state.refreshing,
                    )
                }

                if (state.loading) {
                    item(key = "loading") {
                        Column {
                            Spacer(Modifier.height(8.dp))
                            LoadingFeed(rows = 4)
                            Spacer(Modifier.height(12.dp))
                            LoadingFeed(rows = 3)
                        }
                    }
                } else if (state.error != null && state.featured.isEmpty()) {
                    item(key = "error") {
                        ErrorState(message = state.error ?: "", onRetry = viewModel::refresh)
                    }
                } else {
                    if (state.featured.isNotEmpty()) {
                        item(key = "hero") {
                            val hero = state.featured.first()
                            Column(Modifier.padding(horizontal = 20.dp)) {
                                Spacer(Modifier.height(6.dp))
                                FeaturedEditorialCard(app = hero, onClick = { onOpenApp(hero.id) }, onGet = { onGet(hero) })
                            }
                        }
                        if (state.featured.size > 1) {
                            item(key = "featured-row") {
                                Column {
                                    Spacer(Modifier.height(26.dp))
                                    SectionHeader(
                                        title = if (isGames) "Featured games" else "Featured apps",
                                        subtitle = "A closer look at standout releases",
                                        actionLabel = "See all",
                                        onAction = { onExplore(appType) },
                                    )
                                    Spacer(Modifier.height(12.dp))
                                    LazyRow(
                                        contentPadding = PaddingValues(horizontal = 20.dp),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        items(state.featured.drop(1), key = { it.id }) { app ->
                                            FeaturedCard(app = app, onClick = { onOpenApp(app.id) }, onGet = { onGet(app) })
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (state.categories.isNotEmpty()) {
                        item(key = "categories") {
                            Column {
                                Spacer(Modifier.height(28.dp))
                                SectionHeader(
                                    title = if (isGames) "Browse by genre" else "Browse by category",
                                    subtitle = if (state.selectedCategory == null) "Narrow the shelf to what you need" else "Tap again to clear",
                                )
                                Spacer(Modifier.height(12.dp))
                                LazyRow(
                                    contentPadding = PaddingValues(horizontal = 20.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    items(state.categories, key = { it.slug }) { category ->
                                        CategoryTile(
                                            name = category.name,
                                            selected = state.selectedCategory?.slug == category.slug,
                                            onClick = { viewModel.selectCategory(category) },
                                        )
                                    }
                                }
                            }
                        }
                    }

                    if (state.selectedCategory != null) {
                        val category = state.selectedCategory
                        item(key = "category-header") {
                            Column {
                                Spacer(Modifier.height(26.dp))
                                SectionHeader(
                                    title = category?.name ?: "",
                                    subtitle = category?.description ?: "Applications in this category",
                                    actionLabel = "Clear",
                                    onAction = { viewModel.selectCategory(null) },
                                )
                                Spacer(Modifier.height(12.dp))
                            }
                        }
                        when {
                            state.categoryLoading -> item(key = "category-loading") { LoadingFeed(rows = 4) }
                            state.categoryApps.isEmpty() -> item(key = "category-empty") {
                                EmptyState(
                                    title = "Nothing in this category yet",
                                    message = "New ${if (isGames) "games" else "apps"} appear here after they pass release checks.",
                                    actionLabel = "Show all",
                                    onAction = { viewModel.selectCategory(null) },
                                )
                            }
                            else -> items(state.categoryApps, key = { "cat-${it.id}" }) { app ->
                                AppListCard(
                                    app = app,
                                    onClick = { onOpenApp(app.id) },
                                    onGet = { onGet(app) },
                                    installLabel = if (app.id in state.installingIds) "…" else "Get",
                                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                                )
                            }
                        }
                    } else {
                        if (state.featured.isEmpty() && state.sections.all { it.apps.isEmpty() }) {
                            item(key = "empty") {
                                EmptyState(
                                    title = if (isGames) "No games published yet" else "No applications published yet",
                                    message = "Elvett lists only verified GitHub Releases. Check back soon, or publish the first one from the Developer Portal.",
                                    actionLabel = "Explore everything",
                                    onAction = { onExplore(appType) },
                                )
                            }
                        }
                        state.sections.forEach { section ->
                            if (section.apps.isNotEmpty()) {
                                when (section.style) {
                                    SectionStyle.COMPACT -> item(key = "section-${section.key}") {
                                        Column {
                                            Spacer(Modifier.height(28.dp))
                                            SectionHeader(
                                                title = section.title,
                                                subtitle = section.subtitle,
                                                actionLabel = "See all",
                                                onAction = { onExplore(appType) },
                                            )
                                            Spacer(Modifier.height(12.dp))
                                            LazyRow(
                                                contentPadding = PaddingValues(horizontal = 20.dp),
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                items(section.apps, key = { "${section.key}-${it.id}" }) { app ->
                                                    CompactAppCard(
                                                        app = app,
                                                        onClick = { onOpenApp(app.id) },
                                                        onGet = { onGet(app) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    SectionStyle.RANKED -> item(key = "section-${section.key}") {
                                        Column {
                                            Spacer(Modifier.height(28.dp))
                                            SectionHeader(
                                                title = section.title,
                                                subtitle = section.subtitle,
                                                actionLabel = "See all",
                                                onAction = { onExplore(appType) },
                                            )
                                            Spacer(Modifier.height(12.dp))
                                            Column(
                                                modifier = Modifier.padding(horizontal = 20.dp),
                                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                section.apps.take(5).forEachIndexed { index, app ->
                                                    RankedAppRow(
                                                        rank = index + 1,
                                                        app = app,
                                                        onClick = { onOpenApp(app.id) },
                                                        onGet = { onGet(app) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    SectionStyle.LIST -> {
                                        item(key = "section-head-${section.key}") {
                                            Column {
                                                Spacer(Modifier.height(30.dp))
                                                SectionHeader(
                                                    title = section.title,
                                                    subtitle = section.subtitle,
                                                    actionLabel = "See all",
                                                    onAction = { onExplore(appType) },
                                                )
                                                Spacer(Modifier.height(12.dp))
                                            }
                                        }
                                        items(section.apps, key = { "${section.key}-${it.id}" }) { app ->
                                            AppListCard(
                                                app = app,
                                                onClick = { onOpenApp(app.id) },
                                                onGet = { onGet(app) },
                                                installLabel = if (app.id in state.installingIds) "…" else "Get",
                                                modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeHeader(
    isGames: Boolean,
    activeDownloads: Int,
    onOpenDownloads: () -> Unit,
    onRefresh: () -> Unit,
    refreshing: Boolean,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .padding(top = 10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 20.dp, end = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ElvettWordmark(markSize = 27.dp, textSize = 23)
            Spacer(Modifier.weight(1f))
            IconButton(onClick = onRefresh, enabled = !refreshing) {
                if (refreshing) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                } else {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Refresh feed", tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(21.dp))
                }
            }
            IconButton(onClick = onOpenDownloads) {
                BadgedBox(
                    badge = {
                        if (activeDownloads > 0) {
                            Badge(containerColor = MaterialTheme.colorScheme.secondary, contentColor = MaterialTheme.colorScheme.onSecondary) {
                                Text(activeDownloads.toString())
                            }
                        }
                    },
                ) {
                    Icon(Icons.Rounded.Download, contentDescription = "Downloads", tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(22.dp))
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        Text(
            text = if (isGames) "Games worth your time." else "Apps that earn their place.",
            modifier = Modifier.padding(horizontal = 20.dp),
            style = MaterialTheme.typography.headlineLarge,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(5.dp))
        Text(
            text = if (isGames) "${greeting()}. Considered games, verified releases." else "${greeting()}. Useful apps, quietly excellent.",
            modifier = Modifier.padding(horizontal = 20.dp),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(20.dp))
    }
}
