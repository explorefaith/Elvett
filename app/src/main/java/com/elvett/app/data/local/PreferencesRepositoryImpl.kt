package com.elvett.app.data.local

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import com.elvett.app.domain.repository.PreferencesRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PreferencesRepositoryImpl @Inject constructor(
    private val dataStore: DataStore<Preferences>,
) : PreferencesRepository {

    private val json = Json { ignoreUnknownKeys = true }

    override val themeMode: Flow<String> = dataStore.safeData.map { it[THEME_MODE] ?: "system" }
    override val onboardingCompleted: Flow<Boolean> = dataStore.safeData.map { it[ONBOARDING_DONE] ?: false }
    override val recentlyViewedIds: Flow<List<String>> = dataStore.safeData.map { prefs ->
        prefs[RECENTLY_VIEWED]?.let { runCatching { json.decodeFromString<List<String>>(it) }.getOrDefault(emptyList()) }
            ?: emptyList()
    }
    override val localSearchHistory: Flow<List<String>> = dataStore.safeData.map { prefs ->
        prefs[SEARCH_HISTORY]?.let { runCatching { json.decodeFromString<List<String>>(it) }.getOrDefault(emptyList()) }
            ?: emptyList()
    }

    override suspend fun setThemeMode(mode: String) {
        dataStore.edit { it[THEME_MODE] = mode }
    }

    override suspend fun setOnboardingCompleted(completed: Boolean) {
        dataStore.edit { it[ONBOARDING_DONE] = completed }
    }

    override suspend fun addRecentlyViewed(applicationId: String) {
        dataStore.edit { prefs ->
            val current = prefs[RECENTLY_VIEWED]?.let {
                runCatching { json.decodeFromString<List<String>>(it) }.getOrDefault(emptyList())
            } ?: emptyList()
            val updated = (listOf(applicationId) + current.filterNot { it == applicationId }).take(20)
            prefs[RECENTLY_VIEWED] = json.encodeToString(updated)
        }
    }

    override suspend fun addSearchTerm(query: String) {
        val clean = query.trim().take(80)
        if (clean.length < 2) return
        dataStore.edit { prefs ->
            val current = prefs[SEARCH_HISTORY]?.let {
                runCatching { json.decodeFromString<List<String>>(it) }.getOrDefault(emptyList())
            } ?: emptyList()
            val updated = (listOf(clean) + current.filterNot { it.equals(clean, ignoreCase = true) }).take(12)
            prefs[SEARCH_HISTORY] = json.encodeToString(updated)
        }
    }

    override suspend fun clearSearchHistory() {
        dataStore.edit { it.remove(SEARCH_HISTORY) }
    }

    override suspend fun clearRecentlyViewed() {
        dataStore.edit { it.remove(RECENTLY_VIEWED) }
    }

    private val DataStore<Preferences>.safeData: Flow<Preferences>
        get() = data.catch { exception ->
            if (exception is IOException) emit(androidx.datastore.preferences.core.emptyPreferences())
            else throw exception
        }

    private companion object {
        val THEME_MODE = stringPreferencesKey("theme_mode")
        val ONBOARDING_DONE = booleanPreferencesKey("onboarding_completed")
        val RECENTLY_VIEWED = stringPreferencesKey("recently_viewed")
        val SEARCH_HISTORY = stringPreferencesKey("search_history")
        @Suppress("unused")
        val UNUSED = stringSetPreferencesKey("unused")
    }
}
