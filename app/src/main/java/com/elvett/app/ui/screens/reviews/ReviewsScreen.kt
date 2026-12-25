package com.elvett.app.ui.screens.reviews

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.RateReview
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.elvett.app.data.model.Review
import com.elvett.app.ui.components.ConfirmDialog
import com.elvett.app.ui.components.ElvettTextField
import com.elvett.app.ui.components.ElvettTopBar
import com.elvett.app.ui.components.EmptyState
import com.elvett.app.ui.components.ErrorState
import com.elvett.app.ui.components.FilterChipElvett
import com.elvett.app.ui.components.InlineMessage
import com.elvett.app.ui.components.InteractiveStars
import com.elvett.app.ui.components.LoadingFeed
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.components.RatingSummaryCard
import com.elvett.app.ui.components.ReviewCard
import com.elvett.app.ui.components.SectionHeader
import com.elvett.app.ui.components.SecondaryButton

@Composable
fun ReviewsScreen(
    onBack: () -> Unit,
    onSignIn: () -> Unit,
    viewModel: ReviewsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }
    var editorReview by remember { mutableStateOf<Review?>(null) }
    var editorOpen by remember { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<String?>(null) }
    var reportTarget by remember { mutableStateOf<Review?>(null) }
    var replyTarget by remember { mutableStateOf<Review?>(null) }

    LaunchedEffect(state.message) {
        val message = state.message ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(message, withDismissAction = true)
        viewModel.clearMessage()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = { ElvettTopBar(title = state.app?.let { "Reviews · ${it.name}" } ?: "Reviews", onBack = onBack) },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 32.dp),
        ) {
            item(key = "summary") {
                RatingSummaryCard(
                    ratingAverage = state.ratingAverage,
                    ratingCount = state.ratingCount,
                    distribution = state.distribution,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
                )
            }

            item(key = "own-review") {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    when {
                        !state.signedIn -> {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text("Sign in to write a review and vote on helpful reviews.", modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Spacer(Modifier.width(10.dp))
                                    SecondaryButton("Sign in", onClick = onSignIn)
                                }
                            }
                        }
                        state.isOwner -> InlineMessage("You manage this application, so you cannot review or rate it. You can reply to reviews below.")
                        state.myReview != null -> {
                            SectionHeader(title = "Your review", modifier = Modifier.padding(start = 0.dp, end = 0.dp, bottom = 8.dp))
                            ReviewCard(
                                review = state.myReview ?: return@Column,
                                isOwn = true,
                                canReply = false,
                                showActions = true,
                                onEdit = {
                                    editorReview = state.myReview
                                    viewModel.clearDialogError()
                                    editorOpen = true
                                },
                                onDelete = { deleteTarget = state.myReview?.id },
                            )
                        }
                        else -> PrimaryButton(
                            text = "Write a review",
                            onClick = {
                                editorReview = null
                                viewModel.clearDialogError()
                                editorOpen = true
                            },
                            icon = Icons.Rounded.RateReview,
                            modifier = Modifier.fillMaxWidth(),
                            tonal = true,
                        )
                    }
                }
            }

            item(key = "sort") {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf("helpful" to "Most helpful", "newest" to "Newest", "highest" to "Highest rated", "lowest" to "Lowest rated").forEach { (key, label) ->
                        FilterChipElvett(text = label, selected = state.sort == key, onClick = { viewModel.setSort(key) })
                    }
                }
            }

            when {
                state.loading -> item(key = "loading") { LoadingFeed(rows = 4) }
                state.error != null && state.reviews.isEmpty() -> item(key = "error") {
                    ErrorState(message = state.error ?: "", onRetry = viewModel::refresh)
                }
                state.reviews.isEmpty() -> item(key = "empty") {
                    EmptyState(
                        title = "No reviews yet",
                        message = if (state.signedIn && !state.isOwner) "Be the first to share a thoughtful review." else "Reviews from people who installed this application will appear here.",
                        icon = Icons.Rounded.RateReview,
                        actionLabel = if (state.signedIn && !state.isOwner) "Write a review" else null,
                        onAction = if (state.signedIn && !state.isOwner) {
                            {
                                editorReview = state.myReview
                                viewModel.clearDialogError()
                                editorOpen = true
                            }
                        } else null,
                    )
                }
                else -> {
                    items(state.reviews, key = { it.id }) { review ->
                        val own = review.userId == state.currentUserId
                        ReviewCard(
                            review = review,
                            isOwn = own,
                            canReply = state.canReply && !own,
                            showActions = true,
                            onHelpful = { viewModel.vote(review.id, true, onSignIn) },
                            onNotHelpful = { viewModel.vote(review.id, false, onSignIn) },
                            onReport = { reportTarget = review },
                            onEdit = if (own) {
                                {
                                    editorReview = review
                                    viewModel.clearDialogError()
                                    editorOpen = true
                                }
                            } else null,
                            onDelete = if (own) {
                                { deleteTarget = review.id }
                            } else null,
                            onReply = if (state.canReply && !own) {
                                {
                                    viewModel.clearDialogError()
                                    replyTarget = review
                                }
                            } else null,
                            modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                        )
                    }
                    item(key = "footer") {
                        Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                            when {
                                state.loadingMore -> CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                                !state.endReached -> TextButton(onClick = viewModel::loadMore) { Text("Load more reviews", color = MaterialTheme.colorScheme.secondary) }
                                else -> Text("End of reviews", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f))
                            }
                        }
                    }
                }
            }
        }
    }

    if (editorOpen) {
        ReviewEditorDialog(
            existing = editorReview,
            submitting = state.submitting,
            error = state.dialogError,
            onDismiss = {
                editorOpen = false
                viewModel.clearDialogError()
            },
            onSubmit = { rating, title, body ->
                viewModel.submitReview(rating, title, body) { editorOpen = false }
            },
        )
    }

    deleteTarget?.let { id ->
        ConfirmDialog(
            title = "Delete your review?",
            text = "This removes your rating and written review. You can write a new review later.",
            confirmLabel = "Delete review",
            destructive = true,
            onConfirm = {
                viewModel.deleteReview(id)
                deleteTarget = null
            },
            onDismiss = { deleteTarget = null },
        )
    }

    reportTarget?.let { review ->
        ReportDialog(
            onDismiss = { reportTarget = null },
            onSubmit = { reason, details ->
                viewModel.reportReview(review.id, reason, details) { reportTarget = null }
            },
        )
    }

    replyTarget?.let { review ->
        ReplyDialog(
            review = review,
            submitting = state.submitting,
            error = state.dialogError,
            onDismiss = {
                replyTarget = null
                viewModel.clearDialogError()
            },
            onSubmit = { reply -> viewModel.replyToReview(review.id, reply) { replyTarget = null } },
        )
    }
}

