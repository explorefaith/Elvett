package com.elvett.app.ui.screens.startup

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.elvett.app.domain.repository.PreferencesRepository
import com.elvett.app.ui.components.ElvettMark
import com.elvett.app.ui.components.ElvettWordmark
import com.elvett.app.ui.components.PrimaryButton
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class StartupViewModel @Inject constructor(
    private val preferences: PreferencesRepository,
) : ViewModel() {
    suspend fun onboardingCompleted(): Boolean = preferences.onboardingCompleted.first()
    fun completeOnboarding() {
        viewModelScope.launch { preferences.setOnboardingCompleted(true) }
    }
}

@Composable
fun SplashScreen(
    onFinished: (showOnboarding: Boolean) -> Unit,
    viewModel: StartupViewModel = hiltViewModel(),
) {
    val scale = remember { Animatable(0.86f) }
    val alpha = remember { Animatable(0f) }

    LaunchedEffect(Unit) {
        launch { scale.animateTo(1f, tween(750, easing = FastOutSlowInEasing)) }
        launch { alpha.animateTo(1f, tween(600)) }
        delay(1250)
        onFinished(viewModel.onboardingCompleted())
    }

    Box(
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
    ) {
        Column(
            modifier = Modifier.align(Alignment.Center).alpha(alpha.value).scale(scale.value),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            ElvettMark(modifier = Modifier.size(96.dp), tint = MaterialTheme.colorScheme.onBackground, accent = MaterialTheme.colorScheme.secondary)
            Spacer(Modifier.height(22.dp))
            Text(
                text = "elvett",
                style = MaterialTheme.typography.displayMedium,
                color = MaterialTheme.colorScheme.onBackground,
                letterSpacing = (-1.8).sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(10.dp))
            Text(
                text = "A considered place for Android.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        Text(
            text = "CURATED · VERIFIED · OPEN",
            modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 34.dp),
            style = MaterialTheme.typography.labelSmall,
            letterSpacing = 1.8.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
        )
    }
}

private data class OnboardingPage(
    val title: String,
    val body: String,
    val icon: ImageVector,
    val eyebrow: String,
)

private val onboardingPages = listOf(
    OnboardingPage(
        eyebrow = "WELCOME",
        title = "A quieter app store.",
        body = "Elvett is a small, careful marketplace for Android. Warm surfaces, clear typography, and nothing that shouts for attention.",
        icon = Icons.Rounded.Explore,
    ),
    OnboardingPage(
        eyebrow = "DISCOVERY",
        title = "Chosen, not crowded.",
        body = "Browse games and apps by category, rating and momentum. Search understands names, developers, package IDs, keywords and tags.",
        icon = Icons.Rounded.Lock,
    ),
    OnboardingPage(
        eyebrow = "OPEN BY DESIGN",
        title = "Built on GitHub Releases.",
        body = "Developers publish from a GitHub Release URL. Elvett inspects the APK, checks its SHA-256, and publishes automatically when every check passes.",
        icon = Icons.Rounded.Code,
    ),
)

@Composable
fun OnboardingScreen(
    onDone: () -> Unit,
    onSignIn: () -> Unit,
    viewModel: StartupViewModel = hiltViewModel(),
) {
    val pagerState = rememberPagerState(pageCount = { onboardingPages.size })
    val scope = rememberCoroutineScope()
    val isLast = pagerState.currentPage == onboardingPages.lastIndex

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding(),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 22.dp, end = 12.dp, top = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ElvettWordmark(markSize = 24.dp, textSize = 20)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = {
                viewModel.completeOnboarding()
                onDone()
            }) {
                Text("Skip", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        HorizontalPager(
            state = pagerState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) { page ->
            val item = onboardingPages[page]
            Column(
                modifier = Modifier.fillMaxSize().padding(horizontal = 30.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                if (page == 0) {
                    Surface(shape = RoundedCornerShape(34.dp), color = MaterialTheme.colorScheme.surface, border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline), modifier = Modifier.size(190.dp)) {
                        Box(contentAlignment = Alignment.Center) {
                            ElvettMark(modifier = Modifier.size(112.dp), tint = MaterialTheme.colorScheme.onSurface, accent = MaterialTheme.colorScheme.secondary)
                        }
                    }
                } else {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.size(200.dp)) {
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.size(184.dp),
                        ) {}
                        Surface(
                            shape = RoundedCornerShape(28.dp),
                            color = MaterialTheme.colorScheme.surface,
                            border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            shadowElevation = 2.dp,
                            modifier = Modifier.size(116.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(item.icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurface, modifier = Modifier.size(48.dp))
                            }
                        }
                        if (page == 2) {
                            Surface(
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.align(Alignment.BottomEnd).padding(14.dp).size(42.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(24.dp))
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(38.dp))
                Text(item.eyebrow, style = MaterialTheme.typography.labelSmall, letterSpacing = 1.8.sp, color = MaterialTheme.colorScheme.secondary, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(12.dp))
                Text(item.title, style = MaterialTheme.typography.displaySmall, color = MaterialTheme.colorScheme.onBackground, textAlign = TextAlign.Center)
                Spacer(Modifier.height(14.dp))
                Text(item.body, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 28.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            repeat(onboardingPages.size) { index ->
                val selected = pagerState.currentPage == index
                Box(
                    modifier = Modifier
                        .padding(horizontal = 4.dp)
                        .size(width = if (selected) 26.dp else 7.dp, height = 7.dp)
                        .background(
                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                            shape = CircleShape,
                        ),
                )
            }
        }
        Spacer(Modifier.height(24.dp))
        PrimaryButton(
            text = if (isLast) "Begin exploring" else "Continue",
            onClick = {
                if (isLast) {
                    viewModel.completeOnboarding()
                    onDone()
                } else {
                    scope.launch { pagerState.animateScrollToPage(pagerState.currentPage + 1) }
                }
            },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp),
        )
        TextButton(
            onClick = {
                viewModel.completeOnboarding()
                onSignIn()
            },
            modifier = Modifier.align(Alignment.CenterHorizontally),
        ) {
            Text("I already have an account", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.navigationBarsPadding().height(8.dp))
    }
}
