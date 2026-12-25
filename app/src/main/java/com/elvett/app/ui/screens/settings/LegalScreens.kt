package com.elvett.app.ui.screens.settings

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.elvett.app.BuildConfig
import com.elvett.app.ui.components.ElvettMark
import com.elvett.app.ui.components.ElvettTopBar
import com.elvett.app.ui.components.ElvettWordmark
import com.elvett.app.ui.components.HorizontalRule

private data class PolicySection(val title: String, val body: String)

private val policySections = listOf(
    PolicySection(
        "Who we are",
        "Elvett is an Android application marketplace. Listings are built from public GitHub Releases, and account features use Supabase Auth, Supabase PostgreSQL and Supabase Edge Functions.",
    ),
    PolicySection(
        "What we store",
        "Account data: your email address, display name, optional username, bio, avatar URL and Supabase user ID. Activity data: wishlist and saved items, reviews, ratings, helpfulness votes, reports, notifications, and a search history for signed-in searches.",
    ),
    PolicySection(
        "Downloads and analytics",
        "Elvett does not include a third-party analytics or advertising SDK. Download events are linked to your account only when you are signed in, so the same account is counted at most once per version. Guests can download without an account, and those downloads are not counted.",
    ),
    PolicySection(
        "Local data",
        "Theme choice, onboarding status, recent searches, recently viewed applications, download records and downloaded APK files stay on your device in app-controlled storage. You can clear local search history and recently viewed items in Settings. Clearing app data removes the rest.",
    ),
    PolicySection(
        "Public content",
        "Your display name, avatar, username and reviews are visible to other people. Developer profiles, published listings and developer replies are public. Do not put private information in a review or profile.",
    ),
    PolicySection(
        "Security",
        "Row Level Security protects every user-accessible table. Reviews, votes and download counts are validated on the server. GitHub tokens, webhook secrets and Supabase service-role keys stay in Edge Functions and never ship in the Android app.",
    ),
    PolicySection(
        "Your choices",
        "You can edit your profile, edit or delete reviews, remove wishlist and saved items, and sign out at any time. To request account deletion or a copy of your account data, contact the Elvett operator through the support address published with this app.",
    ),
    PolicySection(
        "Third parties",
        "Authentication and data hosting are provided by Supabase. Release files and metadata are provided by GitHub. Opening a developer website or privacy policy leaves Elvett and is governed by that developer's policy.",
    ),
)

@Composable
fun PrivacyPolicyScreen(onBack: () -> Unit) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = { ElvettTopBar(title = "Privacy policy", onBack = onBack) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
        ) {
            Text("Elvett privacy policy", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground)
            Spacer(Modifier.height(4.dp))
            Text("Version 1.0 · Applies to the Elvett Android application", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(18.dp))
            policySections.forEach { section ->
                Text(section.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(5.dp))
                Text(section.body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(18.dp))
            }
            HorizontalRule()
            Spacer(Modifier.height(14.dp))
            Text(
                "Developers publish their own privacy policy URL with each application. Elvett checks that the URL is present before publishing, but the developer remains responsible for its content.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(36.dp))
        }
    }
}

@Composable
fun AboutElvettScreen(onBack: () -> Unit, onOpenPrivacy: () -> Unit) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = { ElvettTopBar(title = "About Elvett", onBack = onBack) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(22.dp))
            Surface(shape = RoundedCornerShape(30.dp), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline), modifier = Modifier.size(124.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    ElvettMark(modifier = Modifier.size(74.dp), tint = MaterialTheme.colorScheme.onSurface, accent = MaterialTheme.colorScheme.secondary)
                }
            }
            Spacer(Modifier.height(18.dp))
            ElvettWordmark(showMark = false, textSize = 38, tint = MaterialTheme.colorScheme.onBackground)
            Spacer(Modifier.height(6.dp))
            Text("A considered place for Android.", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
            Text("Version ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(28.dp))

            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
            ) {
                Column(Modifier.padding(18.dp)) {
                    Text("What Elvett stands for", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(10.dp))
                    listOf(
                        "Discovery should feel calm, not noisy.",
                        "Every listing should come from a real, inspectable release.",
                        "Checks should happen automatically, without a manual gatekeeper.",
                        "Downloads should be verifiable and installs should always need your consent.",
                        "Reviews should be useful, and manipulation should be hard.",
                    ).forEach { line ->
                        Row(Modifier.padding(vertical = 5.dp)) {
                            Text("—", color = MaterialTheme.colorScheme.secondary, style = MaterialTheme.typography.bodyMedium)
                            Spacer(Modifier.width(10.dp))
                            Text(line, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))

            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
            ) {
                Column(Modifier.padding(18.dp)) {
                    Text("How publishing works", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Developers sign in, create a profile with their GitHub username, then submit a GitHub Release URL. A Supabase Edge Function confirms repository ownership, reads release metadata from the GitHub REST API, downloads the APK, extracts its manifest and launcher icon, computes SHA-256, checks for duplicates and rate limits, and publishes automatically when every check passes. A scheduled sync and webhook watch for newer releases, verify the new APK, update the listing, and notify people who saved the app. Ratings and reviews are preserved.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Spacer(Modifier.height(16.dp))

            Surface(
                onClick = onOpenPrivacy,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)),
            ) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Privacy policy", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                        Text("Read how Elvett handles your data", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Spacer(Modifier.height(24.dp))
            Text(
                "Typeface: Manrope, licensed under the SIL Open Font License 1.1.\nBrand mark and interface: original Elvett artwork drawn in vector paths and Compose Canvas.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                lineHeight = 18.sp,
                fontWeight = FontWeight.Normal,
            )
            Spacer(Modifier.height(36.dp))
        }
    }
}
