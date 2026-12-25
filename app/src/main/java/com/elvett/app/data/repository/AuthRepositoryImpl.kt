package com.elvett.app.data.repository

import com.elvett.app.data.model.AuthState
import com.elvett.app.data.model.Profile
import com.elvett.app.data.remote.Backend
import com.elvett.app.di.ApplicationScope
import com.elvett.app.domain.repository.AuthRepository
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.auth.status.SessionStatus
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.filter.FilterOperator
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AuthRepositoryImpl @Inject constructor(
    private val supabase: SupabaseClient,
    @ApplicationScope private val appScope: CoroutineScope,
) : AuthRepository {

    private val _authState = MutableStateFlow<AuthState>(AuthState.Loading)
    override val authState: StateFlow<AuthState> = _authState.asStateFlow()
    private val profileMutex = Mutex()

    init {
        appScope.launch {
            if (!Backend.isConfigured) {
                _authState.value = AuthState.SignedOut
                return@launch
            }
            supabase.auth.sessionStatus.collect { status ->
                when (status) {
                    is SessionStatus.Authenticated -> {
                        val user = status.session.user
                        val cachedProfile = _authState.value.let { (it as? AuthState.SignedIn)?.profile }
                        _authState.value = AuthState.SignedIn(user?.id.orEmpty(), user?.email, cachedProfile)
                        launch { refreshProfile() }
                    }
                    is SessionStatus.NotAuthenticated -> _authState.value = AuthState.SignedOut
                    SessionStatus.Initializing -> _authState.value = AuthState.Loading
                    is SessionStatus.RefreshFailure -> {
                        if (_authState.value !is AuthState.SignedIn) _authState.value = AuthState.SignedOut
                    }
                }
            }
        }
    }

    override suspend fun signIn(email: String, password: String): Result<Unit> = runCatching {
        Backend.requireConfigured()
        supabase.auth.signInWith(Email) {
            this.email = email.trim()
            this.password = password
        }
        refreshProfile()
    }.recoverCatching { throw friendly(it) }

    override suspend fun signUp(email: String, password: String, displayName: String): Result<Unit> = runCatching {
        Backend.requireConfigured()
        supabase.auth.signUpWith(Email) {
            this.email = email.trim()
            this.password = password
            data = buildJsonObject { put("display_name", displayName.trim()) }
        }
        supabase.auth.currentUserOrNull()?.let { user ->
            supabase.from("profiles").update({
                set("display_name", displayName.trim())
            }) {
                filter { eq("id", user.id) }
            }
        }
        refreshProfile()
    }.recoverCatching { throw friendly(it) }

    override suspend fun signOut() {
        runCatching { if (Backend.isConfigured) supabase.auth.signOut() }
        _authState.value = AuthState.SignedOut
    }

    override suspend fun updateProfile(
        displayName: String,
        username: String?,
        bio: String?,
        avatarUrl: String?,
    ): Result<Unit> = runCatching {
        Backend.requireConfigured()
        val userId = currentUserId() ?: error("Sign in to edit your profile.")
        supabase.from("profiles").update({
            set("display_name", displayName.trim())
            set("username", username?.trim()?.lowercase()?.takeIf { it.isNotBlank() })
            set("bio", bio?.trim()?.takeIf { it.isNotBlank() })
            set("avatar_url", avatarUrl?.trim()?.takeIf { it.isNotBlank() })
        }) {
            filter { eq("id", userId) }
        }
        refreshProfile()
    }

    override suspend fun refreshProfile() {
        val signedIn = _authState.value as? AuthState.SignedIn ?: return
        if (!Backend.isConfigured || signedIn.userId.isBlank()) return
        profileMutex.withLock {
            val profile = runCatching {
                supabase.from("profiles")
                    .select { filter { eq("id", signedIn.userId) } }
                    .decodeSingleOrNull<Profile>()
            }.getOrNull()
            val latest = _authState.value as? AuthState.SignedIn ?: return
            if (latest.userId == signedIn.userId) {
                _authState.value = latest.copy(profile = profile ?: latest.profile)
            }
        }
    }

    override fun currentUserId(): String? = supabase.auth.currentUserOrNull()?.id

    private fun friendly(error: Throwable): Throwable {
        val raw = error.message.orEmpty()
        return when {
            raw.contains("Invalid login credentials", true) -> IllegalArgumentException("That email and password do not match.")
            raw.contains("Email not confirmed", true) -> IllegalArgumentException("Confirm your email first, then sign in.")
            raw.contains("already registered", true) -> IllegalArgumentException("An account already uses this email.")
            raw.contains("Password should", true) -> IllegalArgumentException("Use a password with at least 6 characters.")
            raw.contains("rate limit", true) -> IllegalArgumentException("Too many attempts. Wait a minute and try again.")
            else -> error
        }
    }
}

private suspend inline fun <reified T : Any> io.github.jan.supabase.postgrest.result.PostgrestResult.decodeSingleOrNull(): T? =
    runCatching { decodeSingle<T>() }.getOrNull()
