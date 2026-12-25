package com.elvett.app.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.domain.repository.PreferencesRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import javax.inject.Inject

@HiltViewModel
class AppViewModel @Inject constructor(
    preferences: PreferencesRepository,
) : ViewModel() {
    val themeMode = preferences.themeMode.stateIn(viewModelScope, SharingStarted.Eagerly, "system")
}
