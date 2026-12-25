package com.elvett.app.ui.components

import android.os.Build
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SportsEsports
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SportsEsports
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.elvett.app.ui.navigation.ElvettDestination

private data class DockItem(
    val destination: ElvettDestination,
    val label: String,
    val selectedIcon: ImageVector,
    val idleIcon: ImageVector,
)

private val dockItems = listOf(
    DockItem(ElvettDestination.Games, "Games", Icons.Rounded.SportsEsports, Icons.Outlined.SportsEsports),
    DockItem(ElvettDestination.Apps, "Apps", Icons.Rounded.GridView, Icons.Outlined.GridView),
    DockItem(ElvettDestination.Search, "Search", Icons.Rounded.Search, Icons.Outlined.Search),
    DockItem(ElvettDestination.You, "You", Icons.Rounded.Person, Icons.Outlined.PersonOutline),
)

@Composable
fun LiquidGlassDock(
    selected: ElvettDestination?,
    visible: Boolean,
    onSelect: (ElvettDestination) -> Unit,
    modifier: Modifier = Modifier,
) {
    AnimatedVisibility(
        visible = visible,
        modifier = modifier,
        enter = slideInVertically(tween(340, easing = androidx.compose.animation.core.FastOutSlowInEasing)) { it / 2 } + fadeIn(tween(260)) + scaleIn(tween(320), initialScale = 0.94f),
        exit = slideOutVertically(tween(220)) { it / 2 } + fadeOut(tween(160)) + scaleOut(tween(200), targetScale = 0.96f),
    ) {
        Box(
            modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(start = 18.dp, end = 18.dp, bottom = 10.dp),
            contentAlignment = Alignment.Center,
        ) {
            val shape = RoundedCornerShape(28.dp)
            val surface = MaterialTheme.colorScheme.surface
            val line = MaterialTheme.colorScheme.outline
            Box(
                modifier = Modifier
                    .widthIn(max = 440.dp)
                    .fillMaxWidth()
                    .shadow(
                        elevation = 18.dp,
                        shape = shape,
                        ambientColor = Color.Black.copy(alpha = 0.18f),
                        spotColor = Color.Black.copy(alpha = 0.22f),
                    )
                    .clip(shape)
                    .background(surface.copy(alpha = 0.80f))
                    .border(BorderStroke(1.dp, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.72f), line.copy(alpha = 0.55f), Color.White.copy(alpha = 0.18f)))), shape),
            ) {
                // Soft liquid highlights. Blurred where the platform supports it; otherwise a clean translucent sheen.
                Box(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(start = 28.dp, top = 4.dp)
                        .size(width = 96.dp, height = 14.dp)
                        .then(if (Build.VERSION.SDK_INT >= 31) Modifier.blur(14.dp) else Modifier)
                        .background(Color.White.copy(alpha = 0.36f), RoundedCornerShape(100)),
                )
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 26.dp, bottom = 2.dp)
                        .size(width = 64.dp, height = 10.dp)
                        .then(if (Build.VERSION.SDK_INT >= 31) Modifier.blur(12.dp) else Modifier)
                        .background(MaterialTheme.colorScheme.secondary.copy(alpha = 0.16f), RoundedCornerShape(100)),
                )
                Row(
                    modifier = Modifier.fillMaxWidth().height(68.dp).padding(horizontal = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    dockItems.forEach { item ->
                        DockCell(
                            item = item,
                            selected = selected == item.destination,
                            onClick = { onSelect(item.destination) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DockCell(
    item: DockItem,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val pillColor = MaterialTheme.colorScheme.primary.copy(alpha = if (selected) 0.09f else 0f)
    val contentColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    val iconScale by animateFloatAsState(if (selected) 1.06f else 1f, tween(260), label = "dockIconScale")
    val indicatorWidth by animateDpAsState(if (selected) 18.dp else 0.dp, tween(280), label = "dockIndicator")
    Column(
        modifier = modifier
            .padding(horizontal = 2.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(pillColor)
            .selectable(
                selected = selected,
                onClick = onClick,
                role = Role.Tab,
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
            )
            .padding(vertical = 7.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        AnimatedContent(
            targetState = selected,
            transitionSpec = {
                (fadeIn(tween(180)) + scaleIn(tween(220), initialScale = 0.82f)) togetherWith
                    (fadeOut(tween(120)) + scaleOut(tween(140), targetScale = 0.86f))
            },
            label = "dockIcon",
        ) { isSelected ->
            Icon(
                imageVector = if (isSelected) item.selectedIcon else item.idleIcon,
                contentDescription = item.label,
                tint = contentColor,
                modifier = Modifier.size((23f * iconScale).dp),
            )
        }
        Text(
            text = item.label,
            style = MaterialTheme.typography.labelSmall,
            fontSize = 10.5.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = contentColor,
            letterSpacing = 0.2.sp,
        )
        Spacer(Modifier.height(1.dp))
        Surface(
            modifier = Modifier.size(width = indicatorWidth, height = 2.dp),
            shape = RoundedCornerShape(100),
            color = if (selected) MaterialTheme.colorScheme.secondary else Color.Transparent,
            content = {},
        )
    }
}

@Composable
fun DockScrim(enabled: Boolean, modifier: Modifier = Modifier) {
    AnimatedVisibility(visible = enabled, modifier = modifier, enter = fadeIn(), exit = fadeOut()) {
        Box(Modifier.fillMaxWidth().height(1.dp))
    }
}
