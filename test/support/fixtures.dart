import 'package:meowpack/core/app_services.dart';
import 'package:meowpack/data/models/models.dart';
import 'package:meowpack/data/repositories/catalog_repository.dart';
import 'package:meowpack/data/repositories/review_repository.dart';
import 'package:meowpack/data/repositories/wishlist_store.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Loads the bundled typefaces so layout is measured with the fonts the app
/// actually ships, not the square test font.
Future<void> loadAppFonts() async {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final family in const ['Manrope', 'Newsreader']) {
    final loader = FontLoader(family)..addFont(rootBundle.load('assets/fonts/$family-Variable.ttf'));
    await loader.load();
  }
}

bool _servicesReady = false;

/// Boots the service locator once per test file, then swaps in test doubles.
Future<void> setUpTestServices({required FakeCatalog catalog, FakeReviews? reviews}) async {
  TestWidgetsFlutterBinding.ensureInitialized();
  // No Android engine answers the native channel in a widget test.
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
      .setMockMethodCallHandler(const MethodChannel('com.elvett.app/native'), (call) async => null);
  SharedPreferences.setMockInitialValues({});
  if (!_servicesReady) {
    await AppServices.init();
    _servicesReady = true;
  }
  AppServices.instance.useRepositories(catalog: catalog, reviews: reviews);
}

/// A payload shaped exactly like the one `application_payload` returns.
Map<String, dynamic> appPayload({
  required String id,
  required String name,
  String slug = 'app',
  String packageName = 'com.example.app',
  String categorySlug = 'weather',
  String categoryName = 'Weather',
  int categoryCount = 17,
  String appType = 'app',
  bool featured = false,
  bool editorPick = false,
  double demoRating = 4.6,
  int demoRatingCount = 86,
  int demoDownloads = 540,
  int demoFavourites = 120,
  double ratingAvg = 0,
  int ratingCount = 0,
  int downloadCount = 0,
  int favouriteCount = 0,
  String? featureGraphic,
}) {
  final features = [
    'Hourly forecasts with rain alerts',
    'Widgets for the home screen',
    'Offline maps for whole regions',
    'Free and open source under the MIT license',
  ];
  return {
    'id': id,
    'developer_id': 'dev-$id',
    'category_id': 'cat-$categorySlug',
    'name': name,
    'slug': slug,
    'package_name': packageName,
    'short_description': '$name in a sentence',
    'description':
        '$name is a $categoryName app for Android.\n\nIt keeps things simple and does them well.\n\nHighlights:\n• Hourly forecasts with rain alerts\n• Widgets for the home screen\n• Offline maps for whole regions',
    'app_type': appType,
    'icon_url': 'https://example.org/icons/$slug.png',
    'feature_graphic_url': featureGraphic ?? 'https://example.org/graphics/$slug.png',
    'privacy_policy_url': 'https://example.org/$slug/privacy',
    'website_url': 'https://example.org/$slug',
    'status': 'published',
    'version_name': '1.2.3',
    'version_code': 12,
    'min_sdk': 24,
    'target_sdk': 34,
    'supported_architectures': ['arm64-v8a', 'armeabi-v7a'],
    'permissions': ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE'],
    'download_size': 12800000,
    'sha256': 'a' * 64,
    'release_notes': 'Faster forecasts\nFixed a crash on tablets',
    'release_date': '2026-10-01T10:00:00Z',
    'last_updated_at': '2026-10-01T10:00:00Z',
    'published_at': '2024-03-02T10:00:00Z',
    'github_repo_full_name': 'example/$slug',
    'github_release_url': 'https://github.com/example/$slug/releases/tag/v1.2.3',
    'github_release_id': 12345,
    'github_tag': 'v1.2.3',
    'rating_avg': ratingAvg,
    'rating_count': ratingCount,
    'download_count': downloadCount,
    'is_featured': featured,
    'is_editor_pick': editorPick,
    'is_free': true,
    'features': features,
    'tags': ['open-source', 'weather'],
    'tag_names': ['Open source', 'Weather'],
    'demo_downloads': demoDownloads,
    'demo_favourites': demoFavourites,
    'demo_rating': demoRating,
    'demo_rating_count': demoRatingCount,
    'is_demo_listing': true,
    'listing_meta': {'source': 'github-catalogue', 'stats_source': 'demo-seed'},
    'favourite_count': demoFavourites + favouriteCount,
    'developer': {
      'id': 'dev-$id',
      'user_id': null,
      'name': 'Dev of $name',
      'slug': 'dev-$slug',
      'avatar_url': 'https://avatars.githubusercontent.com/u/1?v=4',
      'description': 'Open-source developer building $name and a few other tools.',
      'website': 'https://example.org/dev',
      'github_username': 'dev_${slug.replaceAll('-', '_')}',
      'github_profile_url': 'https://github.com/dev_${slug.replaceAll('-', '_')}',
      'verified': false,
    },
    'category': {
      'id': 'cat-$categorySlug',
      'slug': categorySlug,
      'name': categoryName,
      'app_type': appType,
      'app_count': categoryCount,
      'sort_order': 10,
    },
    'screenshots': <String>[],
  };
}

