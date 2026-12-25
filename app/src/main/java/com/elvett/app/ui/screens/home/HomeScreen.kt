package com.elvett.app.ui.screens.home

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.elvett.app.data.model.Application
import com.elvett.app.ui.components.AppIcon
import com.elvett.app.ui.components.ElvettWordmark
import com.elvett.app.ui.components.EmptyState
import com.elvett.app.ui.components.ErrorState
import com.elvett.app.ui.util.displayMessage
import com.elvett.app.ui.util.formatCount
import com.elvett.app.ui.util.formatRating
import kotlinx.coroutines.launch

private val StarGold = Color(0xFFF4B62C)
private val CharcoalText = Color(0xFF1A1917)
private val MutedText = Color(0xFF7B766E)
private val SoftSurface = Color(0xFFFFFFFF)
private val GetPillColor = Color(0xFFEFECE6)
private val PageWarm = Color(0xFFF8F6F2)

@Composable
fun HomeScreen(
    appType: String,
    onOpenApp: (String) -> Unit,
    onOpenDownloads: () -> Unit,
    onOpenNotifications: () -> Unit,
    onExplore: (String?) -> Unit,
    viewModel: HomeViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val activeDownloads by viewModel.activeDownloads.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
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
        containerColor = PageWarm,
        snackbarHost = { SnackbarHost(snackbarHostState) },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 116.dp),
            ) {
                item(key = "header") {
                    HomeHeader(
                        unreadNotifications = state.unreadNotifications,
                        activeDownloads = activeDownloads,
                        onOpenNotifications = onOpenNotifications,
                        onOpenDownloads = onOpenDownloads,
                    )
                }

                when {
                    state.loading -> item(key = "loading") { HomeSkeleton() }

                    state.error != null && !state.hasContent -> item(key = "error") {
                        ErrorState(message = state.error ?: "", onRetry = viewModel::refresh)
                    }

                    !state.hasContent -> item(key = "empty") {
                        EmptyState(
                            title = if (isGames) "No games published yet" else "No applications published yet",
                            message = "Elvett lists only verified GitHub Releases. Check back soon, or publish the first one from the Developer Portal.",
                            icon = Icons.Rounded.Star,
                            actionLabel = "Refresh feed",
                            onAction = viewModel::refresh,
                        )
                    }

                    else -> {
                        val hero = state.featured.firstOrNull()
                        if (hero != null) {
                            item(key = "featured") {
                                FeaturedPosterPager(
                                    apps = state.featured,
                                    installingIds = state.installingIds,
                                    onOpenApp = onOpenApp,
                                    onGet = onGet,
                                    modifier = Modifier.padding(top = 4.dp),
                                )
                            }
                        }

                        if (state.trending.isNotEmpty()) {
                            item(key = "trending-head") {
                                HomeSectionHeader(
                                    title = "Trending Apps",
                                    onSeeAll = { onExplore(appType) },
                                    modifier = Modifier.padding(top = 24.dp, bottom = 12.dp),
                                )
                            }
                            item(key = "trending-grid") {
                                TrendingGrid(
                                    apps = state.trending.take(6),
                                    onOpenApp = onOpenApp,
                                )
                            }
                        }

                        if (state.recommended.isNotEmpty()) {
                            item(key = "recommended-head") {
                                HomeSectionHeader(
                                    title = "Recommended for you",
                                    onSeeAll = { onExplore(appType) },
                                    modifier = Modifier.padding(top = 26.dp, bottom = 12.dp),
                                )
                            }
                            itemsIndexed(
                                items = state.recommended,
                                key = { _, app -> "recommended-${app.id}" },
                            ) { _, app ->
                                RecommendedCard(
                                    app = app,
                                    installing = app.id in state.installingIds,
                                    onClick = { onOpenApp(app.id) },
                                    onGet = { onGet(app) },
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 5.dp),
                                )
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
    unreadNotifications: Int,
    activeDownloads: Int,
    onOpenNotifications: () -> Unit,
    onOpenDownloads: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(start = 20.dp, end = 16.dp, top = 12.dp, bottom = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ElvettWordmark(
            markSize = 32.dp,
            textSize = 27,
            tint = CharcoalText,
            accent = CharcoalText,
        )
        Spacer(Modifier.weight(1f))
        HeaderActionButton(
            icon = Icons.Outlined.Notifications,
            contentDescription = "Notifications",
            onClick = onOpenNotifications,
            showDot = unreadNotifications > 0,
        )
        Spacer(Modifier.width(10.dp))
        HeaderActionButton(
            icon = Icons.Rounded.Download,
            contentDescription = "Downloads",
            onClick = onOpenDownloads,
            badgeCount = activeDownloads,
        )
    }
}

@Composable
private fun HeaderActionButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    showDot: Boolean = false,
    badgeCount: Int = 0,
) {
    Box(contentAlignment = Alignment.Center) {
        Surface(
            onClick = onClick,
            modifier = Modifier
                .size(44.dp)
                .shadow(
                    elevation = 7.dp,
                    shape = CircleShape,
                    ambientColor = Color.Black.copy(alpha = 0.07f),
                    spotColor = Color.Black.copy(alpha = 0.10f),
                ),
            shape = CircleShape,
            color = Color.White.copy(alpha = 0.94f),
            contentColor = CharcoalText,
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(icon, contentDescription = contentDescription, modifier = Modifier.size(20.dp), tint = CharcoalText)
            }
        }
        if (showDot) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 9.dp, end = 10.dp)
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(Color(0xFFE5484D)),
            )
        }
        if (badgeCount > 0) {
            Surface(
                modifier = Modifier.align(Alignment.TopEnd).padding(top = 4.dp, end = 4.dp),
                shape = CircleShape,
                color = CharcoalText,
                contentColor = Color.White,
            ) {
                Text(
                    text = if (badgeCount > 9) "9+" else badgeCount.toString(),
                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp),
                    fontSize = 9.sp,
                    lineHeight = 11.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun HomeSectionHeader(
    title: String,
    onSeeAll: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth().padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title,
            modifier = Modifier.weight(1f),
            style = TextStyle(
                fontFamily = FontFamily.Serif,
                fontWeight = FontWeight.Bold,
                fontSize = 21.sp,
                lineHeight = 26.sp,
                letterSpacing = (-0.3).sp,
            ),
            color = CharcoalText,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(100))
                .clickable(onClick = onSeeAll)
                .padding(start = 8.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("See all", fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, color = CharcoalText)
            Spacer(Modifier.width(4.dp))
            Icon(Icons.AutoMirrored.Rounded.ArrowForward, contentDescription = null, modifier = Modifier.size(14.dp), tint = CharcoalText)
        }
    }
}

