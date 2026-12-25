package com.elvett.app.ui.screens.details

import android.content.Intent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.ApplicationVersion
import com.elvett.app.data.model.DownloadStatus
import com.elvett.app.data.model.Review
import com.elvett.app.data.model.Screenshot
import com.elvett.app.ui.components.AppIcon
import com.elvett.app.ui.components.CompactAppCard
import com.elvett.app.ui.components.ElvettTopBar
import com.elvett.app.ui.components.ErrorState
import com.elvett.app.ui.components.InfoRow
import com.elvett.app.ui.components.Pill
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.components.RatingSummaryCard
import com.elvett.app.ui.components.ReviewCard
import com.elvett.app.ui.components.SectionHeader
import com.elvett.app.ui.components.VerifiedBadge
import com.elvett.app.ui.util.displayMessage
import com.elvett.app.ui.util.formatCount
import com.elvett.app.ui.util.formatDate
import com.elvett.app.ui.util.formatRating
import com.elvett.app.ui.util.formatSize
import com.elvett.app.ui.util.relativeTime
import kotlinx.coroutines.launch

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun DetailsScreen(
    onBack: () -> Unit,
    onOpenApp: (String) -> Unit,
    onOpenDeveloper: (String) -> Unit,
    onOpenReviews: (String) -> Unit,
    onOpenDownloads: () -> Unit,
    viewModel: DetailsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var fullScreenShot by remember { mutableStateOf<String?>(null) }
    var expandedDescription by remember { mutableStateOf(false) }
    var expandedHistory by remember { mutableStateOf(false) }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) viewModel.refreshOnResume()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(state.message) {
        val message = state.message ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(message, withDismissAction = true)
        viewModel.clearMessage()
    }

    val app = state.app
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            ElvettTopBar(
                title = "",
                onBack = onBack,
                actions = {
                    if (app != null) {
                        IconButton(onClick = {
                            val share = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_SUBJECT, app.name)
                                putExtra(Intent.EXTRA_TEXT, buildString {
                                    append("${app.name} by ${app.developerName} on Elvett")
                                    app.githubReleaseUrl?.let { append("\n$it") }
                                })
                            }
                            context.startActivity(Intent.createChooser(share, "Share ${app.name}"))
                        }) {
                            Icon(Icons.Rounded.Share, contentDescription = "Share ${app.name}", tint = MaterialTheme.colorScheme.onBackground)
                        }
                    }
                },
            )
        },
        bottomBar = {
            if (app != null) {
                InstallBar(
                    app = app,
                    state = state,
                    onPrimary = {
                        when {
                            state.installing -> Unit
                            state.installedVersionCode?.let { it >= app.versionCode } == true -> viewModel.openInstalled()
                            state.installedVersionCode?.let { it < app.versionCode } == true -> viewModel.install()
                            state.downloadRecord == null -> viewModel.install()
                            state.downloadRecord?.status == DownloadStatus.COMPLETED -> viewModel.launchInstaller()
                            state.downloadRecord?.status == DownloadStatus.PAUSED || state.downloadRecord?.status == DownloadStatus.FAILED -> viewModel.retryDownload()
                            state.downloadRecord?.status == DownloadStatus.CANCELED -> viewModel.install()
                            else -> Unit
                        }
                    },
                    onWishlist = { viewModel.toggleWishlist("wishlist") },
                    onSave = { viewModel.toggleWishlist("saved") },
                    onPause = viewModel::pauseDownload,
                    onOpenDownloads = onOpenDownloads,
                )
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading && app == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(strokeWidth = 2.dp)
                }
                state.error != null && app == null -> ErrorState(
                    message = state.error ?: "",
                    onRetry = viewModel::load,
                    modifier = Modifier.align(Alignment.Center),
                )
                app != null -> LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 32.dp),
                ) {
                    item(key = "header") {
                        DetailsHeader(app = app, onOpenDeveloper = { onOpenDeveloper(app.developerId) })
                    }

                    if (state.screenshots.isNotEmpty()) {
                        item(key = "screenshots-head") {
                            SectionHeader(title = "Screenshots", modifier = Modifier.padding(top = 26.dp, bottom = 10.dp))
                        }
                        item(key = "screenshots") {
                            LazyRow(
                                contentPadding = PaddingValues(horizontal = 20.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                items(state.screenshots, key = { it.id }) { shot ->
                                    Surface(
                                        onClick = { fullScreenShot = shot.url },
                                        modifier = Modifier.width(276.dp).aspectRatio(16f / 10f),
                                        shape = RoundedCornerShape(18.dp),
                                        color = MaterialTheme.colorScheme.surfaceVariant,
                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                                    ) {
                                        AsyncImage(
                                            model = ImageRequest.Builder(context).data(shot.url).crossfade(true).build(),
                                            contentDescription = shot.altText ?: "${app.name} screenshot",
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item(key = "about") {
                        Column {
                            SectionHeader(title = "About this ${if (app.isGame) "game" else "app"}", modifier = Modifier.padding(top = 28.dp, bottom = 10.dp))
                            Text(
                                text = app.description.ifBlank { app.shortDescription },
                                modifier = Modifier.padding(horizontal = 20.dp),
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = if (expandedDescription) Int.MAX_VALUE else 7,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (app.description.length > 360) {
                                TextButton(onClick = { expandedDescription = !expandedDescription }, modifier = Modifier.padding(horizontal = 8.dp)) {
                                    Text(if (expandedDescription) "Show less" else "Read more", color = MaterialTheme.colorScheme.secondary, style = MaterialTheme.typography.labelLarge)
                                }
                            }
                        }
                    }

                    item(key = "whats-new") {
                        Column(Modifier.padding(top = 18.dp)) {
                            SectionHeader(title = "What's new", subtitle = "${app.versionName} · ${formatDate(app.lastUpdatedAt ?: app.releaseDate)}", modifier = Modifier.padding(bottom = 10.dp))
                            Surface(
                                modifier = Modifier.padding(horizontal = 20.dp).fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                            ) {
                                Text(
                                    text = app.releaseNotes?.takeIf { it.isNotBlank() } ?: "No release notes were provided for this version.",
                                    modifier = Modifier.padding(16.dp),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    item(key = "info") {
                        Column {
                            SectionHeader(title = "Release details", modifier = Modifier.padding(top = 28.dp, bottom = 10.dp))
                            Surface(
                                modifier = Modifier.padding(horizontal = 20.dp).fillMaxWidth(),
                                shape = RoundedCornerShape(18.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                            ) {
                                Column(Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                                    InfoRow("Version", app.versionName.ifBlank { "—" })
                                    InfoRow("Version code", if (app.versionCode > 0) app.versionCode.toString() else "—")
                                    InfoRow("Released", formatDate(app.releaseDate))
                                    InfoRow("Last updated", formatDate(app.lastUpdatedAt))
                                    InfoRow("Download size", formatSize(app.downloadSize))
                                    InfoRow("Minimum Android", "${androidVersionName(app.minSdk)} (API ${app.minSdk})")
                                    InfoRow("Architectures", if (app.supportedArchitectures.isEmpty()) "Universal" else app.supportedArchitectures.joinToString(", "))
                                    InfoRow("Package", app.packageName.ifBlank { "—" })
                                    InfoRow("Category", app.categoryName)
                                    InfoRow("Repository", app.githubRepoFullName ?: "—")
                                    InfoRow("SHA-256", app.sha256.ifBlank { "Not available" })
                                }
                            }
                        }
                    }

                    item(key = "permissions") {
                        Column {
                            SectionHeader(
                                title = "Permissions",
                                subtitle = if (app.permissions.isEmpty()) "No permissions declared in the release manifest" else "Declared in the APK manifest and checked at publish time",
                                modifier = Modifier.padding(top = 26.dp, bottom = 10.dp),
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                if (app.permissions.isEmpty()) {
                                    Pill("None declared", container = MaterialTheme.colorScheme.surfaceVariant, content = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                            if (app.permissions.isNotEmpty()) {
                                androidx.compose.foundation.layout.FlowRow(
                                    modifier = Modifier.padding(horizontal = 20.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    app.permissions.take(24).forEach { permission ->
                                        Pill(
                                            text = permission.substringAfterLast('.').replace('_', ' '),
                                            container = MaterialTheme.colorScheme.surfaceVariant,
                                            content = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item(key = "links") {
                        val uriHandler = LocalUriHandler.current
                        Column {
                            SectionHeader(title = "Links", modifier = Modifier.padding(top = 26.dp, bottom = 8.dp))
                            if (!app.privacyPolicyUrl.isNullOrBlank()) {
                                LinkRow("Privacy policy", app.privacyPolicyUrl) { runCatching { uriHandler.openUri(app.privacyPolicyUrl) } }
                            }
                            if (!app.websiteUrl.isNullOrBlank()) {
                                LinkRow("Developer website", app.websiteUrl) { runCatching { uriHandler.openUri(app.websiteUrl) } }
                            }
                            if (!app.githubReleaseUrl.isNullOrBlank()) {
                                LinkRow("GitHub Release", app.githubReleaseUrl) { runCatching { uriHandler.openUri(app.githubReleaseUrl) } }
                            }
                        }
                    }

                    app.developer?.let { developer ->
                        item(key = "developer") {
                            Column {
                                SectionHeader(title = "Developer", modifier = Modifier.padding(top = 26.dp, bottom = 10.dp))
                                Surface(
                                    onClick = { onOpenDeveloper(developer.id) },
                                    modifier = Modifier.padding(horizontal = 20.dp).fillMaxWidth(),
                                    shape = RoundedCornerShape(18.dp),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                                ) {
                                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Box(
                                            modifier = Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(developer.name.take(1).uppercase(), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            if (!developer.avatarUrl.isNullOrBlank()) {
                                                AsyncImage(
                                                    model = ImageRequest.Builder(context).data(developer.avatarUrl).crossfade(true).build(),
                                                    contentDescription = developer.name,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize(),
                                                )
                                            }
                                        }
                                        Spacer(Modifier.width(12.dp))
                                        Column(Modifier.weight(1f)) {
                                            Text(developer.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            if (developer.verified) VerifiedBadge()
                                            if (!developer.description.isNullOrBlank()) {
                                                Text(developer.description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }

                    item(key = "reviews-head") {
                        SectionHeader(
                            title = "Ratings and reviews",
                            actionLabel = "See all",
                            onAction = { onOpenReviews(app.id) },
                            modifier = Modifier.padding(top = 28.dp, bottom = 10.dp),
                        )
                    }
                    item(key = "rating-summary") {
                        RatingSummaryCard(
                            ratingAverage = app.ratingAvg,
                            ratingCount = app.ratingCount,
                            distribution = state.distribution,
                            modifier = Modifier.padding(horizontal = 20.dp),
                        )
                    }
                    if (state.topReviews.isEmpty()) {
                        item(key = "no-reviews") {
                            Column(Modifier.padding(horizontal = 20.dp, vertical = 14.dp)) {
                                Text(
                                    "No reviews yet. Be the first to share a thoughtful review.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    } else {
                        items(state.topReviews, key = { "review-${it.id}" }) { review ->
                            ReviewCard(
                                review = review,
                                showActions = false,
                                modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                            )
                        }
                    }
                    item(key = "reviews-cta") {
                        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp)) {
                            PrimaryButton(
                                text = if (state.topReviews.any { it.userId.isNotEmpty() }) "Read and write reviews" else "Write the first review",
                                onClick = { onOpenReviews(app.id) },
                                modifier = Modifier.fillMaxWidth(),
                                tonal = true,
                            )
                        }
                    }

                    if (state.versions.isNotEmpty()) {
                        item(key = "history-head") {
                            SectionHeader(title = "Version history", modifier = Modifier.padding(top = 26.dp, bottom = 10.dp))
                        }
                        item(key = "history") {
                            Column(
                                modifier = Modifier.padding(horizontal = 20.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                val shown = if (expandedHistory) state.versions else state.versions.take(4)
                                shown.forEach { version -> VersionHistoryCard(version) }
                                if (state.versions.size > 4) {
                                    TextButton(onClick = { expandedHistory = !expandedHistory }) {
                                        Text(if (expandedHistory) "Show fewer versions" else "Show all ${state.versions.size} versions", color = MaterialTheme.colorScheme.secondary, style = MaterialTheme.typography.labelLarge)
                                    }
                                }
                            }
                        }
                    }

                    if (state.related.isNotEmpty()) {
                        item(key = "related-head") {
                            SectionHeader(title = "You might also like", subtitle = "Related ${if (app.isGame) "games" else "apps"}", modifier = Modifier.padding(top = 26.dp, bottom = 10.dp))
                        }
                        item(key = "related") {
                            LazyRow(
                                contentPadding = PaddingValues(horizontal = 20.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                items(state.related, key = { "rel-${it.id}" }) { related ->
                                    CompactAppCard(
                                        app = related,
                                        onClick = { onOpenApp(related.id) },
                                        onGet = { if (related.id == app.id) viewModel.install() else onOpenApp(related.id) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    fullScreenShot?.let { url ->
        ZoomableScreenshotDialog(url = url, onDismiss = { fullScreenShot = null })
    }
}

@Composable
private fun DetailsHeader(app: Application, onOpenDeveloper: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AppIcon(url = app.displayIcon, name = app.name, size = 92.dp)
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(app.name, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(2.dp))
                Text(
                    app.developerName,
                    modifier = Modifier.clip(RoundedCornerShape(4.dp)).clickable(onClick = onOpenDeveloper),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.secondary,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (app.developer?.verified == true) {
                    Spacer(Modifier.height(3.dp))
                    VerifiedBadge()
                }
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Pill(app.categoryName, container = MaterialTheme.colorScheme.secondaryContainer, content = MaterialTheme.colorScheme.onSecondaryContainer)
                    Pill(if (app.isFree) "Free" else "Paid", container = MaterialTheme.colorScheme.surfaceVariant, content = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
        ) {
            Row(Modifier.fillMaxWidth().padding(vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                HeaderStat(Modifier.weight(1f), if (app.ratingAvg > 0) formatRating(app.ratingAvg) else "New", buildString {
                    append(if (app.ratingCount == 1) "1 rating" else "${formatCount(app.ratingCount.toLong())} ratings")
                })
                Box(Modifier.width(1.dp).height(30.dp).background(MaterialTheme.colorScheme.outline))
                HeaderStat(Modifier.weight(1f), formatCount(app.downloadCount), "downloads")
                Box(Modifier.width(1.dp).height(30.dp).background(MaterialTheme.colorScheme.outline))
                HeaderStat(Modifier.weight(1f), formatSize(app.downloadSize), app.versionName.ifBlank { "version" })
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(app.shortDescription, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onBackground)
        Spacer(Modifier.height(10.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Updated ${relativeTime(app.lastUpdatedAt ?: app.publishedAt)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (app.ratingCount > 0) Text("·", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (app.ratingCount > 0) Text("${app.ratingCount} reviews", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun HeaderStat(modifier: Modifier, value: String, label: String) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
    }
}

@Composable
private fun InstallBar(
    app: Application,
    state: DetailsUiState,
    onPrimary: () -> Unit,
    onWishlist: () -> Unit,
    onSave: () -> Unit,
    onPause: () -> Unit,
    onOpenDownloads: () -> Unit,
) {
    val record = state.downloadRecord
    val installed = state.installedVersionCode
    val upToDate = installed != null && installed >= app.versionCode
    val hasUpdate = installed != null && !upToDate
    val active = record?.status == DownloadStatus.QUEUED || record?.status == DownloadStatus.RUNNING
    val label = when {
        state.installing -> "Preparing…"
        upToDate -> "Open"
        hasUpdate -> "Update"
        active -> "Downloading ${record?.progress ?: 0}%"
        record?.status == DownloadStatus.PAUSED -> "Resume download"
        record?.status == DownloadStatus.FAILED -> "Retry download"
        record?.status == DownloadStatus.COMPLETED -> "Install APK"
        else -> "Install"
    }
    Surface(
        color = MaterialTheme.colorScheme.background,
        shadowElevation = 12.dp,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.55f)),
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp)) {
            if (active) {
                LinearProgressIndicator(
                    progress = { (record?.progress ?: 0) / 100f },
                    modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(100)),
                    color = MaterialTheme.colorScheme.secondary,
                    trackColor = MaterialTheme.colorScheme.surfaceVariant,
                    drawStopIndicator = {},
                )
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = record?.error ?: "Downloading ${app.name} · verify with SHA-256 on finish",
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    TextButton(onClick = onPause, contentPadding = PaddingValues(horizontal = 8.dp)) {
                        Icon(Icons.Rounded.Pause, contentDescription = null, modifier = Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.width(3.dp))
                        Text("Pause", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    TextButton(onClick = onOpenDownloads, contentPadding = PaddingValues(horizontal = 8.dp)) {
                        Text("View", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary)
                    }
                }
            } else if (record?.status == DownloadStatus.PAUSED || record?.status == DownloadStatus.FAILED) {
                Text(
                    text = record.error ?: "Download paused. Resume continues from the saved part.",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (record.status == DownloadStatus.FAILED) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                )
                Spacer(Modifier.height(6.dp))
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onWishlist, enabled = true) {
                    Icon(
                        imageVector = if (state.inWishlist) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                        contentDescription = if (state.inWishlist) "Remove from wishlist" else "Add to wishlist",
                        tint = if (state.inWishlist) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onBackground,
                    )
                }
                IconButton(onClick = onSave) {
                    Icon(
                        imageVector = if (state.inSaved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                        contentDescription = if (state.inSaved) "Remove from saved" else "Save for later",
                        tint = if (state.inSaved) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onBackground,
                    )
                }
                Spacer(Modifier.width(8.dp))
                PrimaryButton(
                    text = label,
                    onClick = onPrimary,
                    modifier = Modifier.weight(1f),
                    loading = state.installing,
                    enabled = !active,
                )
            }
        }
    }
}

@Composable
private fun LinkRow(label: String, url: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onBackground)
            Text(url, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.Rounded.OpenInNew, contentDescription = null, tint = MaterialTheme.colorScheme.secondary, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun VersionHistoryCard(version: ApplicationVersion) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.65f)),
    ) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(version.versionName.ifBlank { "Version ${version.versionCode}" }, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                if (version.isCurrent) {
                    Spacer(Modifier.width(8.dp))
                    Pill("Current", container = MaterialTheme.colorScheme.secondaryContainer, content = MaterialTheme.colorScheme.onSecondaryContainer)
                }
                Spacer(Modifier.weight(1f))
                Text(formatDate(version.releaseDate), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(3.dp))
            Text(
                "Code ${version.versionCode} · ${formatSize(version.downloadSize)} · Android API ${version.minSdk}+",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (!version.releaseNotes.isNullOrBlank()) {
                Spacer(Modifier.height(7.dp))
                Text(version.releaseNotes, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun ZoomableScreenshotDialog(url: String, onDismiss: () -> Unit) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offsetX by remember { mutableFloatStateOf(0f) }
    var offsetY by remember { mutableFloatStateOf(0f) }
    val animatedScale by animateFloatAsState(scale, label = "zoom")
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .pointerInput(Unit) {
                    detectTransformGestures { _, pan, zoom, _ ->
                        scale = (scale * zoom).coerceIn(1f, 4f)
                        if (scale > 1f) {
                            offsetX += pan.x
                            offsetY += pan.y
                        } else {
                            offsetX = 0f
                            offsetY = 0f
                        }
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            AsyncImage(
                model = ImageRequest.Builder(LocalContext.current).data(url).crossfade(true).build(),
                contentDescription = "Screenshot enlarged",
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer(
                        scaleX = animatedScale,
                        scaleY = animatedScale,
                        translationX = offsetX,
                        translationY = offsetY,
                    ),
            )
            IconButton(
                onClick = onDismiss,
                modifier = Modifier.align(Alignment.TopEnd).navigationBarsPadding().padding(12.dp),
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "Close screenshot", tint = Color.White)
            }
            Text(
                text = if (scale > 1f) "Pinch to zoom · drag to pan" else "Pinch to zoom",
                modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp),
                style = MaterialTheme.typography.labelMedium,
                color = Color.White.copy(alpha = 0.75f),
            )
        }
    }
}

fun androidVersionName(api: Int): String = when {
    api >= 36 -> "Android 16"
    api == 35 -> "Android 15"
    api == 34 -> "Android 14"
    api == 33 -> "Android 13"
    api == 32 -> "Android 12L"
    api == 31 -> "Android 12"
    api == 30 -> "Android 11"
    api == 29 -> "Android 10"
    api == 28 -> "Android 9"
    api == 27 -> "Android 8.1"
    api == 26 -> "Android 8.0"
    else -> "Android API $api"
}
