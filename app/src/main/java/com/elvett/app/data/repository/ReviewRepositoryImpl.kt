package com.elvett.app.data.repository

import com.elvett.app.data.model.Review
import com.elvett.app.data.remote.Backend
import com.elvett.app.domain.repository.ReviewRepository
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.postgrest.rpc
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ReviewRepositoryImpl @Inject constructor(
    private val supabase: SupabaseClient,
) : ReviewRepository {

    override suspend fun getReviews(
        applicationId: String,
        sort: String,
        limit: Int,
        offset: Int,
    ): Result<List<Review>> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "get_application_reviews",
            buildJsonObject {
                put("p_application_id", applicationId)
                put("p_sort", sort)
                put("p_limit", limit)
                put("p_offset", offset)
            },
        ).decodeList<Review>()
    }

    override suspend fun getMyReviews(): Result<List<Review>> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id ?: error("Sign in to see your reviews.")
        supabase.from("reviews").select(
            Columns.raw("*, application:applications(*, developer:developers(*), category:categories(*))"),
        ) {
            filter { eq("user_id", userId) }
            order("created_at", Order.DESCENDING)
            limit(100)
        }.decodeList<Review>()
    }

    override suspend fun submitReview(
        applicationId: String,
        rating: Int,
        title: String,
        body: String,
    ): Result<Unit> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "submit_review",
            buildJsonObject {
                put("p_application_id", applicationId)
                put("p_rating", rating)
                put("p_title", title.trim())
                put("p_body", body.trim())
            },
        )
        Unit
    }.mapReviewError()

    override suspend fun deleteReview(reviewId: String): Result<Unit> = runCatching {
        Backend.requireConfigured()
        supabase.from("reviews").delete {
            filter { eq("id", reviewId) }
        }
        Unit
    }

    override suspend fun voteReview(reviewId: String, helpful: Boolean): Result<Unit> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "vote_review",
            buildJsonObject {
                put("p_review_id", reviewId)
                put("p_helpful", helpful)
            },
        )
        Unit
    }

    override suspend fun reportReview(reviewId: String, reason: String, details: String?): Result<Unit> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id ?: error("Sign in to report a review.")
        supabase.from("reports").insert(
            buildJsonObject {
                put("reporter_id", userId)
                put("review_id", reviewId)
                put("reason", reason)
                if (!details.isNullOrBlank()) put("details", details.trim())
            },
        )
        Unit
    }

    override suspend fun replyToReview(reviewId: String, reply: String): Result<Unit> = runCatching {
        Backend.requireConfigured()
        supabase.postgrest.rpc(
            "developer_reply_to_review",
            buildJsonObject {
                put("p_review_id", reviewId)
                put("p_reply", reply.trim())
            },
        )
        Unit
    }

    private fun Result<Unit>.mapReviewError(): Result<Unit> = recoverCatching { error ->
        val raw = error.message.orEmpty()
        when {
            raw.contains("one review", true) || raw.contains("duplicate key", true) ->
                IllegalArgumentException("You already reviewed this application. Edit your review instead.")
            raw.contains("own application", true) ->
                IllegalArgumentException("You cannot review your own application.")
            raw.contains("rate limit", true) ->
                IllegalArgumentException("You are reviewing too quickly. Try again later.")
            raw.contains("rating", true) && raw.contains("check", true) ->
                IllegalArgumentException("Choose a rating from 1 to 5 stars.")
            else -> error
        }
    }
}
