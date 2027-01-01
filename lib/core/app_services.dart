import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'app_config.dart';
import 'native_bridge.dart';
import '../data/repositories/app_auto_update_service.dart';
import '../data/repositories/auth_controller.dart';
import '../data/repositories/catalog_repository.dart';
import '../data/repositories/developer_repository.dart';
import '../data/repositories/download_controller.dart';
import '../data/repositories/notifications_controller.dart';
import '../data/repositories/preferences_repository.dart';
import '../data/repositories/review_repository.dart';
import '../data/repositories/system_notification_service.dart';
import '../data/repositories/update_controller.dart';
import '../data/repositories/wishlist_store.dart';

class AppServices {
  AppServices._({
    required this.wishlistStore,
    required this.prefs,
    required this.client,
    required this.nativeBridge,
    required this.preferences,
    required this.auth,
    required this.catalog,
    required this.reviews,
    required this.developer,
    required this.downloads,
    required this.updates,
    required this.autoUpdates,
    required this.systemNotifications,
    required this.notifications,
  });

  static late final AppServices instance;

  static Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();

    SupabaseClient? client;
    if (AppConfig.isConfigured) {
      await Supabase.initialize(url: AppConfig.supabaseUrl, anonKey: AppConfig.supabaseAnonKey);
      client = Supabase.instance.client;
    }

    final nativeBridge = NativeBridge();
    final preferences = PreferencesRepository(prefs);
    await preferences.load();

    final auth = AuthController(client);
    final wishlistStore = WishlistStore();
    final catalog = CatalogRepository(client, wishlistStore);
    final reviews = ReviewRepository(client);
    final developer = DeveloperRepository(client);
    final downloads = DownloadController(nativeBridge, prefs);
    await downloads.load();
    final updates = UpdateController(prefs: prefs, native: nativeBridge, downloads: downloads);
    final autoUpdates = AppAutoUpdateService(
      native: nativeBridge,
      catalog: catalog,
      downloads: downloads,
      prefs: prefs,
    );
    final systemNotifications = SystemNotificationService(
      native: nativeBridge,
      catalog: catalog,
      prefs: prefs,
    );

    final notifications = NotificationsController(client, auth);
    auth.addListener(() {
      if (auth.isSignedIn) {
        catalog.refreshWishlist('saved');
        catalog.refreshWishlist('wishlist');
      } else {
        wishlistStore.clear();
      }
    });

    instance = AppServices._(
      prefs: prefs,
      client: client,
      nativeBridge: nativeBridge,
      preferences: preferences,
      auth: auth,
      catalog: catalog,
      wishlistStore: wishlistStore,
      reviews: reviews,
      developer: developer,
      downloads: downloads,
      updates: updates,
      autoUpdates: autoUpdates,
      systemNotifications: systemNotifications,
      notifications: notifications,
    );

    systemNotifications.start();
    downloads.startQueued();
    notifications.handleAuthChange();
    if (auth.isSignedIn) {
      await catalog.refreshWishlist('saved');
      await catalog.refreshWishlist('wishlist');
    }
  }

  final SharedPreferences prefs;
  final SupabaseClient? client;
  final NativeBridge nativeBridge;
  final PreferencesRepository preferences;
  final AuthController auth;
  final WishlistStore wishlistStore;
  final DeveloperRepository developer;
  final DownloadController downloads;
  final UpdateController updates;
  final AppAutoUpdateService autoUpdates;
  final SystemNotificationService systemNotifications;
  final NotificationsController notifications;

  /// The catalogue and review sources. Mutable only so widget tests can swap
  /// in fixtures; nothing in the app reassigns them.
  CatalogRepository catalog;
  ReviewRepository reviews;

  @visibleForTesting
  void useRepositories({CatalogRepository? catalog, ReviewRepository? reviews}) {
    this.catalog = catalog ?? this.catalog;
    this.reviews = reviews ?? this.reviews;
  }
}
