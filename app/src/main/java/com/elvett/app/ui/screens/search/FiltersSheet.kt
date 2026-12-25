package com.elvett.app.ui.screens.search

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.elvett.app.data.model.Category
import com.elvett.app.data.model.SearchFilters
import com.elvett.app.ui.components.FilterChipElvett
import com.elvett.app.ui.components.HorizontalRule
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.components.SecondaryButton

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun FiltersSheet(
    initial: SearchFilters,
    categories: List<Category>,
    onApply: (SearchFilters) -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var draft by remember(initial) { mutableStateOf(initial) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
        shape = androidx.compose.foundation.shape.RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .navigationBarsPadding()
                .padding(bottom = 16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Refine results", modifier = Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onSurface)
                androidx.compose.material3.TextButton(onClick = { draft = SearchFilters(type = initial.type) }) {
                    Text("Reset", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary)
                }
            }
            Spacer(Modifier.height(14.dp))

            FilterGroup("Type") {
                FilterChipElvett("All", draft.type == null, { draft = draft.copy(type = null, categorySlug = null) })
                FilterChipElvett("Apps", draft.type == "app", { draft = draft.copy(type = "app", categorySlug = null) })
                FilterChipElvett("Games", draft.type == "game", { draft = draft.copy(type = "game", categorySlug = null) })
            }

            val visibleCategories = categories.filter { draft.type == null || it.appType == draft.type }
            if (visibleCategories.isNotEmpty()) {
                FilterGroup("Category") {
                    FilterChipElvett("Any category", draft.categorySlug == null, { draft = draft.copy(categorySlug = null) })
                    visibleCategories.forEach { category ->
                        FilterChipElvett(
                            text = category.name,
                            selected = draft.categorySlug == category.slug,
                            onClick = {
                                draft = draft.copy(categorySlug = if (draft.categorySlug == category.slug) null else category.slug)
                            },
                        )
                    }
                }
            }

            FilterGroup("Minimum rating") {
                listOf(null to "Any", 3f to "3+ stars", 4f to "4+ stars", 4.5f to "4.5+ stars").forEach { (value, label) ->
                    FilterChipElvett(label, draft.minRating == value, { draft = draft.copy(minRating = value) })
                }
            }

            FilterGroup("Download popularity") {
                listOf(null to "Any", 1_000L to "1K+", 100_000L to "100K+", 1_000_000L to "1M+", 10_000_000L to "10M+").forEach { (value, label) ->
                    FilterChipElvett(label, draft.minDownloads == value, { draft = draft.copy(minDownloads = value) })
                }
            }

            FilterGroup("Recently updated") {
                listOf(null to "Any time", 7 to "7 days", 30 to "30 days", 90 to "90 days", 365 to "This year").forEach { (value, label) ->
                    FilterChipElvett(label, draft.updatedWithinDays == value, { draft = draft.copy(updatedWithinDays = value) })
                }
            }

            FilterGroup("Newly published") {
                listOf(null to "Any time", 7 to "7 days", 30 to "30 days", 90 to "90 days").forEach { (value, label) ->
                    FilterChipElvett(label, draft.publishedWithinDays == value, { draft = draft.copy(publishedWithinDays = value) })
                }
            }

            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Free applications only", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                    Text("Every listing on Elvett is free to download.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(
                    checked = draft.freeOnly,
                    onCheckedChange = { draft = draft.copy(freeOnly = it) },
                    colors = SwitchDefaults.colors(checkedThumbColor = MaterialTheme.colorScheme.onPrimary, checkedTrackColor = MaterialTheme.colorScheme.primary),
                )
            }

            FilterGroup("Works on Android version") {
                listOf(null to "Any version", 26 to "8.0+", 28 to "9+", 29 to "10+", 30 to "11+", 31 to "12+", 33 to "13+", 34 to "14+", 35 to "15+").forEach { (value, label) ->
                    FilterChipElvett(label, draft.minSdk == value, { draft = draft.copy(minSdk = value) })
                }
            }

            FilterGroup("CPU architecture") {
                listOf(null to "Any", "arm64-v8a" to "arm64-v8a", "armeabi-v7a" to "armeabi-v7a", "x86_64" to "x86_64", "x86" to "x86").forEach { (value, label) ->
                    FilterChipElvett(label, draft.architecture == value, { draft = draft.copy(architecture = value) })
                }
            }

            Spacer(Modifier.height(22.dp))
            HorizontalRule()
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SecondaryButton(
                    text = "Reset",
                    onClick = { draft = SearchFilters(type = initial.type) },
                    modifier = Modifier.weight(1f),
                )
                PrimaryButton(
                    text = if (draft.activeCount > 0) "Apply ${draft.activeCount} filter${if (draft.activeCount > 1) "s" else ""}" else "Apply filters",
                    onClick = { onApply(draft) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilterGroup(
    title: String,
    content: @Composable () -> Unit,
) {
    Column(Modifier.padding(bottom = 16.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(8.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) { content() }
    }
}
