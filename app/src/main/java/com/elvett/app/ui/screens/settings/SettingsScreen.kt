package com.elvett.app.ui.screens.settings

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.SettingsBrightness
import androidx.compose.material3.Icon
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.elvett.app.BuildConfig
import com.elvett.app.domain.repository.AuthRepository
import com.elvett.app.domain.repository.PreferencesRepository
import com.elvett.app.ui.components.ElvettTopBar
import com.elvett.app.ui.components.HorizontalRule
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.components.SectionHeader
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val preferences: PreferencesRepository,
    private val authRepository: AuthRepository,
) : ViewModel() {
    val themeMode = preferences.themeMode.stateIn(viewModelScope, SharingStarted.Eagerly, "system")
    val recentlyViewedCount = preferences.recentlyViewedIds.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val searchHistoryCount = preferences.localSearchHistory.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val signedIn = authRepository.authState.stateIn(viewModelScope, SharingStarted.Eagerly, com.elvett.app.data.model.AuthState.Loading)
    private val _message = MutableStateFlow<String?>(null)
    val message: StateFlow<String?> = _message.asStateFlow()

    fun setTheme(mode: String) { viewModelScope.launch { preferences.setThemeMode(mode) } }
    fun clearSearchHistory() {
        viewModelScope.launch {
            preferences.clearSearchHistory()
            _message.value = "Local search history cleared."
        }
    }
    fun clearRecentlyViewed() {
        viewModelScope.launch {
            preferences.clearRecentlyViewed()
            _message.value = "Recently viewed list cleared."
        }
    }
    fun clearMessage() { _message.value = null }
    fun signOut() { viewModelScope.launch { authRepository.signOut() } }
}

@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onOpenPrivacy: () -> Unit,
    onOpenAbout: () -> Unit,
    viewModel: SettingsViewModel = hiltViewModel(),
) {
    val themeMode by viewModel.themeMode.collectAsStateWithLifecycle()
    val recentCount by viewModel.recentlyViewedCount.collectAsStateWithLifecycle()
    val searchHistory by viewModel.searchHistoryCount.collectAsStateWithLifecycle()
    val auth by viewModel.signedIn.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }

    LaunchedEffect(message) {
        val text = message ?: return@LaunchedEffect
        snackbar.showSnackbar(text, withDismissAction = true)
        viewModel.clearMessage()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = { ElvettTopBar(title = "Settings", onBack = onBack) },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(bottom = 32.dp),
        ) {
            item(key = "theme") {
                Column {
                    SectionHeader(title = "Appearance", subtitle = "Choose how Elvett looks", modifier = Modifier.padding(top = 8.dp, bottom = 10.dp))
                    Surface(
                        modifier = Modifier.padding(horizontal = 20.dp).fillMaxWidth(),
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                    ) {
                        Column(Modifier.padding(8.dp)) {
                            ThemeOption("System default", "Follow your Android theme", Icons.Rounded.SettingsBrightness, themeMode == "system") { viewModel.setTheme("system") }
                            ThemeOption("Light", "Warm off-white and charcoal", Icons.Rounded.LightMode, themeMode == "light") { viewModel.setTheme("light") }
                            ThemeOption("Dark", "Low-light charcoal surfaces", Icons.Rounded.DarkMode, themeMode == "dark") { viewModel.setTheme("dark") }
                        }
                    }
                }
            }

            item(key = "privacy") {
                Column {
                    SectionHeader(title = "Privacy and data", subtitle = "Control what stays on this device", modifier = Modifier.padding(top = 26.dp, bottom = 10.dp))
                    Surface(
                        modifier = Modifier.padding(horizontal = 20.dp).fillMaxWidth(),
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                    ) {
                        Column(Modifier.padding(6.dp)) {
                            SettingsRow(
                                title = "Clear local search history",
                                subtitle = "${searchHistory.size} recent search term${if (searchHistory.size == 1) "" else "s"} on this device",
                                actionLabel = "Clear",
                                enabled = searchHistory.isNotEmpty(),
                                onClick = viewModel::clearSearchHistory,
                            )
                            HorizontalRule(Modifier.padding(horizontal = 8.dp))
                            SettingsRow(
                                title = "Clear recently viewed",
                                subtitle = "${recentCount.size} application${if (recentCount.size == 1) "" else "s"} in local history",
                                actionLabel = "Clear",
                                enabled = recentCount.isNotEmpty(),
                                onClick = viewModel::clearRecentlyViewed,
                            )
                            HorizontalRule(Modifier.padding(horizontal = 8.dp))
                            SettingsRow(
                                title = "Privacy policy",
                                subtitle = "What Elvett stores, and why",
                                icon = Icons.Rounded.PrivacyTip,
                                onClick = onOpenPrivacy,
                            )
                        }
                    }
                    Text(
                        "Wishlist, reviews and download counts are stored in your Supabase account. Search history and recent views are stored only on this device. Download records and APK files stay in app-controlled storage and are removed when you clear app data.",
                        modifier = Modifier.padding(horizontal = 22.dp, vertical = 12.dp),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            item(key = "account") {
                Column(Modifier.padding(top = 14.dp)) {
                    SectionHeader(title = "Account", subtitle = when (auth) {
                        is com.elvett.app.data.model.AuthState.SignedIn -> "Signed in as ${(auth as com.elvett.app.data.model.AuthState.SignedIn).email ?: "your account"}"
                        com.elvett.app.data.model.AuthState.Loading -> "Checking your session…"
                        else -> "Browsing as a guest"
                    }, modifier = Modifier.padding(bottom = 10.dp))
                    if (auth is com.elvett.app.data.model.AuthState.SignedIn) {
                        PrimaryButton(
                            text = "Sign out",
                            onClick = viewModel::signOut,
                            modifier = Modifier.padding(horizontal = 20.dp).fillMaxWidth(),
                            tonal = true,
                        )
                    }
                }
            }

            item(key = "about") {
                Column {
                    SectionHeader(title = "About", modifier = Modifier.padding(top = 26.dp, bottom = 10.dp))
                    Surface(
                        modifier = Modifier.padding(horizontal = 20.dp).fillMaxWidth(),
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
                    ) {
                        Column(Modifier.padding(6.dp)) {
                            SettingsRow(title = "About Elvett", subtitle = "Version ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})", icon = Icons.Rounded.Info, onClick = onOpenAbout)
                            HorizontalRule(Modifier.padding(horizontal = 8.dp))
                            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("Backend connection", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                                    Text(if (BuildConfig.BACKEND_CONFIGURED) "Connected to Supabase configuration" else "Not configured in this build", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
private fun ThemeOption(title: String, subtitle: String, icon: ImageVector, selected: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 10.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = if (selected) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        androidx.compose.material3.RadioButton(
            selected = selected,
            onClick = onClick,
            colors = androidx.compose.material3.RadioButtonDefaults.colors(selectedColor = MaterialTheme.colorScheme.secondary, unselectedColor = MaterialTheme.colorScheme.outline),
        )
    }
}

@Composable
private fun SettingsRow(
    title: String,
    subtitle: String,
    icon: ImageVector? = null,
    actionLabel: String? = null,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().clickable(enabled = enabled, onClick = onClick).padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.let { if (!enabled) it.then(Modifier) else it })
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (actionLabel != null) {
            TextButton(onClick = onClick, enabled = enabled) {
                Text(actionLabel, style = MaterialTheme.typography.labelLarge, color = if (enabled) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f))
            }
        } else {
            Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f), modifier = Modifier.size(20.dp))
        }
    }
}
