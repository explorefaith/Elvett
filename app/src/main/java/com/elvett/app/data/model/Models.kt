package com.elvett.app.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class Profile(
    val id: String,
    val username: String? = null,
    @SerialName("display_name") val displayName: String = "",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val bio: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
)

@Serializable
data class Developer(
    val id: String,
    @SerialName("user_id") val userId: String = "",
    val name: String = "",
    val slug: String = "",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val description: String? = null,
    val website: String? = null,
    @SerialName("github_username") val githubUsername: String? = null,
    @SerialName("github_profile_url") val githubProfileUrl: String? = null,
    val verified: Boolean = false,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
)

@Serializable
data class Category(
    val id: Long = 0,
    val slug: String = "",
    val name: String = "",
    @SerialName("app_type") val appType: String = "app",
    val description: String? = null,
    val icon: String? = null,
    val keywords: List<String> = emptyList(),
    @SerialName("sort_order") val sortOrder: Int = 0,
)

@Serializable
data class Tag(
    val id: Long = 0,
    val slug: String = "",
    val name: String = "",
)

@Serializable
data class Application(
    val id: String,
    @SerialName("developer_id") val developerId: String = "",
    @SerialName("category_id") val categoryId: Long = 0,
    val name: String = "",
    val slug: String = "",
    @SerialName("package_name") val packageName: String = "",
    @SerialName("short_description") val shortDescription: String = "",
    val description: String = "",
    @SerialName("featured_description") val featuredDescription: String? = null,
    @SerialName("app_type") val appType: String = "app",
    @SerialName("icon_url") val iconUrl: String? = null,
    @SerialName("feature_graphic_url") val featureGraphicUrl: String? = null,
    @SerialName("privacy_policy_url") val privacyPolicyUrl: String? = null,
    @SerialName("website_url") val websiteUrl: String? = null,
    val status: String = "published",
    @SerialName("version_name") val versionName: String = "",
    @SerialName("version_code") val versionCode: Long = 0,
    @SerialName("min_sdk") val minSdk: Int = 26,
    @SerialName("target_sdk") val targetSdk: Int? = null,
    @SerialName("supported_architectures") val supportedArchitectures: List<String> = emptyList(),
    val permissions: List<String> = emptyList(),
    @SerialName("download_size") val downloadSize: Long = 0,
    val sha256: String = "",
    @SerialName("release_notes") val releaseNotes: String? = null,
    @SerialName("release_date") val releaseDate: String? = null,
    @SerialName("last_updated_at") val lastUpdatedAt: String? = null,
    @SerialName("github_repo_full_name") val githubRepoFullName: String? = null,
    @SerialName("github_release_url") val githubReleaseUrl: String? = null,
    @SerialName("github_release_id") val githubReleaseId: Long? = null,
    @SerialName("github_tag") val githubTag: String? = null,
    @SerialName("rating_avg") val ratingAvg: Double = 0.0,
    @SerialName("rating_count") val ratingCount: Int = 0,
    @SerialName("download_count") val downloadCount: Long = 0,
    @SerialName("is_featured") val isFeatured: Boolean = false,
    @SerialName("is_editor_pick") val isEditorPick: Boolean = false,
    @SerialName("is_free") val isFree: Boolean = true,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
    @SerialName("published_at") val publishedAt: String? = null,
    val developer: Developer? = null,
    val category: Category? = null,
) {
    val developerName: String get() = developer?.name ?: "Independent developer"
    val categoryName: String get() = category?.name ?: if (appType == "game") "Games" else "Apps"
    val displayIcon: String? get() = iconUrl ?: featureGraphicUrl
    val isGame: Boolean get() = appType == "game"
}

