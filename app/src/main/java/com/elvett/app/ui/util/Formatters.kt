package com.elvett.app.ui.util

import java.text.NumberFormat
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

fun formatCount(value: Long): String = when {
    value >= 1_000_000_000 -> String.format(Locale.US, "%.1fB", value / 1_000_000_000.0).replace(".0B", "B")
    value >= 1_000_000 -> String.format(Locale.US, "%.1fM", value / 1_000_000.0).replace(".0M", "M")
    value >= 1_000 -> String.format(Locale.US, "%.1fK", value / 1_000.0).replace(".0K", "K")
    else -> NumberFormat.getIntegerInstance().format(value)
}

fun formatRating(value: Double): String = String.format(Locale.US, "%.1f", value)

fun formatSize(bytes: Long): String = when {
    bytes <= 0 -> "—"
    bytes >= 1_073_741_824 -> String.format(Locale.US, "%.2f GB", bytes / 1_073_741_824.0)
    bytes >= 1_048_576 -> String.format(Locale.US, "%.1f MB", bytes / 1_048_576.0)
    bytes >= 1_024 -> String.format(Locale.US, "%.0f KB", bytes / 1_024.0)
    else -> "$bytes B"
}

fun formatDate(iso: String?): String {
    val instant = parseIso(iso) ?: return "—"
    return DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault()).withZone(ZoneId.systemDefault()).format(instant)
}

fun relativeTime(iso: String?): String {
    val instant = parseIso(iso) ?: return ""
    val duration = Duration.between(instant, Instant.now())
    return when {
        duration.isNegative -> "just now"
        duration.toMinutes() < 1 -> "just now"
        duration.toMinutes() < 60 -> "${duration.toMinutes()}m ago"
        duration.toHours() < 24 -> "${duration.toHours()}h ago"
        duration.toDays() < 30 -> "${duration.toDays()}d ago"
        duration.toDays() < 365 -> "${duration.toDays() / 30}mo ago"
        else -> "${duration.toDays() / 365}y ago"
    }
}

fun parseIso(value: String?): Instant? {
    if (value.isNullOrBlank()) return null
    return runCatching { Instant.parse(value) }.getOrNull()
        ?: runCatching { OffsetDateTime.parse(value).toInstant() }.getOrNull()
}

fun generateSlug(input: String): String =
    input.lowercase(Locale.US).trim().replace(Regex("[^a-z0-9]+"), "-").trim('-').take(48)

fun greeting(): String {
    val hour = java.time.LocalTime.now().hour
    return when {
        hour < 12 -> "Good morning"
        hour < 18 -> "Good afternoon"
        else -> "Good evening"
    }
}

fun Throwable.displayMessage(): String {
    val raw = message.orEmpty()
    return when {
        this is com.elvett.app.domain.repository.BackendNotConfiguredException -> raw
        raw.contains("UnknownHostException") || raw.contains("Unable to resolve host") || raw.contains("Failed to connect") ->
            "No connection. Check your network and try again."
        raw.contains("timeout", true) -> "The request took too long. Try again."
        raw.isBlank() -> "Something went wrong. Try again."
        else -> raw.replace(Regex("^.*?(?:Exception|Error):\\s*"), "").take(220)
    }
}