/// A review in the shape [`get_application_reviews`] returns.
Map<String, dynamic> reviewPayload({
  required String id,
  required String applicationId,
  required int rating,
  required bool demo,
  bool verified = false,
  String body = 'Does what it says, and the layout is easy on the eyes.',
}) {
  return {
    'id': id,
    'application_id': applicationId,
    'user_id': demo ? null : 'user-1',
    'rating': rating,
    'title': demo ? 'Solid' : null,
    'body': body,
    'helpful_count': 5,
    'not_helpful_count': 1,
    'verified_install': verified,
    'developer_reply': null,
    'developer_reply_at': null,
    'created_at': '2026-11-02T10:00:00Z',
    'updated_at': '2026-11-02T10:00:00Z',
    'author': {
      'id': demo ? null : 'user-1',
      'display_name': demo ? 'maya_r' : 'Real User',
      'avatar_url': demo ? 'https://api.dicebear.com/9.x/notionists/png?seed=maya_r' : null,
    },
    'my_vote': null,
    'is_demo': demo,
  };
}

/// A catalogue with a handful of categories and listings, just like the storefront.
List<Application> sampleApps() {
  const categories = [
    ('weather', 'Weather', 'app', 17),
    ('tools', 'Tools', 'app', 40),
    ('puzzle', 'Puzzle', 'game', 14),
    ('photography', 'Photography', 'app', 26),
  ];
  final apps = <Application>[];
  // Enough listings that every home section still has items after the page has
  // claimed the rows above it, as in the real catalogue.
  for (var index = 0; index < 96; index += 1) {
    final (slug, name, type, count) = categories[index % categories.length];
    apps.add(Application.fromJson(appPayload(
      id: 'app-${index.toString().padLeft(2, '0')}',
      name: '$name App ${index + 1}',
      slug: '$slug-app-${index + 1}',
      packageName: 'com.example.$slug${index + 1}',
      categorySlug: slug,
      categoryName: name,
      categoryCount: count,
      appType: type,
      featured: index < 6,
      editorPick: index.isEven,
      demoRating: 4.0 + (index % 10) * 0.1,
      demoRatingCount: 40 + index * 7,
      demoDownloads: 300 + index * 45,
      demoFavourites: 70 + index * 4,
      // The first app carries a GitHub repository cover, like most of the catalogue.
      featureGraphic: index == 0 ? 'https://opengraph.githubassets.com/1/example/$slug' : null,
    )));
  }
  return apps;
}

List<AppCategory> sampleCategories() => [
      for (final (slug, name, type, count) in const [
        ('weather', 'Weather', 'app', 17),
        ('tools', 'Tools', 'app', 40),
        ('puzzle', 'Puzzle', 'game', 14),
        ('photography', 'Photography', 'app', 26),
      ])
        AppCategory(
          id: 'cat-$slug',
          slug: slug,
          name: name,
          appType: type,
          description: 'Listings in $name',
          appCount: count,
          sortOrder: 10,
        ),
    ];

