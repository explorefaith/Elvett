package com.elvett.app.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.elvett.app.data.model.DownloadRecord
import com.elvett.app.data.remote.Backend
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

private val Context.downloadDataStore: DataStore<Preferences> by preferencesDataStore(name = "elvett_downloads")

@Singleton
class DownloadStore @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val key = stringPreferencesKey("download_records_json")

    val records: Flow<List<DownloadRecord>> = context.downloadDataStore.data
        .catch { if (it is IOException) emit(emptyPreferences()) else throw it }
        .map { prefs -> decode(prefs[key]) }

    suspend fun get(id: String): DownloadRecord? = records.first().firstOrNull { it.id == id }

    suspend fun upsert(record: DownloadRecord) {
        context.downloadDataStore.edit { prefs ->
            val current = decode(prefs[key]).filterNot { it.id == record.id }
            val updated = (current + record).sortedByDescending { it.updatedAt }
            prefs[key] = Backend.json.encodeToString(updated)
        }
    }

    suspend fun update(id: String, transform: (DownloadRecord) -> DownloadRecord) {
        context.downloadDataStore.edit { prefs ->
            val current = decode(prefs[key])
            val updated = current.map { if (it.id == id) transform(it).copy(updatedAt = System.currentTimeMillis()) else it }
            prefs[key] = Backend.json.encodeToString(updated)
        }
    }

    suspend fun remove(id: String) {
        context.downloadDataStore.edit { prefs ->
            prefs[key] = Backend.json.encodeToString(decode(prefs[key]).filterNot { it.id == id })
        }
    }

    private fun decode(raw: String?): List<DownloadRecord> {
        if (raw.isNullOrBlank()) return emptyList()
        return runCatching { Backend.json.decodeFromString<List<DownloadRecord>>(raw) }.getOrDefault(emptyList())
    }
}
