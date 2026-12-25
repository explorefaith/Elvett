package com.elvett.app.ui.screens.reviews

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.RatingBucket
import com.elvett.app.data.model.Review
import com.elvett.app.domain.repository.AuthRepository
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.ReviewRepository
import com.elvett.app.ui.util.displayMessage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ReviewsUiState(
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val error: String? = null,
    val app: Application? = null,
    val reviews: List<Review> = emptyList(),
    val myReview: Review? = null,
    val distribution: List<RatingBucket> = emptyList(),
    val sort: String = "helpful",
    val endReached: Boolean = false,
    val currentUserId: String? = null,
    val submitting: Boolean = false,
    val dialogError: String? = null,
    val message: String? = null,
) {
    val isOwner: Boolean get() = currentUserId != null && app?.developer?.userId == currentUserId
    val canReply: Boolean get() = isOwner
    val signedIn: Boolean get() = currentUserId != null
    val ratingAverage: Double get() = app?.ratingAvg ?: 0.0
    val ratingCount: Int get() = app?.ratingCount ?: 0
}

@HiltViewModel
class ReviewsViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val catalog: CatalogRepository,
    private val reviewRepository: ReviewRepository,
    private val authRepository: AuthRepository,
) : ViewModel() {

    val appId: String = savedStateHandle.get<String>("appId").orEmpty()
    private val _state = MutableStateFlow(ReviewsUiState())
    val state: StateFlow<ReviewsUiState> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        val userId = authRepository.currentUserId()
        _state.update { it.copy(currentUserId = userId, loading = true, error = null) }
        viewModelScope.launch {
            if (appId.isBlank()) {
                _state.update { it.copy(loading = false, error = "This review link is incomplete.") }
                return@launch
            }
            val result = runCatching {
                coroutineScope {
                    val app = async { catalog.getApplication(appId).getOrThrow() }
                    val reviews = async { reviewRepository.getReviews(appId, _state.value.sort, PAGE_SIZE, 0).getOrThrow() }
                    val distribution = async { catalog.getRatingDistribution(appId).getOrDefault(emptyList()) }
                    val mine = async {
                        if (userId != null) reviewRepository.getMyReviews().getOrDefault(emptyList()).firstOrNull { it.applicationId == appId } else null
                    }
                    ReviewBundle(app.await(), reviews.await(), distribution.await(), mine.await())
                }
            }
            result.onSuccess { bundle ->
                _state.update {
                    it.copy(
                        loading = false,
                        error = null,
                        app = bundle.app,
                        reviews = bundle.reviews,
                        distribution = bundle.distribution,
                        myReview = bundle.mine,
                        endReached = bundle.reviews.size < PAGE_SIZE,
                        currentUserId = authRepository.currentUserId(),
                    )
                }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = error.displayMessage()) }
            }
        }
    }

    fun setSort(sort: String) {
        if (_state.value.sort == sort) return
        _state.update { it.copy(sort = sort, loading = true, reviews = emptyList(), endReached = false, error = null) }
        viewModelScope.launch {
            reviewRepository.getReviews(appId, sort, PAGE_SIZE, 0)
                .onSuccess { list ->
                    _state.update { it.copy(loading = false, reviews = list, endReached = list.size < PAGE_SIZE) }
                }
                .onFailure { error ->
                    _state.update { it.copy(loading = false, error = error.displayMessage()) }
                }
        }
    }

    fun loadMore() {
        val current = _state.value
        if (current.loading || current.loadingMore || current.endReached) return
        _state.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            reviewRepository.getReviews(appId, current.sort, PAGE_SIZE, current.reviews.size)
                .onSuccess { more ->
                    _state.update { s ->
                        s.copy(
                            loadingMore = false,
                            reviews = (s.reviews + more).distinctBy { it.id },
                            endReached = more.size < PAGE_SIZE,
                        )
                    }
                }
                .onFailure { error ->
                    _state.update { it.copy(loadingMore = false, message = error.displayMessage()) }
                }
        }
    }

    fun submitReview(rating: Int, title: String, body: String, onSuccess: () -> Unit) {
        if (_state.value.submitting) return
        val cleanBody = body.trim()
        when {
            rating !in 1..5 -> {
                _state.update { it.copy(dialogError = "Choose a rating from 1 to 5 stars.") }
                return
            }
            cleanBody.length < 5 -> {
                _state.update { it.copy(dialogError = "Write at least 5 characters so your review is useful.") }
                return
            }
            cleanBody.length > 2000 -> {
                _state.update { it.copy(dialogError = "Keep the review under 2000 characters.") }
                return
            }
            title.trim().length > 90 -> {
                _state.update { it.copy(dialogError = "Keep the title under 90 characters.") }
                return
            }
        }
        _state.update { it.copy(submitting = true, dialogError = null) }
        viewModelScope.launch {
            reviewRepository.submitReview(appId, rating, title, cleanBody)
                .onSuccess {
                    _state.update { it.copy(submitting = false, dialogError = null, message = if (_state.value.myReview == null) "Review published." else "Review updated.") }
                    onSuccess()
                    refresh()
                }
                .onFailure { error ->
                    _state.update { it.copy(submitting = false, dialogError = error.displayMessage()) }
                }
        }
    }

    fun clearDialogError() {
        _state.update { it.copy(dialogError = null) }
    }

    fun deleteReview(reviewId: String) {
        viewModelScope.launch {
            reviewRepository.deleteReview(reviewId)
                .onSuccess {
                    _state.update { it.copy(message = "Review deleted.") }
                    refresh()
                }
                .onFailure { error -> _state.update { it.copy(message = error.displayMessage()) } }
        }
    }

    fun vote(reviewId: String, helpful: Boolean, onAuthRequired: () -> Unit) {
        if (!_state.value.signedIn) {
            onAuthRequired()
            return
        }
        viewModelScope.launch {
            reviewRepository.voteReview(reviewId, helpful)
                .onSuccess { refreshAfterVote() }
                .onFailure { error -> _state.update { it.copy(message = error.displayMessage()) } }
        }
    }

    private fun refreshAfterVote() {
        viewModelScope.launch {
            coroutineScope {
                val list = async { reviewRepository.getReviews(appId, _state.value.sort, maxOf(PAGE_SIZE, _state.value.reviews.size), 0) }
                val mine = async {
                    _state.value.currentUserId?.let { reviewRepository.getMyReviews().getOrDefault(emptyList()).firstOrNull { it.applicationId == appId } }
                }
                val app = async { catalog.getApplication(appId).getOrNull() }
                val loaded = list.await().getOrNull()
                _state.update { s ->
                    s.copy(
                        reviews = loaded ?: s.reviews,
                        myReview = mine.await() ?: s.myReview,
                        app = app.await() ?: s.app,
                    )
                }
            }
        }
    }

    fun reportReview(reviewId: String, reason: String, details: String, onSuccess: () -> Unit) {
        viewModelScope.launch {
            reviewRepository.reportReview(reviewId, reason, details.ifBlank { null })
                .onSuccess {
                    _state.update { it.copy(message = "Report sent. Thank you for helping keep reviews useful.") }
                    onSuccess()
                }
                .onFailure { error -> _state.update { it.copy(message = error.displayMessage()) } }
        }
    }

    fun replyToReview(reviewId: String, reply: String, onSuccess: () -> Unit) {
        val clean = reply.trim()
        if (clean.length < 2 || clean.length > 1000) {
            _state.update { it.copy(dialogError = "Replies must be between 2 and 1000 characters.") }
            return
        }
        if (_state.value.submitting) return
        _state.update { it.copy(submitting = true, dialogError = null) }
        viewModelScope.launch {
            reviewRepository.replyToReview(reviewId, clean)
                .onSuccess {
                    _state.update { it.copy(submitting = false, message = "Reply published.") }
                    onSuccess()
                    refreshAfterVote()
                }
                .onFailure { error ->
                    _state.update { it.copy(submitting = false, dialogError = error.displayMessage()) }
                }
        }
    }

    fun clearMessage() = _state.update { it.copy(message = null) }

    private data class ReviewBundle(
        val app: Application,
        val reviews: List<Review>,
        val distribution: List<RatingBucket>,
        val mine: Review?,
    )

    private companion object {
        const val PAGE_SIZE = 15
    }
}
