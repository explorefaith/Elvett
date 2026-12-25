package com.elvett.app.ui.navigation

enum class ElvettDestination(val route: String) {
    Games("games"),
    Apps("apps"),
    Search("search"),
    You("you"),
}

object Routes {
    const val SPLASH = "splash"
    const val ONBOARDING = "onboarding"
    const val AUTH = "auth/{redirect}"
    const val SEARCH = "search?type={type}"
    const val APP_DETAILS = "app/{appId}"
    const val DEVELOPER_PROFILE = "developer/{developerId}"
    const val DEVELOPER_REGISTER = "developer-register"
    const val DEVELOPER_PORTAL = "developer-portal"
    const val LISTING_EDIT = "developer/listing/{appId}"
    const val PUBLISH = "publish"
    const val SUBMISSION = "submission/{jobId}"
    const val DOWNLOADS = "downloads"
    const val DOWNLOAD_HISTORY = "downloads/history"
    const val REVIEWS = "reviews/{appId}"
    const val WISHLIST = "wishlist/{kind}"
    const val NOTIFICATIONS = "notifications"
    const val SETTINGS = "settings"
    const val EDIT_PROFILE = "profile/edit"
    const val MY_REVIEWS = "my-reviews"
    const val RECENTLY_VIEWED = "recently-viewed"
    const val PRIVACY = "privacy"
    const val ABOUT = "about"
    const val OFFLINE = "offline"

    fun auth(redirect: String = "you") = "auth/$redirect"
    fun search(type: String? = null) = if (type.isNullOrBlank()) "search" else "search?type=$type"
    fun app(id: String) = "app/$id"
    fun developer(id: String) = "developer/$id"
    fun listingEdit(id: String) = "developer/listing/$id"
    fun submission(jobId: String) = "submission/$jobId"
    fun reviews(appId: String) = "reviews/$appId"
    fun wishlist(kind: String) = "wishlist/$kind"
}