@Composable
private fun FeaturedPosterPager(
    apps: List<Application>,
    installingIds: Set<String>,
    onOpenApp: (String) -> Unit,
    onGet: (Application) -> Unit,
    modifier: Modifier = Modifier,
) {
    val pagerState = rememberPagerState(pageCount = { apps.size })
    Box(modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        HorizontalPager(
            state = pagerState,
            pageSpacing = 12.dp,
            modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f),
        ) { page ->
            val app = apps[page]
            FeaturedPoster(
                app = app,
                installing = app.id in installingIds,
                onClick = { onOpenApp(app.id) },
                onInstall = { onGet(app) },
            )
        }
        if (apps.size > 1) {
            Row(
                modifier = Modifier.align(Alignment.TopEnd).padding(top = 13.dp, end = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                apps.indices.forEach { index ->
                    val current = pagerState.currentPage == index
                    Box(
                        modifier = Modifier
                            .size(if (current) 6.dp else 5.dp)
                            .clip(CircleShape)
                            .background(if (current) Color.White else Color.White.copy(alpha = 0.55f)),
                    )
                }
            }
        }
    }
}

@Composable
private fun FeaturedPoster(
    app: Application,
    installing: Boolean,
    onClick: () -> Unit,
    onInstall: () -> Unit,
) {
    val shape = RoundedCornerShape(24.dp)
    Box(
        modifier = Modifier
            .fillMaxSize()
            .shadow(
                elevation = 12.dp,
                shape = shape,
                ambientColor = Color.Black.copy(alpha = 0.10f),
                spotColor = Color.Black.copy(alpha = 0.14f),
            )
            .clip(shape)
            .background(PageWarm)
            .clickable(onClick = onClick),
    ) {
        if (!app.featureGraphicUrl.isNullOrBlank()) {
            AsyncImage(
                model = ImageRequest.Builder(LocalContext.current).data(app.featureGraphicUrl).crossfade(true).build(),
                contentDescription = "${app.name} artwork",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            FeaturedArtwork(Modifier.fillMaxSize())
        }

        // Light scrim keeps the charcoal copy readable over any real artwork while preserving the artwork on the right.
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.horizontalGradient(
                        0f to Color(0xFFFBF9F6).copy(alpha = 0.97f),
                        0.42f to Color(0xFFFBF9F6).copy(alpha = 0.86f),
                        0.68f to Color(0xFFFBF9F6).copy(alpha = 0.38f),
                        0.88f to Color(0xFFFBF9F6).copy(alpha = 0.0f),
                    ),
                ),
        )

        Column(
            modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp, vertical = 12.dp),
        ) {
            Surface(
                shape = RoundedCornerShape(100),
                color = Color.White.copy(alpha = 0.88f),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(Icons.Rounded.Star, contentDescription = null, tint = StarGold, modifier = Modifier.size(12.dp))
                    Text("Featured", fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.SemiBold, color = CharcoalText)
                }
            }
            Spacer(Modifier.height(5.dp))
            Text(
                text = app.name,
                modifier = Modifier.fillMaxWidth(0.62f),
                style = TextStyle(
                    fontFamily = FontFamily.Serif,
                    fontWeight = FontWeight.Bold,
                    fontSize = 25.sp,
                    lineHeight = 29.sp,
                    letterSpacing = (-0.5).sp,
                ),
                color = CharcoalText,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = app.featuredDescription?.takeIf { it.isNotBlank() }
                    ?: app.shortDescription.ifBlank { app.developerName },
                modifier = Modifier.fillMaxWidth(0.60f),
                fontSize = 12.5.sp,
                lineHeight = 16.sp,
                color = CharcoalText.copy(alpha = 0.78f),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.weight(1f))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.Star, contentDescription = null, tint = StarGold, modifier = Modifier.size(13.dp))
                Spacer(Modifier.width(3.dp))
                Text(
                    text = heroMeta(app),
                    fontSize = 11.5.sp,
                    lineHeight = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = CharcoalText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.height(6.dp))
            Surface(
                onClick = onInstall,
                shape = RoundedCornerShape(100),
                color = Color.White.copy(alpha = 0.96f),
                contentColor = CharcoalText,
                shadowElevation = 2.dp,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 15.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (installing) {
                        CircularProgressIndicator(modifier = Modifier.size(13.dp), strokeWidth = 1.8.dp, color = CharcoalText)
                    } else {
                        Text("Install", fontSize = 12.5.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.width(6.dp))
                        Icon(Icons.AutoMirrored.Rounded.ArrowForward, contentDescription = null, modifier = Modifier.size(14.dp))
                    }
                }
            }
        }
    }
}