/// A catalogue repository backed by fixture lists instead of Supabase.
class FakeCatalog extends CatalogRepository {
  FakeCatalog({required this.apps, required this.categories, this.related = const []}) : super(null, WishlistStore());

  final List<Application> apps;
  final List<AppCategory> categories;
  final List<Application> related;

  /// Sections behave like the real RPC: each one filters or orders differently.
  @override
  Future<List<Application>> discover({
    String? type,
    String section = 'recommended',
    String? category,
    int limit = 12,
    int offset = 0,
  }) async {
    final matching = apps.where((app) => type == null || type.isEmpty || app.appType == type);
    List<Application> pool;
    switch (section) {
      case 'featured':
        pool = matching.where((app) => app.featured).toList();
      case 'editors_pick':
        pool = matching.where((app) => app.isEditorPick).toList();
      case 'most_downloaded' || 'trending':
        pool = [...matching]..sort((a, b) => b.displayDownloads.compareTo(a.displayDownloads));
      case 'popular':
        pool = [...matching]..sort((a, b) => b.displayRatingCount.compareTo(a.displayRatingCount));
      case 'top_rated':
        pool = [...matching]..sort((a, b) => b.displayRating.compareTo(a.displayRating));
      case 'recently_updated':
        pool = [...matching].reversed.toList();
      case 'recommended':
        final list = [...matching];
        pool = [...list.where((app) => app.isEditorPick), ...list.where((app) => !app.isEditorPick)];
      default:
        // Fixture ids run newest first.
        pool = [...matching];
    }
    return pool.skip(offset).take(limit).toList();
  }

  @override
  Future<List<AppCategory>> fetchCategories({String? appType}) async =>
      categories.where((category) => appType == null || category.appType == appType).toList();

  @override
  Future<Application?> fetchApplication(String id) async {
    final matches = apps.where((app) => app.id == id || app.slug == id).toList();
    return matches.isEmpty ? null : matches.first;
  }

  @override
  Future<List<Screenshot>> fetchScreenshots(String applicationId) async => const [];

  @override
  Future<List<ApplicationVersion>> fetchVersions(String applicationId) async => [
        ApplicationVersion(
          id: 'version-$applicationId',
          applicationId: applicationId,
          versionName: '1.2.3',
          versionCode: 12,
          releaseNotes: 'Faster forecasts\nFixed a crash on tablets',
          releaseDate: DateTime.utc(2026, 10, 1),
          minSdk: 24,
          downloadSize: 12800000,
          sha256: 'a' * 64,
          downloadUrl: 'https://example.org/app/release.apk',
          isCurrent: true,
        ),
      ];

  @override
  Future<List<Application>> fetchRelated(Application app, {int limit = 8}) async => related.take(limit).toList();

  @override
  Future<List<Application>> searchApplications(String query, {SearchFilters? filters, int limit = 24}) async {
    final term = query.trim().toLowerCase();
    final matches = apps.where((app) {
      if (filters?.type != null && filters!.type!.isNotEmpty && app.appType != filters.type) return false;
      if (term.isEmpty) return true;
      return app.name.toLowerCase().contains(term) ||
          app.tagNames.any((tag) => tag.toLowerCase().contains(term)) ||
          app.categoryName.toLowerCase().contains(term);
    });
    return matches.take(limit).toList();
  }

  @override
  Future<void> recordDownload(String applicationId, String? versionId) async {}
}

/// A review source backed by fixtures.
class FakeReviews extends ReviewRepository {
  FakeReviews(this.byApplication) : super(null);

  final Map<String, List<Review>> byApplication;

  @override
  Future<List<Review>> fetchReviews(String applicationId, {String sort = 'helpful', int limit = 15}) async =>
      (byApplication[applicationId] ?? const []).take(limit).toList();
}
