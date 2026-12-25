package com.elvett.app.data.repository

import com.elvett.app.data.model.AppNotification
import com.elvett.app.data.model.Application
import com.elvett.app.data.model.ApplicationVersion
import com.elvett.app.data.model.Category
import com.elvett.app.data.model.DiscoverParams
import com.elvett.app.data.model.RatingBucket
import com.elvett.app.data.model.Screenshot
import com.elvett.app.data.model.SearchFilters
import com.elvett.app.data.model.SearchIntent
import com.elvett.app.data.model.SearchParams
import com.elvett.app.data.model.Tag
import com.elvett.app.data.model.WishlistItem
import com.elvett.app.data.remote.Backend
import com.elvett.app.domain.repository.CatalogRepository
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.postgrest.rpc
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.time.temporal.ChronoUnit
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class CatalogRepositoryImpl @Inject constructor(
    private val supabase: SupabaseClient,
) : CatalogRepository {

    private val wishlistCache = MutableStateFlow<Map<String, Set<String>>>(emptyMap())

    override suspend fun discover(
        type: String?,
        section: String,
        category: String?,
        limit: Int,
        offset: Int,
    ): Result<List<Application>> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "discover_applications",
            DiscoverParams(type = type, section = section, category = category, limit = limit, offset = offset),
        ).decodeList<Application>()
    }

    override suspend fun search(
        query: String,
        filters: SearchFilters,
        limit: Int,
        offset: Int,
    ): Result<List<Application>> = runCatching {
        Backend.requireConfigured()
        val now = Instant.now()
        val params = SearchParams(
            query = query.trim(),
            type = filters.type,
            category = filters.categorySlug,
            minRating = filters.minRating?.toDouble(),
            minDownloads = filters.minDownloads,
            updatedAfter = filters.updatedWithinDays?.let { now.minus(it.toLong(), ChronoUnit.DAYS).toString() },
            publishedAfter = filters.publishedWithinDays?.let { now.minus(it.toLong(), ChronoUnit.DAYS).toString() },
            freeOnly = filters.freeOnly.takeIf { it },
            minSdk = filters.minSdk,
            architecture = filters.architecture,
            limit = limit,
            offset = offset,
        )
        supabase.postgrest.rpc("search_applications", params).decodeList<Application>()
    }

    override suspend fun searchIntent(query: String): Result<SearchIntent?> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "search_intent",
            buildJsonObject { put("p_query", query.trim()) },
        ).decodeList<SearchIntent>().firstOrNull()
    }

    override suspend fun getApplication(id: String): Result<Application> = runCatching {
        Backend.requireConfigured()
        supabase.from("applications").select(
            Columns.raw("*, developer:developers(*), category:categories(*)"),
        ) {
            filter {
                eq("id", id)
                eq("status", "published")
            }
        }.decodeSingle<Application>()
    }

    override suspend fun getVersions(applicationId: String): Result<List<ApplicationVersion>> = runCatching {
        Backend.requireConfigured()
        supabase.from("application_versions").select {
            filter { eq("application_id", applicationId) }
            order("version_code", Order.DESCENDING)
            limit(50)
        }.decodeList<ApplicationVersion>()
    }

    override suspend fun getScreenshots(applicationId: String): Result<List<Screenshot>> = runCatching {
        Backend.requireConfigured()
        supabase.from("screenshots").select {
            filter { eq("application_id", applicationId) }
            order("sort_order", Order.ASCENDING)
        }.decodeList<Screenshot>()
    }

    override suspend fun getRelated(application: Application, limit: Int): Result<List<Application>> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "discover_applications",
            DiscoverParams(
                type = application.appType,
                section = "related",
                category = application.category?.slug,
                limit = limit + 1,
                offset = 0,
            ),
        ).decodeList<Application>().filterNot { it.id == application.id }.take(limit)
    }

    override suspend fun getCategories(appType: String?): Result<List<Category>> = runCatching {
        Backend.requireConfigured()
        supabase.from("categories").select {
            if (appType != null) filter { eq("app_type", appType) }
            order("sort_order", Order.ASCENDING)
            limit(100)
        }.decodeList<Category>()
    }

    override suspend fun getTopTags(): Result<List<Tag>> = runCatching {
        Backend.requireConfigured()
        supabase.from("tags").select {
            order("name", Order.ASCENDING)
            limit(40)
        }.decodeList<Tag>()
    }

    override suspend fun getRatingDistribution(applicationId: String): Result<List<RatingBucket>> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "get_rating_distribution",
            buildJsonObject { put("p_application_id", applicationId) },
        ).decodeList<RatingBucket>()
    }

    override suspend fun toggleWishlist(applicationId: String, kind: String): Result<Boolean> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id
            ?: throw IllegalStateException("Sign in to save applications.")
        val exists = wishlistCache.value[kind].orEmpty().contains(applicationId)
        if (exists) {
            supabase.from("wishlists").delete {
                filter {
                    eq("user_id", userId)
                    eq("application_id", applicationId)
                    eq("kind", kind)
                }
            }
        } else {
            supabase.from("wishlists").insert(
                WishlistItem(userId = userId, applicationId = applicationId, kind = kind),
            )
        }
        refreshWishlist(kind)
        !exists
    }

    override fun wishlistIds(kind: String): Flow<Set<String>> =
        wishlistCache.map { it[kind].orEmpty() }

    override suspend fun refreshWishlist(kind: String) {
        if (!Backend.isConfigured) return
        val userId = supabase.auth.currentUserOrNull()?.id ?: run {
            wishlistCache.value = wishlistCache.value + (kind to emptySet())
            return
        }
        val ids = runCatching {
            supabase.from("wishlists").select(Columns.list("application_id")) {
                filter {
                    eq("user_id", userId)
                    eq("kind", kind)
                }
                limit(500)
            }.decodeList<WishlistItem>().map { it.applicationId }.toSet()
        }.getOrDefault(emptySet())
        wishlistCache.value = wishlistCache.value + (kind to ids)
    }

    override suspend fun getWishlist(kind: String): Result<List<WishlistItem>> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id
            ?: throw IllegalStateException("Sign in to see your saved applications.")
        val appColumns = "applications(*, developer:developers(*), category:categories(*))"
        supabase.from("wishlists").select(
            Columns.raw("*, application:$appColumns"),
        ) {
            filter {
                eq("user_id", userId)
                eq("kind", kind)
            }
            order("created_at", Order.DESCENDING)
            limit(200)
        }.decodeList<WishlistItem>()
    }

    override suspend fun getNotifications(): Result<List<AppNotification>> = runCatching {
        Backend.requireConfigured()
        supabase.from("notifications").select {
            order("created_at", Order.DESCENDING)
            limit(100)
        }.decodeList<AppNotification>()
    }

    override suspend fun markNotificationRead(id: String): Result<Unit> = runCatching {
        Backend.requireConfigured()
        supabase.from("notifications").update({
            set("read_at", Instant.now().toString())
        }) {
            filter { eq("id", id) }
        }
    }

    override suspend fun markAllNotificationsRead(): Result<Unit> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id ?: error("Sign in first.")
        supabase.from("notifications").update({
            set("read_at", Instant.now().toString())
        }) {
            filter {
                eq("user_id", userId)
                exact("read_at", null)
            }
        }
    }

    override suspend fun recordDownload(applicationId: String, versionId: String?): Result<Unit> = runCatching {
        Backend.requireConfigured()
        if (supabase.auth.currentUserOrNull() == null) return@runCatching
        supabase.postgrest.rpc(
            "record_download",
            buildJsonObject {
                put("p_application_id", applicationId)
                if (versionId != null) put("p_version_id", versionId)
            },
        )
    }

    override suspend fun recordSearch(query: String): Result<Unit> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id ?: return@runCatching
        val clean = query.trim().take(120)
        if (clean.length < 2) return@runCatching
        supabase.from("search_history").insert(
            buildJsonObject {
                put("user_id", userId)
                put("query", clean)
            },
        )
    }
}
