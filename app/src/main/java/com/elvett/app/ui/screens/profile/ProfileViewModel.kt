package com.elvett.app.ui.screens.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.AuthState
import com.elvett.app.data.model.Developer
import com.elvett.app.domain.repository.AuthRepository
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.DeveloperRepository
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.domain.repository.PreferencesRepository
import com.elvett.app.domain.repository.ReviewRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ProfileExtras(
    val developer: Developer? = null,
    val wishlistCount: Int = 0,
    val savedCount: Int = 0,
    val downloadCount: Int = 0,
    val installedCount: Int = 0,
    val recentCount: Int = 0,
    val myReviewsCount: Int = 0,
    val loading: Boolean = true,
)

@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val catalog: CatalogRepository,
    private val developerRepository: DeveloperRepository,
    private val reviewRepository: ReviewRepository,
    private val downloads: DownloadsRepository,
    private val preferences: PreferencesRepository,
) : ViewModel() {

    val authState: StateFlow<AuthState> = authRepository.authState.stateIn(viewModelScope, SharingStarted.Eagerly, AuthState.Loading)
    val themeMode: StateFlow<String> = preferences.themeMode.stateIn(viewModelScope, SharingStarted.Eagerly, "system")

    private val _extras = MutableStateFlow(ProfileExtras())
    val extras: StateFlow<ProfileExtras> = _extras.asStateFlow()

    init {
        viewModelScope.launch {
            authRepository.authState.collectLatest { state ->
                if (state is AuthState.SignedIn) {
                    loadAccount()
                } else {
                    _extras.value = ProfileExtras(loading = state is AuthState.Loading)
                }
            }
        }
        viewModelScope.launch {
            combine(
                catalog.wishlistIds("wishlist"),
                catalog.wishlistIds("saved"),
                downloads.downloads,
            ) { wishlist, saved, records -> Triple(wishlist, saved, records) }
                .collectLatest { (wishlist, saved, records) ->
                    val packages = records.map { it.packageName }.filter { it.isNotBlank() }.toSet()
                    val installed = downloads.installedPackages(packages).size
                    _extras.update {
                        it.copy(
                            wishlistCount = wishlist.size,
                            savedCount = saved.size,
                            downloadCount = records.size,
                            installedCount = installed,
                        )
                    }
                }
        }
        viewModelScope.launch {
            preferences.recentlyViewedIds.collect { ids -> _extras.update { it.copy(recentCount = ids.size) } }
        }
    }

    fun refresh() {
        if (authRepository.currentUserId() == null) return
        viewModelScope.launch { loadAccount() }
    }

    private suspend fun loadAccount() {
        if (authRepository.currentUserId() == null) return
        _extras.update { it.copy(loading = true) }
        viewModelScope.launch { catalog.refreshWishlist("wishlist") }
        viewModelScope.launch { catalog.refreshWishlist("saved") }
        val developer = developerRepository.getMyDeveloper().getOrNull()
        val reviews = reviewRepository.getMyReviews().getOrNull()?.size ?: _extras.value.myReviewsCount
        _extras.update { it.copy(developer = developer, myReviewsCount = reviews, loading = false) }
    }

    fun signOut() {
        viewModelScope.launch { authRepository.signOut() }
    }
}