@Composable
private fun EditorDialogFrame(
    title: String,
    onDismiss: () -> Unit,
    content: @Composable () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 24.dp).imePadding(),
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surface,
        ) {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()).padding(20.dp).navigationBarsPadding(),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(title, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "Close", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                Spacer(Modifier.height(8.dp))
                content()
            }
        }
    }
}

@Composable
private fun ReviewEditorDialog(
    existing: Review?,
    submitting: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSubmit: (rating: Int, title: String, body: String) -> Unit,
) {
    var rating by remember(existing?.id) { mutableStateOf(existing?.rating ?: 0) }
    var title by remember(existing?.id) { mutableStateOf(existing?.title.orEmpty()) }
    var body by remember(existing?.id) { mutableStateOf(existing?.body.orEmpty()) }

    EditorDialogFrame(title = if (existing == null) "Write a review" else "Edit your review", onDismiss = onDismiss) {
        Text("Your rating", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(4.dp))
        InteractiveStars(rating = rating, onRatingChange = { rating = it })
        Spacer(Modifier.height(8.dp))
        ElvettTextField(
            value = title,
            onValueChange = { if (it.length <= 90) title = it },
            label = "Headline (optional)",
            placeholder = "Sum up your experience",
        )
        Spacer(Modifier.height(12.dp))
        ElvettTextField(
            value = body,
            onValueChange = { if (it.length <= 2000) body = it },
            label = "Your review",
            placeholder = "What worked well? What should other people know?",
            singleLine = false,
            minLines = 4,
            supportingText = "${body.length}/2000 · Be specific and respectful.",
        )
        if (error != null) {
            Spacer(Modifier.height(8.dp))
            InlineMessage(error, isError = true)
        }
        Spacer(Modifier.height(18.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SecondaryButton("Cancel", onDismiss, Modifier.weight(1f))
            PrimaryButton(
                text = if (existing == null) "Publish review" else "Save changes",
                onClick = { onSubmit(rating, title, body) },
                modifier = Modifier.weight(1f),
                loading = submitting,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReportDialog(
    onDismiss: () -> Unit,
    onSubmit: (reason: String, details: String) -> Unit,
) {
    var reason by remember { mutableStateOf("Spam") }
    var details by remember { mutableStateOf("") }
    EditorDialogFrame(title = "Report this review", onDismiss = onDismiss) {
        Text("Why should moderators look at this review?", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(12.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("Spam", "Offensive", "Harassment", "Off-topic", "Fake review", "Other").forEach { option ->
                FilterChipElvett(option, reason == option, { reason = option })
            }
        }
        Spacer(Modifier.height(14.dp))
        ElvettTextField(
            value = details,
            onValueChange = { if (it.length <= 500) details = it },
            label = "Details (optional)",
            singleLine = false,
            minLines = 3,
        )
        Spacer(Modifier.height(18.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SecondaryButton("Cancel", onDismiss, Modifier.weight(1f))
            PrimaryButton("Send report", { onSubmit(reason, details) }, Modifier.weight(1f))
        }
    }
}

@Composable
private fun ReplyDialog(
    review: Review,
    submitting: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
) {
    var reply by remember(review.id) { mutableStateOf(review.developerReply.orEmpty()) }
    EditorDialogFrame(title = "Reply as developer", onDismiss = onDismiss) {
        Text(
            "Replying to ${review.author?.displayName?.ifBlank { "Elvett user" } ?: "Elvett user"} · ${review.rating}★",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(8.dp))
        Text(review.body.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 4)
        Spacer(Modifier.height(14.dp))
        ElvettTextField(
            value = reply,
            onValueChange = { if (it.length <= 1000) reply = it },
            label = "Public reply",
            placeholder = "Thank the reviewer or explain what happens next",
            singleLine = false,
            minLines = 4,
        )
        if (error != null) {
            Spacer(Modifier.height(8.dp))
            InlineMessage(error, isError = true)
        }
        Spacer(Modifier.height(18.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SecondaryButton("Cancel", onDismiss, Modifier.weight(1f))
            PrimaryButton("Publish reply", { onSubmit(reply) }, Modifier.weight(1f), loading = submitting)
        }
    }
}
