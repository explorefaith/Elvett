package com.elvett.app.domain.repository

import com.elvett.app.data.model.AppNotification
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.ApplicationVersion
import com.elvett.app.data.model.AuthState
import com.elvett.app.data.model.Category
import com.elvett.app.data.model.Developer
import com.elvett.app.data.model.DownloadRecord
import com.elvett.app.data.model.PublishRequest
import com.elvett.app.data.model.PublishResult
import com.elvett.app.data.model.PublishingJob
import com.elvett.app.data.model.RatingBucket
import com.elvett.app.data.model.Review
import com.elvett.app.data.model.Screenshot
import com.elvett.app.data.model.SearchFilters
import com.elvett.app.data.model.SearchIntent
import com.elvett.app.data.model.Tag
import com.elvett.app.data.model.WishlistItem
import kotlinx.coroutines.flow.Flow

interface AuthRepository {
    val authState: Flow<AuthState>
    suspend fun signIn(email: String, password: String): Result<Unit>
    suspend fun signUp(email: String, password: String, displayName: String): Result<Unit>
    suspend fun signOut()
    suspend fun updateProfile(displayName: String, username: String?, bio: String?, avatarUrl: String?): Result<Unit>
    suspend fun refreshProfile()
    fun currentUserId(): String?
}

interface CatalogRepository {
    suspend fun discover(
        type: String?,
        section: String,
        category: String? = null,
        limit: Int = 12,
        offset: Int = 0,
    ): Result<List<Application>>

    suspend fun search(query: String, filters: SearchFilters, limit: Int = 24, offset: Int = 0): Result<List<Application>>
    suspend fun searchIntent(query: String): Result<SearchIntent?>
    suspend fun getApplication(id: String): Result<Application>
    suspend fun getVersions(applicationId: String): Result<List<ApplicationVersion>>
    suspend fun getScreenshots(applicationId: String): Result<List<Screenshot>>
    suspend fun getRelated(application: Application, limit: Int = 8): Result<List<Application>>
    suspend fun getCategories(appType: String? = null): Result<List<Category>>
    suspend fun getTopTags(): Result<List<Tag>>
    suspend fun getRatingDistribution(applicationId: String): Result<List<RatingBucket>>
    suspend fun toggleWishlist(applicationId: String, kind: String = "wishlist"): Result<Boolean>
    fun wishlistIds(kind: String): Flow<Set<String>>
    suspend fun refreshWishlist(kind: String)
    suspend fun getWishlist(kind: String): Result<List<WishlistItem>>
    suspend fun getNotifications(): Result<List<AppNotification>>
    suspend fun markNotificationRead(id: String): Result<Unit>
    suspend fun markAllNotificationsRead(): Result<Unit>
    suspend fun recordDownload(applicationId: String, versionId: String?): Result<Unit>
    suspend fun recordSearch(query: String): Result<Unit>
}

interface ReviewRepository {
    suspend fun getReviews(
        applicationId: String,
        sort: String = "helpful",
        limit: Int = 20,
        offset: Int = 0,
    ): Result<List<Review>>

    suspend fun getMyReviews(): Result<List<Review>>
    suspend fun submitReview(applicationId: String, rating: Int, title: String, body: String): Result<Unit>
    suspend fun deleteReview(reviewId: String): Result<Unit>
    suspend fun voteReview(reviewId: String, helpful: Boolean): Result<Unit>
    suspend fun reportReview(reviewId: String, reason: String, details: String?): Result<Unit>
    suspend fun replyToReview(reviewId: String, reply: String): Result<Unit>
}

interface DeveloperRepository {
    suspend fun getMyDeveloper(): Result<Developer?>
    suspend fun getDeveloper(id: String): Result<Developer>
    suspend fun getDeveloperApplications(developerId: String): Result<List<Application>>
    suspend fun registerDeveloper(
        name: String,
        slug: String,
        description: String,
        website: String?,
        githubUsername: String,
        githubProfileUrl: String,
        avatarUrl: String?,
    ): Result<Developer>

    suspend fun updateDeveloper(
        id: String,
        name: String,
        description: String,
        website: String?,
        githubUsername: String,
        githubProfileUrl: String,
        avatarUrl: String?,
    ): Result<Developer>

    suspend fun getPublishingJobs(developerId: String): Result<List<PublishingJob>>
    suspend fun submitApplication(request: PublishRequest): Result<PublishResult>
    suspend fun syncRelease(applicationId: String): Result<PublishResult>
    suspend fun updateListing(applicationId: String, shortDescription: String, description: String, categorySlug: String): Result<Unit>
}

interface DownloadsRepository {
    val downloads: Flow<List<DownloadRecord>>
    val activeCount: Flow<Int>
    suspend fun enqueue(app: Application, assetUrl: String, sha256: String, sizeBytes: Long, versionName: String): Result<String>
    fun cancel(recordId: String)
    fun pause(recordId: String)
    fun retry(recordId: String)
    fun remove(recordId: String)
    fun install(recordId: String): Result<Unit>
    fun openInstalled(packageName: String): Result<Unit>
    fun markInstalled(recordId: String)
    suspend fun installedPackages(packageNames: Set<String>): Set<String>
    suspend fun installedVersionCode(packageName: String): Long?
    fun downloadDirectory(): String
}

interface PreferencesRepository {
    val themeMode: Flow<String>
    val onboardingCompleted: Flow<Boolean>
    val recentlyViewedIds: Flow<List<String>>
    val localSearchHistory: Flow<List<String>>
    suspend fun setThemeMode(mode: String)
    suspend fun setOnboardingCompleted(completed: Boolean)
    suspend fun addRecentlyViewed(applicationId: String)
    suspend fun addSearchTerm(query: String)
    suspend fun clearSearchHistory()
    suspend fun clearRecentlyViewed()
}

class BackendNotConfiguredException :
    IllegalStateException("Elvett is not connected to Supabase yet. Set SUPABASE_URL and SUPABASE_ANON_KEY in local.properties, then rebuild.")
