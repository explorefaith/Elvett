package com.elvett.app.ui.screens.downloads

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.History
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.elvett.app.data.model.DownloadRecord
import com.elvett.app.data.model.DownloadStatus
import com.elvett.app.ui.components.AppIcon
import com.elvett.app.ui.components.ElvettTopBar
import com.elvett.app.ui.components.EmptyState
import com.elvett.app.ui.components.Pill
import com.elvett.app.ui.components.SectionHeader
import com.elvett.app.ui.components.SmallGetButton
import com.elvett.app.ui.util.formatDate
import com.elvett.app.ui.util.formatSize
import com.elvett.app.ui.util.relativeTime

@Composable
fun DownloadManagerScreen(
    onBack: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenApp: (String) -> Unit,
    viewModel: DownloadsViewModel = hiltViewModel(),
) {
    val active by viewModel.activeRecords.collectAsStateWithLifecycle()
    val ready by viewModel.readyRecords.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    val lifecycleOwner = LocalLifecycleOwner.current

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) viewModel.refreshInstalled() }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(message) {
        val text = message ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(text, withDismissAction = true)
        viewModel.clearMessage()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            ElvettTopBar(
                title = "Downloads",
                onBack = onBack,
                actions = {
                    TextButton(onClick = onOpenHistory) {
                        Icon(Icons.Rounded.History, contentDescription = null, modifier = Modifier.size(18.dp), tint = MaterialTheme.colorScheme.secondary)
                        Spacer(Modifier.width(5.dp))
                        Text("History", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary)
                    }
                },
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(bottom = 32.dp),
        ) {
            item(key = "intro") {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    Text(
                        "Downloads run in the background, resume from the saved part, and install only after the SHA-256 checksum matches the verified release.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            if (active.isEmpty() && ready.isEmpty()) {
                item(key = "empty") {
                    EmptyState(
                        title = "No downloads yet",
                        message = "When you tap Install on an application, its progress appears here.",
                        icon = Icons.Rounded.Download,
                    )
                }
            }
            if (active.isNotEmpty()) {
                item(key = "active-head") {
                    SectionHeader(title = "Active", subtitle = "${active.size} in progress or waiting to retry", modifier = Modifier.padding(top = 20.dp, bottom = 8.dp))
                }
                items(active, key = { "active-${it.id}" }) { record ->
                    DownloadCard(
                        record = record,
                        onOpenApp = { onOpenApp(record.applicationId) },
                        onPause = { viewModel.pause(record.id) },
                        onCancel = { viewModel.cancel(record.id) },
                        onRetry = { viewModel.retry(record.id) },
                        onRemove = { viewModel.remove(record.id) },
                        onInstall = { viewModel.install(record) },
                        onOpenInstalled = { viewModel.open(record) },
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                    )
                }
            }
            if (ready.isNotEmpty()) {
                item(key = "ready-head") {
                    SectionHeader(title = "Ready to install", subtitle = "Verified files saved on this device", modifier = Modifier.padding(top = 24.dp, bottom = 8.dp))
                }
                items(ready, key = { "ready-${it.id}" }) { record ->
                    DownloadCard(
                        record = record,
                        onOpenApp = { onOpenApp(record.applicationId) },
                        onPause = { viewModel.pause(record.id) },
                        onCancel = { viewModel.cancel(record.id) },
                        onRetry = { viewModel.retry(record.id) },
                        onRemove = { viewModel.remove(record.id) },
                        onInstall = { viewModel.install(record) },
                        onOpenInstalled = { viewModel.open(record) },
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                    )
                }
            }
            item(key = "location") {
                Text(
                    "Saved APK files live in app-controlled external storage: ${viewModel.directory}",
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 20.dp),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f),
                )
            }
        }
    }
}

