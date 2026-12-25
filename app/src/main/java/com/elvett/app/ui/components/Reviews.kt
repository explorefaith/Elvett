package com.elvett.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.ThumbDown
import androidx.compose.material.icons.rounded.ThumbUp
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.elvett.app.data.model.RatingBucket
import com.elvett.app.data.model.Review
import com.elvett.app.ui.theme.Bronze
import com.elvett.app.ui.util.formatCount
import com.elvett.app.ui.util.formatRating
import com.elvett.app.ui.util.relativeTime

@Composable
fun ReviewCard(
    review: Review,
    modifier: Modifier = Modifier,
    isOwn: Boolean = false,
    canReply: Boolean = false,
    showActions: Boolean = true,
    onHelpful: (() -> Unit)? = null,
    onNotHelpful: (() -> Unit)? = null,
    onReport: (() -> Unit)? = null,
    onEdit: (() -> Unit)? = null,
    onDelete: (() -> Unit)? = null,
    onReply: (() -> Unit)? = null,
) {
    val name = review.author?.displayName?.takeIf { it.isNotBlank() } ?: "Elvett user"
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
    ) {
        Column(Modifier.padding(15.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier.size(38.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(name.trim().take(1).uppercase(), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(name, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (isOwn) {
                            Spacer(Modifier.width(6.dp))
                            Pill("You", container = MaterialTheme.colorScheme.secondaryContainer, content = MaterialTheme.colorScheme.onSecondaryContainer)
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        DisplayStars(review.rating.toDouble(), starSize = 12.dp)
                        Text(relativeTime(review.createdAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                if (review.verifiedInstall) {
                    Pill("Verified install", container = MaterialTheme.colorScheme.surfaceVariant, content = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (!review.title.isNullOrBlank()) {
                Spacer(Modifier.height(11.dp))
                Text(review.title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.SemiBold)
            }
            if (!review.body.isNullOrBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(review.body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (!review.developerReply.isNullOrBlank()) {
                Spacer(Modifier.height(12.dp))
                Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
                    Column(Modifier.fillMaxWidth().padding(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Developer reply", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.weight(1f))
                            Text(relativeTime(review.developerReplyAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(review.developerReply, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
            }
            if (showActions) {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(
                        onClick = { onHelpful?.invoke() },
                        enabled = onHelpful != null,
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp),
                    ) {
                        Icon(
                            Icons.Rounded.ThumbUp,
                            contentDescription = null,
                            modifier = Modifier.size(15.dp),
                            tint = if (review.myVote == 1) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.width(5.dp))
                        Text("Helpful ${if (review.helpfulCount > 0) review.helpfulCount.toString() else ""}".trim(), style = MaterialTheme.typography.labelMedium, color = if (review.myVote == 1) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    TextButton(
                        onClick = { onNotHelpful?.invoke() },
                        enabled = onNotHelpful != null,
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp),
                    ) {
                        Icon(
                            Icons.Rounded.ThumbDown,
                            contentDescription = null,
                            modifier = Modifier.size(15.dp),
                            tint = if (review.myVote == -1) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (review.notHelpfulCount > 0) {
                            Spacer(Modifier.width(4.dp))
                            Text(review.notHelpfulCount.toString(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Spacer(Modifier.weight(1f))
                    if (isOwn) {
                        if (onEdit != null) TextButton(onClick = onEdit, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp)) { Text("Edit", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary) }
                        if (onDelete != null) TextButton(onClick = onDelete, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp)) { Text("Delete", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.error) }
                    } else {
                        if (canReply && onReply != null) TextButton(onClick = onReply, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp)) { Text("Reply", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary) }
                        if (onReport != null) TextButton(onClick = onReport, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp)) {
                            Icon(Icons.Rounded.Flag, contentDescription = "Report review", modifier = Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun RatingSummaryCard(
    ratingAverage: Double,
    ratingCount: Int,
    distribution: List<RatingBucket>,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.width(96.dp)) {
                Text(
                    text = if (ratingCount > 0) formatRating(ratingAverage) else "—",
                    style = MaterialTheme.typography.displaySmall,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                DisplayStars(ratingAverage, starSize = 14.dp)
                Spacer(Modifier.height(4.dp))
                Text(
                    text = if (ratingCount == 0) "No ratings yet" else "${formatCount(ratingCount.toLong())} rating${if (ratingCount == 1) "" else "s"}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                (5 downTo 1).forEach { star ->
                    val count = distribution.firstOrNull { it.stars == star }?.count ?: 0L
                    val total = ratingCount.coerceAtLeast(1).toFloat()
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(star.toString(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(12.dp))
                        LinearProgressIndicator(
                            progress = { (count / total).coerceIn(0f, 1f) },
                            modifier = Modifier.weight(1f).height(5.dp).clip(RoundedCornerShape(100)),
                            color = Bronze,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                            drawStopIndicator = {},
                        )
                        Spacer(Modifier.width(7.dp))
                        Text(count.toString(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(28.dp))
                    }
                }
            }
        }
    }
}
