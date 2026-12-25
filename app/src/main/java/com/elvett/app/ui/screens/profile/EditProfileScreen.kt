package com.elvett.app.ui.screens.profile

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AlternateEmail
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.PersonOutline
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.AuthState
import com.elvett.app.domain.repository.AuthRepository
import com.elvett.app.ui.components.ElvettTextField
import com.elvett.app.ui.components.ElvettTopBar
import com.elvett.app.ui.components.InlineMessage
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class EditProfileUiState(
    val initialized: Boolean = false,
    val displayName: String = "",
    val username: String = "",
    val bio: String = "",
    val avatarUrl: String = "",
    val loading: Boolean = false,
    val error: String? = null,
    val done: Boolean = false,
)

@HiltViewModel
class EditProfileViewModel @Inject constructor(
    private val authRepository: AuthRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(EditProfileUiState())
    val state: StateFlow<EditProfileUiState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            val signedIn = authRepository.authState.filterIsInstance<AuthState.SignedIn>().first()
            val profile = signedIn.profile
            _state.value = EditProfileUiState(
                initialized = true,
                displayName = profile?.displayName.orEmpty(),
                username = profile?.username.orEmpty(),
                bio = profile?.bio.orEmpty(),
                avatarUrl = profile?.avatarUrl.orEmpty(),
            )
        }
    }

    fun onDisplayName(value: String) = _state.update { it.copy(displayName = value.take(60), error = null) }
    fun onUsername(value: String) = _state.update { it.copy(username = value.lowercase().filter { c -> c.isLetterOrDigit() || c == '_' || c == '.' }.take(24), error = null) }
    fun onBio(value: String) = _state.update { it.copy(bio = value.take(240), error = null) }
    fun onAvatarUrl(value: String) = _state.update { it.copy(avatarUrl = value.take(500), error = null) }

    fun save() {
        val s = _state.value
        if (s.displayName.trim().length < 2) {
            _state.update { it.copy(error = "Display name needs at least 2 characters.") }
            return
        }
        if (s.username.isNotBlank() && s.username.length < 3) {
            _state.update { it.copy(error = "Username needs at least 3 characters, or leave it empty.") }
            return
        }
        if (s.avatarUrl.isNotBlank() && !s.avatarUrl.startsWith("https://")) {
            _state.update { it.copy(error = "Avatar URL must start with https://.") }
            return
        }
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            authRepository.updateProfile(s.displayName, s.username.ifBlank { null }, s.bio.ifBlank { null }, s.avatarUrl.ifBlank { null })
                .onSuccess { _state.update { it.copy(loading = false, done = true) } }
                .onFailure { error ->
                    val message = if (error.message.orEmpty().contains("duplicate key", true)) "That username is already taken." else error.displayMessage()
                    _state.update { it.copy(loading = false, error = message) }
                }
        }
    }
}

@Composable
fun EditProfileScreen(onBack: () -> Unit, viewModel: EditProfileViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(state.done) { if (state.done) onBack() }
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = { ElvettTopBar(title = "Edit profile", onBack = onBack) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = 20.dp),
        ) {
            Text("This profile appears next to your reviews.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(18.dp))
            ElvettTextField(state.displayName, viewModel::onDisplayName, "Display name", leadingIcon = Icons.Rounded.PersonOutline, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next))
            Spacer(Modifier.height(12.dp))
            ElvettTextField(state.username, viewModel::onUsername, "Username (optional)", placeholder = "letters, numbers, dot, underscore", leadingIcon = Icons.Rounded.AlternateEmail, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next))
            Spacer(Modifier.height(12.dp))
            ElvettTextField(state.bio, viewModel::onBio, "Bio (optional)", leadingIcon = null, singleLine = false, minLines = 3, supportingText = "${state.bio.length}/240")
            Spacer(Modifier.height(12.dp))
            ElvettTextField(state.avatarUrl, viewModel::onAvatarUrl, "Avatar image URL (optional)", placeholder = "https://…", leadingIcon = Icons.Rounded.Image, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done))
            if (state.error != null) {
                Spacer(Modifier.height(14.dp))
                InlineMessage(state.error ?: "", isError = true)
            }
            Spacer(Modifier.height(22.dp))
            Row(Modifier.fillMaxWidth()) {
                PrimaryButton("Save profile", viewModel::save, Modifier.weight(1f), enabled = state.initialized, loading = state.loading)
            }
            Spacer(Modifier.navigationBarsPadding().height(24.dp))
        }
    }
}
