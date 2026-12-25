package com.elvett.app.ui.navigation

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.elvett.app.ui.screens.details.DetailsScreen
import com.elvett.app.ui.screens.home.HomeScreen
import com.elvett.app.ui.screens.search.SearchScreen

@Composable
fun ElvettNavHost(navController: NavHostController = rememberNavController()) {
    NavHost(navController = navController, startDestination = "games") {
        composable(ElvettDestination.Games.route) {
            HomeScreen(appType = "game", onOpenApp = { navController.navigate(Routes.app(it)) }, onOpenDownloads = {}, onExplore = {})
        }
        composable(ElvettDestination.Apps.route) {
            HomeScreen(appType = "app", onOpenApp = { navController.navigate(Routes.app(it)) }, onOpenDownloads = {}, onExplore = {})
        }
        composable(ElvettDestination.Search.route) {
            SearchScreen(onClose = { navController.popBackStack() }, onOpenApp = { navController.navigate(Routes.app(it)) }, onOpenDownloads = {})
        }
        composable(Routes.APP_DETAILS, arguments = listOf(navArgument("appId") { type = NavType.StringType })) {
            DetailsScreen(onBack = { navController.popBackStack() }, onOpenApp = { navController.navigate(Routes.app(it)) }, onOpenDeveloper = {}, onOpenReviews = {}, onOpenDownloads = {})
        }
        composable(ElvettDestination.You.route) { Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("You") } }
    }
}
