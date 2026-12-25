package com.elvett.app.ui.screens.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.RateReview
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.elvett.app.BuildConfig
import com.elvett.app.data.model.AuthState
import com.elvett.app.ui.components.ConfirmDialog
import com.elvett.app.ui.components.ElvettMark
import com.elvett.app.ui.components.ElvettWordmark
import com.elvett.app.ui.components.Pill
import com.elvett.app.ui.components.PrimaryButton
import com.elvett.app.ui.components.SecondaryButton
import com.elvett.app.ui.components.SectionHeader
import com.elvett.app.ui.components.VerifiedBadge
import com.elvett.app.ui.navigation.Routes

@Composable
fun ProfileScreen(
    onSignIn: () -> Unit,
    onEditProfile: () -> Unit,
    onOpenWishlist: (String) -> Unit,
    onOpenDownloads: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenMyReviews: () -> Unit,
    onOpenRecentlyViewed: () -> Unit,
    onOpenDeveloperPortal: () -> Unit,
    onOpenDeveloperRegister: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenPrivacy: () -> Unit,
    onOpenAbout: () -> Unit,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val auth by viewModel.authState.collectAsStateWithLifecycle()
    val extras by viewModel.extras.collectAsStateWithLifecycle()
    val themeMode by viewModel.themeMode.collectAsStateWithLifecycle()
    var confirmSignOut by remember { mutableStateOf(false) }
    val lifecycleOwner = LocalLifecycleOwner.current

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) viewModel.refresh() }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Scaffold(containerColor = MaterialTheme.colorScheme.background) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(bottom = 120.dp),
        ) {
            item(key = "header") {
                Column(Modifier.statusBarsPadding().padding(top = 10.dp)) {
                    Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        ElvettWordmark(markSize = 27.dp, textSize = 23)
                        Spacer(Modifier.weight(1f))
                        IconButton(onClick = onOpenSettings) {
                            Icon(Icons.Rounded.Settings, contentDescription = "Settings", tint = MaterialTheme.colorScheme.onBackground)
                        }
                    }
                    Spacer(Modifier.height(16.dp))
                    Text("You", modifier = Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.headlineLarge, color = MaterialTheme.colorScheme.onBackground)
                    Spacer(Modifier.height(14.dp))
                }
            }

            item(key = "identity") {
                Column(Modifier.padding(horizontal = 20.dp)) {
                    when (val state = auth) {
                        is AuthState.SignedIn -> {
                            val profile = state.profile
                            val name = profile?.displayName?.takeIf { it.isNotBlank() } ?: state.email?.substringBefore("@") ?: "Elvett member"
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(22.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.75f)),
                            ) {
                                Column(Modifier.padding(18.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Box(
                                            modifier = Modifier.size(64.dp).clip(RoundedCornerShape(19.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(name.take(1).uppercase(), style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            if (!profile?.avatarUrl.isNullOrBlank()) {
                                                AsyncImage(
                                                    model = ImageRequest.Builder(LocalContext.current).data(profile?.avatarUrl).crossfade(true).build(),
                                                    contentDescription = "Profile photo",
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize(),
                                                )
                                            }
                                        }
                                        Spacer(Modifier.width(14.dp))
                                        Column(Modifier.weight(1f)) {
                                            Text(name, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            profile?.username?.takeIf { it.isNotBlank() }?.let {
                                                Text("@$it", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.secondary, maxLines = 1)
                                            }
                                            state.email?.let {
                                                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                    }
                                    if (!profile?.bio.isNullOrBlank()) {
                                        Spacer(Modifier.height(12.dp))
                                        Text(profile?.bio.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    if (extras.developer != null) {
                                        Spacer(Modifier.height(10.dp))
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Pill("Developer · ${extras.developer?.name}", container = MaterialTheme.colorScheme.secondaryContainer, content = MaterialTheme.colorScheme.onSecondaryContainer)
                                            if (extras.developer?.verified == true) VerifiedBadge()
                                        }
                                    }
                                    Spacer(Modifier.height(14.dp))
                                    SecondaryButton(text = "Edit profile", onClick = onEditProfile, icon = Icons.Rounded.Edit, modifier = Modifier.fillMaxWidth())
                                }
                            }
                        }
                        AuthState.Loading -> {
                            Surface(
                                modifier = Modifier.fillMaxWidth().height(170.dp),
                                shape = RoundedCornerShape(22.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.75f)),
                            ) {}
                        }
                        AuthState.SignedOut -> {
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(22.dp),
                                color = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                            ) {
                                Column(Modifier.padding(20.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        ElvettMark(modifier = Modifier.size(34.dp), tint = MaterialTheme.colorScheme.onPrimary, accent = ThemeBronze())
                                        Spacer(Modifier.width(10.dp))
                                        Text("MAKE ELVETT YOURS", style = MaterialTheme.typography.labelSmall, letterSpacing = 1.4.sp, color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.7f))
                                    }
                                    Spacer(Modifier.height(14.dp))
                                    Text("Keep the good ones close.", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onPrimary)
                                    Spacer(Modifier.height(6.dp))
                                    Text(
                                        "Sign in to sync your wishlist, saved applications, reviews and notifications. You can keep browsing as a guest.",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.76f),
                                    )
                                    Spacer(Modifier.height(16.dp))
                                    Surface(
                                        onClick = onSignIn,
                                        shape = RoundedCornerShape(100),
                                        color = MaterialTheme.colorScheme.onPrimary,
                                        contentColor = MaterialTheme.colorScheme.primary,
                                    ) {
                                        Text("Sign in or create an account", modifier = Modifier.padding(horizontal = 18.dp, vertical = 10.dp), style = MaterialTheme.typography.labelLarge)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item(key = "library-head") {
                SectionHeader(title = "Your library", modifier = Modifier.padding(top = 26.dp, bottom = 8.dp))
            }
            item(key = "library") {
                Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    MenuRow(Icons.Rounded.FavoriteBorder, "Wishlist", "Games and apps you want to try", extras.wishlistCount.takeIf { auth is AuthState.SignedIn }, onClick = { onOpenWishlist("wishlist") })
                    MenuRow(Icons.Rounded.BookmarkBorder, "Saved applications", "A second shelf for later", extras.savedCount.takeIf { auth is AuthState.SignedIn }, onClick = { onOpenWishlist("saved") })
                    MenuRow(Icons.Rounded.Download, "Downloads", "Active downloads and install queue", extras.downloadCount.takeIf { it > 0 }, onClick = onOpenDownloads)
                    MenuRow(Icons.Rounded.Apps, "Installed applications", "Detected from apps installed on this device", extras.installedCount.takeIf { it > 0 }, onClick = onOpenDownloads)
                    MenuRow(Icons.Rounded.History, "Recently viewed", "Pick up where you left off", extras.recentCount.takeIf { it > 0 }, onClick = onOpenRecentlyViewed)
                    MenuRow(Icons.Rounded.RateReview, "My reviews", "Ratings and reviews you wrote", extras.myReviewsCount.takeIf { it > 0 }, onClick = onOpenMyReviews)
                }
            }

            item(key = "account-head") {
                SectionHeader(title = "Account", modifier = Modifier.padding(top = 24.dp, bottom = 8.dp))
            }
            item(key = "account") {
                Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (auth is AuthState.SignedIn) {
                        MenuRow(Icons.Rounded.Notifications, "Notifications", "Release updates and replies", onClick = onOpenNotifications)
                    }
                    if (auth is AuthState.SignedIn && extras.developer != null) {
                        MenuRow(Icons.Rounded.Code, "Developer portal", "Manage ${extras.developer?.name}", onClick = onOpenDeveloperPortal)
                    } else {
                        MenuRow(Icons.Rounded.Code, "Become a developer", "Publish from a GitHub Release URL", onClick = onOpenDeveloperRegister)
                    }
                    MenuRow(Icons.Rounded.Settings, "Settings", "Theme: ${themeMode.replaceFirstChar { it.uppercase() }} · privacy and account", onClick = onOpenSettings)
                    MenuRow(Icons.Rounded.PrivacyTip, "Privacy policy", "How Elvett handles your data", onClick = onOpenPrivacy)
                    MenuRow(Icons.Rounded.Info, "About Elvett", "Version ${BuildConfig.VERSION_NAME}", onClick = onOpenAbout)
                }
            }

            if (auth is AuthState.SignedIn) {
                item(key = "signout") {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 22.dp)) {
                        SecondaryButton(
                            text = "Sign out",
                            onClick = { confirmSignOut = true },
                            icon = Icons.Rounded.Logout,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
            item(key = "footer-space") { Spacer(Modifier.height(24.dp)) }
        }
    }

    if (confirmSignOut) {
        ConfirmDialog(
            title = "Sign out of Elvett?",
            text = "Your local downloads stay on this device. Reviews and saved items remain in your account for the next sign in.",
            confirmLabel = "Sign out",
            destructive = true,
            onConfirm = {
                confirmSignOut = false
                viewModel.signOut()
            },
            onDismiss = { confirmSignOut = false },
        )
    }
}

@Composable
private fun ThemeBronze() = MaterialTheme.colorScheme.secondary

@Composable
private fun MenuRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    badge: Int? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(vertical = 10.dp, horizontal = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(19.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onBackground)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (badge != null && badge > 0) {
            Surface(shape = RoundedCornerShape(100), color = MaterialTheme.colorScheme.secondaryContainer) {
                Text(badge.toString(), modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSecondaryContainer, fontWeight = FontWeight.SemiBold)
            }
            Spacer(Modifier.width(6.dp))
        }
        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f), modifier = Modifier.size(19.dp))
    }
}
