package com.elvett.app.ui.screens.auth

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.PersonOutline
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.elvett.app.domain.repository.AuthRepository
import com.elvett.app.ui.components.ElvettTopBar
import com.elvett.app.ui.components.ElvettWordmark
import com.elvett.app.ui.components.ElvettTextField
import com.elvett.app.ui.components.InlineMessage
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class AuthMode { SIGN_IN, SIGN_UP }

data class AuthUiState(
    val mode: AuthMode = AuthMode.SIGN_IN,
    val email: String = "",
    val password: String = "",
    val displayName: String = "",
    val loading: Boolean = false,
    val error: String? = null,
    val info: String? = null,
    val successTick: Int = 0,
)

@HiltViewModel
class AuthViewModel @Inject constructor(
    private val authRepository: AuthRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(AuthUiState())
    val state: StateFlow<AuthUiState> = _state.asStateFlow()

    fun setMode(mode: AuthMode) = _state.update { it.copy(mode = mode, error = null, info = null) }
    fun onEmail(value: String) = _state.update { it.copy(email = value, error = null) }
    fun onPassword(value: String) = _state.update { it.copy(password = value, error = null) }
    fun onDisplayName(value: String) = _state.update { it.copy(displayName = value, error = null) }

    fun submit() {
        val s = _state.value
        val email = s.email.trim()
        if (!email.contains("@") || !email.substringAfter("@").contains(".")) {
            _state.update { it.copy(error = "Enter a valid email address.") }
            return
        }
        if (s.password.length < 6) {
            _state.update { it.copy(error = "Use a password with at least 6 characters.") }
            return
        }
        if (s.mode == AuthMode.SIGN_UP && s.displayName.trim().length < 2) {
            _state.update { it.copy(error = "Tell us what to call you. Use at least 2 characters.") }
            return
        }
        _state.update { it.copy(loading = true, error = null, info = null) }
        viewModelScope.launch {
            val result = if (s.mode == AuthMode.SIGN_IN) {
                authRepository.signIn(email, s.password)
            } else {
                authRepository.signUp(email, s.password, s.displayName.trim())
            }
            result.onSuccess {
                if (s.mode == AuthMode.SIGN_UP && authRepository.currentUserId() == null) {
                    _state.update {
                        it.copy(
                            loading = false,
                            mode = AuthMode.SIGN_IN,
                            info = "Check your email to confirm your account, then sign in here.",
                            password = "",
                        )
                    }
                } else {
                    _state.update { it.copy(loading = false, password = "", successTick = it.successTick + 1) }
                }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = error.displayMessage()) }
            }
        }
    }
}

@Composable
fun AuthScreen(
    onBack: () -> Unit,
    onDone: () -> Unit,
    viewModel: AuthViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var showPassword by remember { mutableStateOf(false) }

    LaunchedEffect(state.successTick) {
        if (state.successTick > 0) onDone()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = { ElvettTopBar(title = "", onBack = onBack) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = 24.dp),
        ) {
            ElvettWordmark(markSize = 32.dp, textSize = 26)
            Spacer(Modifier.height(26.dp))
            Text(
                text = if (state.mode == AuthMode.SIGN_IN) "Welcome back." else "Create your Elvett account.",
                style = MaterialTheme.typography.headlineLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = "Sign in to review, publish, and sync your wishlist, saves and notifications across devices. Browsing stays open to everyone.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(24.dp))

            Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                AuthModeChip("Sign in", state.mode == AuthMode.SIGN_IN, Modifier.weight(1f)) { viewModel.setMode(AuthMode.SIGN_IN) }
                AuthModeChip("Create account", state.mode == AuthMode.SIGN_UP, Modifier.weight(1f)) { viewModel.setMode(AuthMode.SIGN_UP) }
            }
            Spacer(Modifier.height(20.dp))

            if (state.mode == AuthMode.SIGN_UP) {
                ElvettTextField(
                    value = state.displayName,
                    onValueChange = viewModel::onDisplayName,
                    label = "Display name",
                    placeholder = "How your name appears on reviews",
                    leadingIcon = Icons.Rounded.PersonOutline,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                )
                Spacer(Modifier.height(12.dp))
            }
            ElvettTextField(
                value = state.email,
                onValueChange = viewModel::onEmail,
                label = "Email",
                placeholder = "you@example.com",
                leadingIcon = Icons.Rounded.Email,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
            )
            Spacer(Modifier.height(12.dp))
            ElvettTextField(
                value = state.password,
                onValueChange = viewModel::onPassword,
                label = "Password",
                leadingIcon = Icons.Rounded.Lock,
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                trailingIcon = {
                    IconButton(onClick = { showPassword = !showPassword }) {
                        Icon(
                            if (showPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                            contentDescription = if (showPassword) "Hide password" else "Show password",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                },
            )
            if (state.error != null) {
                Spacer(Modifier.height(14.dp))
                InlineMessage(state.error ?: "", isError = true)
            }
            if (state.info != null) {
                Spacer(Modifier.height(14.dp))
                InlineMessage(state.info ?: "", isSuccess = true)
            }
            Spacer(Modifier.height(22.dp))
            PrimaryButton(
                text = if (state.mode == AuthMode.SIGN_IN) "Sign in" else "Create account",
                onClick = viewModel::submit,
                modifier = Modifier.fillMaxWidth(),
                loading = state.loading,
            )
            Spacer(Modifier.height(10.dp))
            TextButton(
                onClick = { viewModel.setMode(if (state.mode == AuthMode.SIGN_IN) AuthMode.SIGN_UP else AuthMode.SIGN_IN) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    if (state.mode == AuthMode.SIGN_IN) "New to Elvett? Create an account" else "Already have an account? Sign in",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.secondary,
                )
            }
            Spacer(Modifier.height(10.dp))
            Text(
                text = "Elvett never asks for your GitHub token or Supabase service key. Authentication is handled by Supabase Auth.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.Normal,
            )
            Spacer(Modifier.navigationBarsPadding().height(24.dp))
        }
    }
}

@Composable
private fun AuthModeChip(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    androidx.compose.material3.Surface(
        onClick = onClick,
        modifier = modifier,
        shape = androidx.compose.foundation.shape.RoundedCornerShape(12.dp),
        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
        contentColor = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
        border = androidx.compose.foundation.BorderStroke(1.dp, if (selected) androidx.compose.ui.graphics.Color.Transparent else MaterialTheme.colorScheme.outline),
    ) {
        Text(label, modifier = Modifier.padding(vertical = 12.dp), style = MaterialTheme.typography.labelLarge, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}
