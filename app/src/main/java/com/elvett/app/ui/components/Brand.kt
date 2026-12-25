package com.elvett.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * The Elvett mark: a quiet framed "e" built from three bars and one bronze point.
 * It uses plain geometry so it stays sharp at launcher, splash and inline sizes.
 */
@Composable
fun ElvettMark(
    modifier: Modifier = Modifier,
    tint: Color = LocalContentColor.current,
    accent: Color = Color(0xFF9A6B43),
) {
    Canvas(modifier = modifier) {
        val s = size.minDimension
        val stroke = s * 0.058f
        val left = s * 0.19f
        val top = s * 0.18f
        val frame = s * 0.62f
        val corner = s * 0.23f
        drawRoundRect(
            color = tint,
            topLeft = Offset(left, top),
            size = Size(frame, frame),
            cornerRadius = CornerRadius(corner, corner),
            style = Stroke(width = stroke),
        )
        val barStart = s * 0.38f
        val barEnd = s * 0.67f
        listOf(0.385f, 0.5f, 0.615f).forEachIndexed { index, yFraction ->
            val y = s * yFraction
            val endX = if (index == 1) s * 0.555f else barEnd
            drawLine(
                color = tint,
                start = Offset(barStart, y),
                end = Offset(endX, y),
                strokeWidth = stroke * 1.35f,
                cap = StrokeCap.Round,
            )
        }
        drawCircle(color = accent, radius = s * 0.043f, center = Offset(s * 0.692f, s * 0.5f))
    }
}

@Composable
fun ElvettWordmark(
    modifier: Modifier = Modifier,
    markSize: Dp = 30.dp,
    textSize: Int = 24,
    tint: Color = MaterialTheme.colorScheme.onBackground,
    accent: Color = MaterialTheme.colorScheme.secondary,
    showMark: Boolean = true,
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        if (showMark) {
            ElvettMark(modifier = Modifier.size(markSize), tint = tint, accent = accent)
        }
        Text(
            text = "elvett",
            color = tint,
            fontSize = textSize.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = (-0.8).sp,
        )
    }
}