@Serializable
data class ApplicationVersion(
    val id: String,
    @SerialName("application_id") val applicationId: String = "",
    @SerialName("version_name") val versionName: String = "",
    @SerialName("version_code") val versionCode: Long = 0,
    @SerialName("release_notes") val releaseNotes: String? = null,
    @SerialName("release_date") val releaseDate: String? = null,
    @SerialName("min_sdk") val minSdk: Int = 26,
    @SerialName("target_sdk") val targetSdk: Int? = null,
    val architectures: List<String> = emptyList(),
    val permissions: List<String> = emptyList(),
    @SerialName("download_size") val downloadSize: Long = 0,
    val sha256: String = "",
    @SerialName("github_release_url") val githubReleaseUrl: String? = null,
    @SerialName("github_tag") val githubTag: String? = null,
    @SerialName("apk_asset_name") val apkAssetName: String? = null,
    @SerialName("apk_download_url") val apkDownloadUrl: String? = null,
    @SerialName("is_current") val isCurrent: Boolean = false,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class Screenshot(
    val id: String,
    @SerialName("application_id") val applicationId: String = "",
    val url: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("alt_text") val altText: String? = null,
)

@Serializable
data class Review(
    val id: String,
    @SerialName("application_id") val applicationId: String = "",
    @SerialName("user_id") val userId: String = "",
    val rating: Int = 0,
    val title: String? = null,
    val body: String? = null,
    @SerialName("helpful_count") val helpfulCount: Int = 0,
    @SerialName("not_helpful_count") val notHelpfulCount: Int = 0,
    @SerialName("verified_install") val verifiedInstall: Boolean = false,
    @SerialName("developer_reply") val developerReply: String? = null,
    @SerialName("developer_reply_at") val developerReplyAt: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
    val author: Profile? = null,
    val application: Application? = null,
    @SerialName("my_vote") val myVote: Int? = null,
)

@Serializable
data class WishlistItem(
    @SerialName("user_id") val userId: String = "",
    @SerialName("application_id") val applicationId: String = "",
    val kind: String = "wishlist",
    @SerialName("created_at") val createdAt: String = "",
    val application: Application? = null,
)

@Serializable
data class AppNotification(
    val id: String,
    @SerialName("user_id") val userId: String = "",
    val title: String = "",
    val body: String = "",
    val type: String = "general",
    @SerialName("application_id") val applicationId: String? = null,
    @SerialName("read_at") val readAt: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class PublishingJob(
    val id: String,
    @SerialName("developer_id") val developerId: String = "",
    @SerialName("application_id") val applicationId: String? = null,
    @SerialName("user_id") val userId: String = "",
    @SerialName("release_url") val releaseUrl: String = "",
    val status: String = "queued",
    @SerialName("error_message") val errorMessage: String? = null,
    @SerialName("validation_details") val validationDetails: JsonObject? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
    @SerialName("completed_at") val completedAt: String? = null,
    val application: Application? = null,
)

@Serializable
data class GithubRepository(
    val id: String,
    @SerialName("developer_id") val developerId: String = "",
    @SerialName("application_id") val applicationId: String? = null,
    @SerialName("github_repo_id") val githubRepoId: Long? = null,
    @SerialName("full_name") val fullName: String = "",
    @SerialName("html_url") val htmlUrl: String? = null,
    @SerialName("owner_login") val ownerLogin: String = "",
    @SerialName("last_synced_at") val lastSyncedAt: String? = null,
)

@Serializable
data class GithubReleaseEvent(
    val id: String = "",
    @SerialName("repository_id") val repositoryId: String? = null,
    @SerialName("application_id") val applicationId: String? = null,
    @SerialName("release_id") val releaseId: Long? = null,
    @SerialName("tag_name") val tagName: String? = null,
    @SerialName("event_type") val eventType: String? = null,
    val status: String? = null,
    val error: String? = null,
    @SerialName("processed_at") val processedAt: String? = null,
)

@Serializable
data class RatingBucket(
    val stars: Int = 0,
    val count: Long = 0,
)

@Serializable
data class SearchIntent(
    @SerialName("category_slug") val categorySlug: String = "",
    @SerialName("category_name") val categoryName: String = "",
    val reason: String = "",
    @SerialName("related_terms") val relatedTerms: List<String> = emptyList(),
)

@Serializable
data class PublishRequest(
    @SerialName("release_url") val releaseUrl: String,
    val name: String,
    @SerialName("short_description") val shortDescription: String,
    val description: String,
    @SerialName("category_slug") val categorySlug: String,
    @SerialName("app_type") val appType: String,
    @SerialName("icon_url") val iconUrl: String? = null,
    @SerialName("screenshot_urls") val screenshotUrls: List<String> = emptyList(),
    @SerialName("privacy_policy_url") val privacyPolicyUrl: String,
    @SerialName("website_url") val websiteUrl: String? = null,
    val tags: List<String> = emptyList(),
    @SerialName("featured_description") val featuredDescription: String? = null,
)

@Serializable
data class PublishResult(
    val jobId: String? = null,
    val status: String = "failed",
    val applicationId: String? = null,
    val message: String = "",
    val errors: List<String> = emptyList(),
)

@Serializable
data class SearchParams(
    @SerialName("p_query") val query: String,
    @SerialName("p_type") val type: String? = null,
    @SerialName("p_category") val category: String? = null,
    @SerialName("p_min_rating") val minRating: Double? = null,
    @SerialName("p_min_downloads") val minDownloads: Long? = null,
    @SerialName("p_updated_after") val updatedAfter: String? = null,
    @SerialName("p_published_after") val publishedAfter: String? = null,
    @SerialName("p_free_only") val freeOnly: Boolean? = null,
    @SerialName("p_min_sdk") val minSdk: Int? = null,
    @SerialName("p_architecture") val architecture: String? = null,
    @SerialName("p_limit") val limit: Int = 24,
    @SerialName("p_offset") val offset: Int = 0,
)

@Serializable
data class DiscoverParams(
    @SerialName("p_type") val type: String? = null,
    @SerialName("p_section") val section: String = "recommended",
    @SerialName("p_category") val category: String? = null,
    @SerialName("p_limit") val limit: Int = 12,
    @SerialName("p_offset") val offset: Int = 0,
)

sealed interface AuthState {
    data object Loading : AuthState
    data object SignedOut : AuthState
    data class SignedIn(val userId: String, val email: String?, val profile: Profile?) : AuthState
}

data class SearchFilters(
    val type: String? = null,
    val categorySlug: String? = null,
    val minRating: Float? = null,
    val minDownloads: Long? = null,
    val updatedWithinDays: Int? = null,
    val publishedWithinDays: Int? = null,
    val freeOnly: Boolean = true,
    val minSdk: Int? = null,
    val architecture: String? = null,
) {
    val activeCount: Int
        get() = listOfNotNull(
            type, categorySlug, minRating, minDownloads, updatedWithinDays,
            publishedWithinDays, minSdk, architecture,
        ).size + if (!freeOnly) 1 else 0
}

data class DownloadRecord(
    val id: String,
    val applicationId: String,
    val appName: String,
    val iconUrl: String? = null,
    val packageName: String = "",
    val versionName: String = "",
    val versionCode: Long = 0,
    val assetUrl: String = "",
    val sha256: String = "",
    val sizeBytes: Long = 0,
    val localPath: String? = null,
    val status: String = "queued",
    val progress: Int = 0,
    val error: String? = null,
    val workId: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

object DownloadStatus {
    const val QUEUED = "queued"
    const val RUNNING = "running"
    const val PAUSED = "paused"
    const val COMPLETED = "completed"
    const val FAILED = "failed"
    const val CANCELED = "canceled"
    const val INSTALLED = "installed"
}