@Composable
fun DownloadHistoryScreen(
    onBack: () -> Unit,
    onOpenApp: (String) -> Unit,
    viewModel: DownloadsViewModel = hiltViewModel(),
) {
    val records by viewModel.records.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(message) {
        val text = message ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(text, withDismissAction = true)
        viewModel.clearMessage()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = { ElvettTopBar(title = "Download history", onBack = onBack) },
    ) { padding ->
        if (records.isEmpty()) {
            EmptyState(
                title = "No download history",
                message = "Every download, retry, failure and completed installation is recorded here on this device.",
                icon = Icons.Rounded.History,
                modifier = Modifier.padding(padding).padding(top = 80.dp),
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(padding),
                contentPadding = PaddingValues(top = 8.dp, bottom = 32.dp),
            ) {
                items(records, key = { it.id }) { record ->
                    DownloadCard(
                        record = record,
                        showDate = true,
                        onOpenApp = { onOpenApp(record.applicationId) },
                        onPause = { viewModel.pause(record.id) },
                        onCancel = { viewModel.cancel(record.id) },
                        onRetry = { viewModel.retry(record.id) },
                        onRemove = { viewModel.remove(record.id) },
                        onInstall = { viewModel.install(record) },
                        onOpenInstalled = { viewModel.open(record) },
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun DownloadCard(
    record: DownloadRecord,
    onOpenApp: () -> Unit,
    onPause: () -> Unit,
    onCancel: () -> Unit,
    onRetry: () -> Unit,
    onRemove: () -> Unit,
    onInstall: () -> Unit,
    onOpenInstalled: () -> Unit,
    modifier: Modifier = Modifier,
    showDate: Boolean = false,
) {
    val active = record.status == DownloadStatus.RUNNING || record.status == DownloadStatus.QUEUED
    Surface(
        onClick = onOpenApp,
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
    ) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AppIcon(url = record.iconUrl, name = record.appName, size = 50.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(record.appName, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        buildString {
                            append("v${record.versionName.ifBlank { "—" }}")
                            if (record.sizeBytes > 0) append(" · ${formatSize(record.sizeBytes)}")
                            if (showDate) append(" · ${relativeTime(java.time.Instant.ofEpochMilli(record.updatedAt).toString())}")
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                StatusPill(record.status)
            }
            when (record.status) {
                DownloadStatus.RUNNING, DownloadStatus.QUEUED -> {
                    Spacer(Modifier.height(12.dp))
                    LinearProgressIndicator(
                        progress = { if (record.status == DownloadStatus.QUEUED) 0f else record.progress / 100f },
                        modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(100)),
                        color = MaterialTheme.colorScheme.secondary,
                        trackColor = MaterialTheme.colorScheme.surfaceVariant,
                        drawStopIndicator = {},
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = record.error ?: if (record.status == DownloadStatus.QUEUED) "Waiting for a connection or a free slot…" else "${record.progress}% · downloading from GitHub Releases",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                DownloadStatus.PAUSED, DownloadStatus.FAILED, DownloadStatus.CANCELED -> {
                    if (!record.error.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            record.error,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (record.status == DownloadStatus.FAILED) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                DownloadStatus.COMPLETED -> {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "SHA-256 verified · saved ${formatDate(java.time.Instant.ofEpochMilli(record.updatedAt).toString())}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                when (record.status) {
                    DownloadStatus.RUNNING, DownloadStatus.QUEUED -> {
                        TextButton(onClick = onPause) { Text("Pause", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary) }
                        TextButton(onClick = onCancel) { Text("Cancel", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.error) }
                    }
                    DownloadStatus.PAUSED, DownloadStatus.FAILED, DownloadStatus.CANCELED -> {
                        TextButton(onClick = onRetry) { Text(if (record.localPath != null) "Resume" else "Retry", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary) }
                        TextButton(onClick = onRemove) { Text("Remove", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                    DownloadStatus.COMPLETED -> {
                        TextButton(onClick = onInstall) { Text("Install APK", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary) }
                        TextButton(onClick = onRemove) { Text("Remove", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                    DownloadStatus.INSTALLED -> {
                        TextButton(onClick = onOpenInstalled) { Text("Open app", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary) }
                        TextButton(onClick = onRemove) { Text("Remove record", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusPill(status: String) {
    val (label, container, content) = when (status) {
        DownloadStatus.RUNNING -> Triple("Downloading", MaterialTheme.colorScheme.secondaryContainer, MaterialTheme.colorScheme.onSecondaryContainer)
        DownloadStatus.QUEUED -> Triple("Queued", MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant)
        DownloadStatus.PAUSED -> Triple("Paused", MaterialTheme.colorScheme.secondaryContainer, MaterialTheme.colorScheme.onSecondaryContainer)
        DownloadStatus.COMPLETED -> Triple("Verified", MaterialTheme.colorScheme.secondaryContainer, MaterialTheme.colorScheme.onSecondaryContainer)
        DownloadStatus.FAILED -> Triple("Failed", MaterialTheme.colorScheme.errorContainer, MaterialTheme.colorScheme.onErrorContainer)
        DownloadStatus.CANCELED -> Triple("Canceled", MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant)
        DownloadStatus.INSTALLED -> Triple("Installed", MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary)
        else -> Triple(status, MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant)
    }
    Pill(label, container = container, content = content)
}
