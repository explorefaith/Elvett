package com.elvett.app.di

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore
import com.elvett.app.data.local.PreferencesRepositoryImpl
import com.elvett.app.data.repository.AuthRepositoryImpl
import com.elvett.app.data.repository.CatalogRepositoryImpl
import com.elvett.app.data.repository.DeveloperRepositoryImpl
import com.elvett.app.data.repository.DownloadsRepositoryImpl
import com.elvett.app.data.repository.ReviewRepositoryImpl
import com.elvett.app.domain.repository.AuthRepository
import com.elvett.app.domain.repository.CatalogRepository
import com.elvett.app.domain.repository.DeveloperRepository
import com.elvett.app.domain.repository.DownloadsRepository
import com.elvett.app.domain.repository.PreferencesRepository
import com.elvett.app.domain.repository.ReviewRepository
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.jan.supabase.SupabaseClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import javax.inject.Qualifier
import javax.inject.Singleton

private val Context.elvettDataStore: DataStore<Preferences> by preferencesDataStore(name = "elvett_preferences")

@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class ApplicationScope

@Module
@InstallIn(SingletonComponent::class)
object AppModule {
    @Provides
    @Singleton
    fun provideSupabaseClient(): SupabaseClient = com.elvett.app.data.remote.Backend.supabase

    @Provides
    @Singleton
    fun provideDataStore(@ApplicationContext context: Context): DataStore<Preferences> = context.elvettDataStore

    @Provides
    @Singleton
    @ApplicationScope
    fun provideApplicationScope(): CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
}

@Module
@InstallIn(SingletonComponent::class)
abstract class RepositoryModule {
    @Binds
    @Singleton
    abstract fun bindAuthRepository(impl: AuthRepositoryImpl): AuthRepository

    @Binds
    @Singleton
    abstract fun bindCatalogRepository(impl: CatalogRepositoryImpl): CatalogRepository

    @Binds
    @Singleton
    abstract fun bindReviewRepository(impl: ReviewRepositoryImpl): ReviewRepository

    @Binds
    @Singleton
    abstract fun bindDeveloperRepository(impl: DeveloperRepositoryImpl): DeveloperRepository

    @Binds
    @Singleton
    abstract fun bindDownloadsRepository(impl: DownloadsRepositoryImpl): DownloadsRepository

    @Binds
    @Singleton
    abstract fun bindPreferencesRepository(impl: PreferencesRepositoryImpl): PreferencesRepository
}
