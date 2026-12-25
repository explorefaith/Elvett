package com.elvett.app.ui.navigation

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.elvett.app.ui.components.LiquidGlassDock
import com.elvett.app.ui.screens.auth.AuthScreen
import com.elvett.app.ui.screens.details.DetailsScreen
import com.elvett.app.ui.screens.downloads.DownloadHistoryScreen
import com.elvett.app.ui.screens.downloads.DownloadManagerScreen
import com.elvett.app.ui.screens.home.HomeScreen
import com.elvett.app.ui.screens.profile.EditProfileScreen
import com.elvett.app.ui.screens.profile.ProfileScreen
import com.elvett.app.ui.screens.search.SearchScreen
import com.elvett.app.ui.screens.settings.AboutElvettScreen
import com.elvett.app.ui.screens.settings.PrivacyPolicyScreen
import com.elvett.app.ui.screens.settings.SettingsScreen

@Composable
fun ElvettNavHost(navController: NavHostController = rememberNavController()) {
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val selectedTab = ElvettDestination.entries.firstOrNull { it.route == currentRoute }

    Box(Modifier.fillMaxSize()) {
        NavHost(
            navController = navController,
            startDestination = ElvettDestination.Games.route,
            modifier = Modifier.fillMaxSize(),
        ) {
            topLevelDestination(ElvettDestination.Games) {
                HomeScreen(
                    appType = "game",
                    onOpenApp = { navController.navigate(Routes.app(it)) },
                    onOpenDownloads = { navController.navigate(Routes.DOWNLOADS) },
                    onOpenNotifications = { navController.navigateTopLevel(ElvettDestination.You) },
                    onExplore = { navController.navigateTopLevel(ElvettDestination.Search) },
                )
            }
            topLevelDestination(ElvettDestination.Apps) {
                HomeScreen(
                    appType = "app",
                    onOpenApp = { navController.navigate(Routes.app(it)) },
                    onOpenDownloads = { navController.navigate(Routes.DOWNLOADS) },
                    onOpenNotifications = { navController.navigateTopLevel(ElvettDestination.You) },
                    onExplore = { navController.navigateTopLevel(ElvettDestination.Search) },
                )
            }
            topLevelDestination(ElvettDestination.Search) {
                SearchScreen(
                    onClose = { navController.navigateTopLevel(ElvettDestination.Games) },
                    onOpenApp = { navController.navigate(Routes.app(it)) },
                    onOpenDownloads = { navController.navigate(Routes.DOWNLOADS) },
                )
            }
            topLevelDestination(ElvettDestination.You) {
                ProfileScreen(
                    onSignIn = { navController.navigate(Routes.auth("you")) },
                    onEditProfile = { navController.navigate(Routes.EDIT_PROFILE) },
                    onOpenWishlist = {},
                    onOpenDownloads = { navController.navigate(Routes.DOWNLOADS) },
                    onOpenNotifications = {},
                    onOpenMyReviews = {},
                    onOpenRecentlyViewed = {},
                    onOpenDeveloperPortal = {},
                    onOpenDeveloperRegister = {},
                    onOpenSettings = { navController.navigate(Routes.SETTINGS) },
                    onOpenPrivacy = { navController.navigate(Routes.PRIVACY) },
                    onOpenAbout = { navController.navigate(Routes.ABOUT) },
                )
            }

            composable(Routes.APP_DETAILS, arguments = listOf(navArgument("appId") { type = NavType.StringType })) {
                DetailsScreen(
                    onBack = { navController.popBackStack() },
                    onOpenApp = { navController.navigate(Routes.app(it)) },
                    onOpenDeveloper = {},
                    onOpenReviews = { navController.navigate(Routes.reviews(it)) },
                    onOpenDownloads = { navController.navigate(Routes.DOWNLOADS) },
                )
            }
            composable(Routes.DOWNLOADS) {
                DownloadManagerScreen(
                    onBack = { navController.popBackStack() },
                    onOpenHistory = { navController.navigate(Routes.DOWNLOAD_HISTORY) },
                    onOpenApp = { navController.navigate(Routes.app(it)) },
                )
            }
            composable(Routes.DOWNLOAD_HISTORY) {
                DownloadHistoryScreen(
                    onBack = { navController.popBackStack() },
                    onOpenApp = { navController.navigate(Routes.app(it)) },
                )
            }
            composable(Routes.AUTH, arguments = listOf(navArgument("redirect") { type = NavType.StringType })) {
                AuthScreen(
                    onBack = { navController.popBackStack() },
                    onDone = { navController.popBackStack() },
                )
            }
            composable(Routes.EDIT_PROFILE) {
                EditProfileScreen(onBack = { navController.popBackStack() })
            }
            composable(Routes.SETTINGS) {
                SettingsScreen(
                    onBack = { navController.popBackStack() },
                    onOpenPrivacy = { navController.navigate(Routes.PRIVACY) },
                    onOpenAbout = { navController.navigate(Routes.ABOUT) },
                )
            }
            composable(Routes.PRIVACY) {
                PrivacyPolicyScreen(onBack = { navController.popBackStack() })
            }
            composable(Routes.ABOUT) {
                AboutElvettScreen(
                    onBack = { navController.popBackStack() },
                    onOpenPrivacy = { navController.navigate(Routes.PRIVACY) },
                )
            }
        }

        LiquidGlassDock(
            selected = selectedTab,
            visible = selectedTab != null,
            onSelect = { navController.navigateTopLevel(it) },
            modifier = Modifier.align(Alignment.BottomCenter),
        )
    }
}

private fun NavGraphBuilder.topLevelDestination(
    destination: ElvettDestination,
    content: @Composable () -> Unit,
) {
    composable(destination.route) { content() }
}

private fun NavHostController.navigateTopLevel(destination: ElvettDestination) {
    navigate(destination.route) {
        popUpTo(graph.findStartDestination().id) {
            saveState = true
        }
        launchSingleTop = true
        restoreState = true
    }
}