private fun heroMeta(app: Application): String {
    val rating = if (app.ratingAvg > 0.0) formatRating(app.ratingAvg) else "New"
    val downloads = if (app.downloadCount > 0) "${formatCount(app.downloadCount)}+ downloads" else "just released"
    return "$rating  |  $downloads"
}

@Composable
private fun FeaturedArtwork(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        drawRect(
            brush = Brush.linearGradient(
                colors = listOf(Color(0xFFF0ECF6), Color(0xFFDCE1EE), Color(0xFFB7C1D8)),
                start = Offset(0f, 0f),
                end = Offset(w, h),
            ),
        )

        val moonCenter = Offset(w * 0.73f, h * 0.33f)
        val moonRadius = h * 0.23f
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0xFFFFFDF5), Color(0xFFFFF8E7).copy(alpha = 0.55f), Color.Transparent),
                center = moonCenter,
                radius = moonRadius * 2.2f,
            ),
            radius = moonRadius * 2.2f,
            center = moonCenter,
        )
        drawCircle(color = Color(0xFFFFFCF2), radius = moonRadius, center = moonCenter)
        drawCircle(color = Color(0xFFEDE6D8).copy(alpha = 0.45f), radius = moonRadius * 0.22f, center = Offset(moonCenter.x + moonRadius * 0.35f, moonCenter.y - moonRadius * 0.2f))
        drawCircle(color = Color(0xFFEDE6D8).copy(alpha = 0.35f), radius = moonRadius * 0.16f, center = Offset(moonCenter.x - moonRadius * 0.3f, moonCenter.y + moonRadius * 0.32f))

        // Distant spired castle on the right.
        val castle = Path().apply {
            moveTo(w * 0.58f, h)
            lineTo(w * 0.63f, h * 0.70f)
            lineTo(w * 0.65f, h * 0.52f)
            lineTo(w * 0.67f, h * 0.68f)
            lineTo(w * 0.70f, h * 0.44f)
            lineTo(w * 0.72f, h * 0.66f)
            lineTo(w * 0.75f, h * 0.38f)
            lineTo(w * 0.77f, h * 0.62f)
            lineTo(w * 0.80f, h * 0.47f)
            lineTo(w * 0.82f, h * 0.66f)
            lineTo(w * 0.86f, h * 0.55f)
            lineTo(w * 0.89f, h * 0.70f)
            lineTo(w * 0.94f, h * 0.60f)
            lineTo(w, h * 0.74f)
            lineTo(w, h)
            close()
        }
        drawPath(castle, color = Color(0xFF7F89A6).copy(alpha = 0.72f))

        // Mist band between the castle and the ridge.
        drawRect(
            brush = Brush.verticalGradient(
                colors = listOf(Color.Transparent, Color(0xFFF4F2F4).copy(alpha = 0.55f), Color.Transparent),
                startY = h * 0.50f,
                endY = h * 0.82f,
            ),
            topLeft = Offset(0f, h * 0.48f),
            size = androidx.compose.ui.geometry.Size(w, h * 0.36f),
        )

        // Mid ridge.
        val ridge = Path().apply {
            moveTo(0f, h)
            lineTo(0f, h * 0.86f)
            lineTo(w * 0.14f, h * 0.74f)
            lineTo(w * 0.25f, h * 0.80f)
            lineTo(w * 0.39f, h * 0.66f)
            lineTo(w * 0.50f, h * 0.76f)
            lineTo(w * 0.62f, h * 0.68f)
            lineTo(w * 0.74f, h * 0.80f)
            lineTo(w, h * 0.72f)
            lineTo(w, h)
            close()
        }
        drawPath(ridge, color = Color(0xFF5D6886).copy(alpha = 0.70f))

        // Foreground crag on the right where the cloaked figure stands.
        val crag = Path().apply {
            moveTo(w * 0.46f, h)
            lineTo(w * 0.56f, h * 0.86f)
            lineTo(w * 0.66f, h * 0.80f)
            lineTo(w * 0.72f, h * 0.74f)
            lineTo(w * 0.80f, h * 0.80f)
            lineTo(w * 0.90f, h * 0.70f)
            lineTo(w, h * 0.78f)
            lineTo(w, h)
            close()
        }
        drawPath(crag, color = Color(0xFF2C3145))

        // Cloaked figure silhouette with a sword, drawn in simple geometry.
        val figureX = w * 0.755f
        val feetY = h * 0.745f
        drawCircle(color = Color(0xFF222738), radius = h * 0.026f, center = Offset(figureX, feetY - h * 0.175f))
        val cloak = Path().apply {
            moveTo(figureX - w * 0.012f, feetY - h * 0.155f)
            lineTo(figureX + w * 0.016f, feetY - h * 0.155f)
            lineTo(figureX + w * 0.036f, feetY - h * 0.01f)
            lineTo(figureX + w * 0.012f, feetY - h * 0.04f)
            lineTo(figureX - w * 0.040f, feetY - h * 0.02f)
            lineTo(figureX - w * 0.062f, feetY - h * 0.065f)
            close()
        }
        drawPath(cloak, color = Color(0xFF222738))
        drawLine(
            color = Color(0xFF1D2233),
            start = Offset(figureX + w * 0.024f, feetY - h * 0.13f),
            end = Offset(figureX + w * 0.070f, feetY - h * 0.005f),
            strokeWidth = h * 0.008f,
            cap = StrokeCap.Round,
        )
        drawCircle(color = Color(0xFF1D2233), radius = h * 0.012f, center = Offset(figureX + w * 0.024f, feetY - h * 0.125f), style = Stroke(width = h * 0.004f))

        // Soft light falloff toward the left where the copy sits.
        drawRect(
            brush = Brush.horizontalGradient(
                0f to PageWarm.copy(alpha = 0.78f),
                0.45f to PageWarm.copy(alpha = 0.25f),
                0.72f to Color.Transparent,
                startX = 0f,
                endX = w,
            ),
        )
    }
}

