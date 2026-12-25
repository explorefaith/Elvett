package com.elvett.app.data.repository

import com.elvett.app.data.model.Application
import com.elvett.app.data.model.Developer
import com.elvett.app.data.model.PublishRequest
import com.elvett.app.data.model.PublishResult
import com.elvett.app.data.model.PublishingJob
import com.elvett.app.BuildConfig
import com.elvett.app.data.remote.Backend
import com.elvett.app.domain.repository.DeveloperRepository
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DeveloperRepositoryImpl @Inject constructor(
    private val supabase: SupabaseClient,
) : DeveloperRepository {

    override suspend fun getMyDeveloper(): Result<Developer?> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id ?: return@runCatching null
        supabase.from("developers").select {
            filter { eq("user_id", userId) }
        }.decodeSingleOrNull<Developer>()
    }

    override suspend fun getDeveloper(id: String): Result<Developer> = runCatching {
        Backend.requireConfigured()
        supabase.from("developers").select {
            filter { eq("id", id) }
        }.decodeSingle<Developer>()
    }

    override suspend fun getDeveloperApplications(developerId: String): Result<List<Application>> = runCatching {
        Backend.requireConfigured()
        supabase.from("applications").select(
            Columns.raw("*, developer:developers(*), category:categories(*)"),
        ) {
            filter { eq("developer_id", developerId) }
            order("updated_at", Order.DESCENDING)
            limit(100)
        }.decodeList<Application>()
    }

    override suspend fun registerDeveloper(
        name: String,
        slug: String,
        description: String,
        website: String?,
        githubUsername: String,
        githubProfileUrl: String,
        avatarUrl: String?,
    ): Result<Developer> = runCatching {
        Backend.requireConfigured()
        val userId = supabase.auth.currentUserOrNull()?.id
            ?: throw IllegalStateException("Sign in to register as a developer.")
        supabase.from("developers").insert(
            buildJsonObject {
                put("user_id", userId)
                put("name", name.trim())
                put("slug", slug.trim().lowercase())
                put("description", description.trim())
                if (!website.isNullOrBlank()) put("website", website.trim())
                put("github_username", githubUsername.trim())
                put("github_profile_url", githubProfileUrl.trim().ifBlank { "https://github.com/${githubUsername.trim()}" })
                if (!avatarUrl.isNullOrBlank()) put("avatar_url", avatarUrl.trim())
            },
        )
        supabase.from("developers").select {
            filter { eq("user_id", userId) }
        }.decodeSingle<Developer>()
    }.recoverCatching { error ->
        if (error.message.orEmpty().contains("duplicate key", true)) {
            throw IllegalArgumentException("That developer slug or GitHub username is already registered.")
        }
        throw error
    }

    override suspend fun updateDeveloper(
        id: String,
        name: String,
        description: String,
        website: String?,
        githubUsername: String,
        githubProfileUrl: String,
        avatarUrl: String?,
    ): Result<Developer> = runCatching {
        Backend.requireConfigured()
        supabase.from("developers").update({
            set("name", name.trim())
            set("description", description.trim())
            set("website", website?.trim()?.takeIf { it.isNotBlank() })
            set("github_username", githubUsername.trim())
            set("github_profile_url", githubProfileUrl.trim().ifBlank { "https://github.com/${githubUsername.trim()}" })
            set("avatar_url", avatarUrl?.trim()?.takeIf { it.isNotBlank() })
        }) {
            filter { eq("id", id) }
        }
        supabase.from("developers").select {
            filter { eq("id", id) }
        }.decodeSingle<Developer>()
    }.recoverCatching { error ->
        if (error.message.orEmpty().contains("duplicate key", true)) {
            throw IllegalArgumentException("That GitHub username is already linked to another developer.")
        }
        throw error
    }

    override suspend fun getPublishingJobs(developerId: String): Result<List<PublishingJob>> = runCatching {
        Backend.requireConfigured()
        supabase.from("publishing_jobs").select(
            Columns.raw("*, application:applications(*, developer:developers(*), category:categories(*))"),
        ) {
            filter { eq("developer_id", developerId) }
            order("created_at", Order.DESCENDING)
            limit(50)
        }.decodeList<PublishingJob>()
    }

    override suspend fun submitApplication(request: PublishRequest): Result<PublishResult> = runCatching {
        invokeFunction("publish-application", Backend.json.encodeToJsonElement(PublishRequest.serializer(), request))
    }

    override suspend fun syncRelease(applicationId: String): Result<PublishResult> = runCatching {
        invokeFunction(
            "sync-releases",
            buildJsonObject {
                put("application_id", applicationId)
                put("mode", "single")
            },
        )
    }

    override suspend fun updateListing(
        applicationId: String,
        shortDescription: String,
        description: String,
        categorySlug: String,
    ): Result<Unit> = runCatching {
        Backend.requireConfigured()
        val category = supabase.from("categories").select {
            filter { eq("slug", categorySlug) }
        }.decodeList<com.elvett.app.data.model.Category>().firstOrNull()
            ?: throw IllegalArgumentException("Choose a valid category.")
        supabase.from("applications").update({
            set("short_description", shortDescription.trim())
            set("description", description.trim())
            set("category_id", category.id)
        }) {
            filter { eq("id", applicationId) }
        }
        Unit
    }

    /**
     * Calls a Supabase Edge Function over HTTPS with the signed-in user's access token.
     * Service-role and GitHub secrets stay on the backend; the client only sends its public anon key and user JWT.
     */
    private suspend fun invokeFunction(name: String, body: JsonElement): PublishResult = withContext(Dispatchers.IO) {
        Backend.requireConfigured()
        val token = supabase.auth.currentSessionOrNull()?.accessToken
            ?: throw IllegalStateException("Sign in to use the publishing service.")
        val connection = (URL("${BuildConfig.SUPABASE_URL.trimEnd('/')}/functions/v1/$name").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 30_000
            readTimeout = 180_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("apikey", BuildConfig.SUPABASE_ANON_KEY)
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json")
        }
        try {
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val text = (if (code in 200..299) connection.inputStream else connection.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            val parsed = runCatching { Backend.json.decodeFromString(PublishResult.serializer(), text) }.getOrNull()
            if (code in 200..299) {
                return@withContext parsed ?: throw IllegalStateException("The publishing service returned an unexpected response.")
            }
            if (parsed != null) return@withContext parsed
            throw IllegalStateException(
                when (code) {
                    401, 403 -> "Your session is not allowed to publish. Sign in again."
                    404 -> "The publishing function is not deployed yet. Run supabase functions deploy."
                    429 -> "Too many publishing requests. Wait a few minutes and try again."
                    else -> "The publishing service returned an error ($code)."
                },
            )
        } catch (error: IOException) {
            throw IllegalStateException("Could not reach the publishing service. Check your connection and try again.")
        } finally {
            connection.disconnect()
        }
    }
}