@Composable
private fun TrendingGrid(
    apps: List<Application>,
    onOpenApp: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        apps.chunked(3).forEach { rowApps ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                rowApps.forEach { app ->
                    TrendingGridItem(
                        app = app,
                        onClick = { onOpenApp(app.id) },
                        modifier = Modifier.weight(1f),
                    )
                }
                repeat(3 - rowApps.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun TrendingGridItem(
    app: Application,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier
                .size(60.dp)
                .shadow(
                    elevation = 7.dp,
                    shape = RoundedCornerShape(16.dp),
                    ambientColor = Color.Black.copy(alpha = 0.10f),
                    spotColor = Color.Black.copy(alpha = 0.14f),
                ),
        ) {
            AppIcon(url = app.displayIcon, name = app.name, size = 60.dp)
        }
        Spacer(Modifier.height(7.dp))
        Text(
            text = app.name,
            fontSize = 12.sp,
            lineHeight = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = CharcoalText,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(3.dp))
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Icon(Icons.Rounded.Star, contentDescription = null, tint = StarGold, modifier = Modifier.size(10.5.dp))
            Spacer(Modifier.width(2.dp))
            Text(
                text = if (app.ratingAvg > 0.0) formatRating(app.ratingAvg) else "New",
                fontSize = 9.5.sp,
                lineHeight = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = MutedText,
                maxLines = 1,
            )
            Text("  |  ", fontSize = 9.5.sp, lineHeight = 12.sp, color = MutedText.copy(alpha = 0.55f), maxLines = 1)
            Icon(Icons.Rounded.Download, contentDescription = null, tint = MutedText, modifier = Modifier.size(9.5.dp))
            Spacer(Modifier.width(1.dp))
            Text(
                text = if (app.downloadCount > 0) "${formatCount(app.downloadCount)}+" else "New",
                fontSize = 9.5.sp,
                lineHeight = 12.sp,
                fontWeight = FontWeight.Medium,
                color = MutedText,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun RecommendedCard(
    app: Application,
    installing: Boolean,
    onClick: () -> Unit,
    onGet: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(22.dp)
    Surface(
        onClick = onClick,
        modifier = modifier
            .fillMaxWidth()
            .shadow(
                elevation = 8.dp,
                shape = shape,
                ambientColor = Color.Black.copy(alpha = 0.06f),
                spotColor = Color.Black.copy(alpha = 0.09f),
            ),
        shape = shape,
        color = SoftSurface,
        tonalElevation = 0.dp,
        shadowElevation = 0.dp,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(58.dp)
                    .shadow(
                        elevation = 5.dp,
                        shape = RoundedCornerShape(15.dp),
                        ambientColor = Color.Black.copy(alpha = 0.10f),
                        spotColor = Color.Black.copy(alpha = 0.14f),
                    ),
            ) {
                AppIcon(url = app.displayIcon, name = app.name, size = 58.dp)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    text = app.name,
                    fontSize = 15.sp,
                    lineHeight = 19.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = CharcoalText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = app.developerName,
                    fontSize = 10.5.sp,
                    lineHeight = 14.sp,
                    color = MutedText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(3.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Star, contentDescription = null, tint = StarGold, modifier = Modifier.size(11.dp))
                    Spacer(Modifier.width(2.dp))
                    Text(
                        text = if (app.ratingAvg > 0.0) formatRating(app.ratingAvg) else "New",
                        fontSize = 10.5.sp,
                        lineHeight = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = CharcoalText.copy(alpha = 0.86f),
                        maxLines = 1,
                    )
                    Text("  |  ", fontSize = 10.5.sp, lineHeight = 13.sp, color = MutedText.copy(alpha = 0.55f), maxLines = 1)
                    Text(
                        text = if (app.downloadCount > 0) "${formatCount(app.downloadCount)}+ downloads" else "New release",
                        fontSize = 10.5.sp,
                        lineHeight = 13.sp,
                        color = MutedText,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                val description = app.shortDescription.takeIf { it.isNotBlank() }
                if (description != null) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = description,
                        fontSize = 11.sp,
                        lineHeight = 15.sp,
                        color = MutedText,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Spacer(Modifier.width(10.dp))
            Surface(
                onClick = onGet,
                modifier = Modifier.widthIn(min = 58.dp).height(34.dp),
                shape = RoundedCornerShape(100),
                color = GetPillColor,
                contentColor = CharcoalText,
            ) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 14.dp)) {
                    if (installing) {
                        CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 1.8.dp, color = CharcoalText)
                    } else {
                        Text("Get", fontSize = 12.5.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeSkeleton() {
    val transition = rememberInfiniteTransition(label = "homeSkeleton")
    val alpha by transition.animateFloat(
        initialValue = 0.38f,
        targetValue = 0.78f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Reverse),
        label = "homeSkeletonAlpha",
    )
    val block = Color(0xFFEAE6DF).copy(alpha = alpha)
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(24.dp)).background(block))
        Spacer(Modifier.height(26.dp))
        Box(Modifier.width(150.dp).height(18.dp).clip(RoundedCornerShape(5.dp)).background(block))
        Spacer(Modifier.height(16.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            repeat(3) {
                Column(Modifier.width(92.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.size(58.dp).clip(RoundedCornerShape(16.dp)).background(block))
                    Spacer(Modifier.height(8.dp))
                    Box(Modifier.fillMaxWidth(0.68f).height(10.dp).clip(RoundedCornerShape(4.dp)).background(block))
                    Spacer(Modifier.height(6.dp))
                    Box(Modifier.fillMaxWidth(0.86f).height(8.dp).clip(RoundedCornerShape(4.dp)).background(block.copy(alpha = alpha * 0.8f)))
                }
            }
        }
        Spacer(Modifier.height(28.dp))
        Box(Modifier.width(190.dp).height(18.dp).clip(RoundedCornerShape(5.dp)).background(block))
        Spacer(Modifier.height(14.dp))
        repeat(2) {
            Box(Modifier.fillMaxWidth().height(92.dp).clip(RoundedCornerShape(22.dp)).background(block.copy(alpha = alpha * 0.75f)))
            Spacer(Modifier.height(12.dp))
        }
    }
}
