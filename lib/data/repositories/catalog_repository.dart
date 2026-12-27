import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/models.dart';
import 'wishlist_store.dart';

class CatalogRepository extends ChangeNotifier {
  CatalogRepository(this._client, this._wishlistStore);

  final SupabaseClient? _client;
  final WishlistStore _wishlistStore;

  bool get isConfigured => _client != null;

  Future<List<Application>> discover({
    String? type,
    String section = 'recommended',
    String? category,
    int limit = 12,
    int offset = 0,
  }) async {
    final client = _client;
    if (client == null) return [];
    try {
      final rows = await client.rpc('discover_applications', params: {
        'p_type': (type == null || type.isEmpty) ? null : type,
        'p_section': section,
        'p_category': (category == null || category.isEmpty) ? null : category,
        'p_limit': limit,
        'p_offset': offset,
      });
      if (rows is! List) return [];
      return rows.map((r) => Application.fromJson(asMap(r))).toList();
    } catch (_) {
      return [];
    }
  }

  /// The home page sections, in the order the screen shows them.
  static const sections = <String>[
    'featured', // Editor's front page: hand-picked, newest first
    'trending', // Recently updated and already popular
    'editors_pick', // Chosen for quality
    'popular', // Most rated
    'recommended', // Tailored to the categories the user already likes
    'new', // Newest listings
    'most_downloaded', // By downloads
    'recently_updated', // Latest releases, regardless of popularity
  ];

  /// Listings for one section, with anything already shown above it removed so
  /// the home page does not repeat the same apps in every row.
  Future<List<Application>> fetchSection(
    String section, {
    String? type,
    String? category,
    int limit = 12,
    Set<String> exclude = const {},
  }) async {
    final rows = await discover(
      type: type,
      section: section,
      category: category,
      limit: limit + exclude.length,
    );
    return rows.where((app) => !exclude.contains(app.id)).take(limit).toList();
  }

  Future<List<Application>> fetchAllApplications({String? type, int limit = 20}) =>
      discover(type: type, section: 'recommended', limit: limit);

  Future<List<Application>> fetchFeatured({String? type, int limit = 4}) =>
      discover(type: type, section: 'featured', limit: limit);

  Future<List<Application>> fetchTrending({String? type, int limit = 12}) =>
      discover(type: type, section: 'trending', limit: limit);

  /// Categories with the number of published listings in each.
  Future<List<AppCategory>> fetchCategories({String? appType}) async {
    final client = _client;
    if (client == null) return [];
    try {
      final rows = await client.rpc('marketplace_categories', params: {
        'p_type': (appType == null || appType.isEmpty) ? null : appType,
      });
      if (rows is! List) return [];
      return rows.map((r) => AppCategory.fromJson(asMap(r))).where((c) => c.appCount > 0).toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<Application>> searchApplications(
    String query, {
    SearchFilters? filters,
    int limit = 24,
  }) async {
    final client = _client;
    if (client == null) return [];
    try {
      final params = <String, dynamic>{
        'p_query': query.trim(),
        ...?filters?.toRpcParams(),
        'p_limit': limit,
        'p_offset': 0,
      };
      final rows = await client.rpc('search_applications', params: params);
      if (rows is! List) return [];
      return rows.map((r) => Application.fromJson(asMap(r))).toList();
    } catch (_) {
      return [];
    }
  }

  Future<Application?> fetchApplication(String id) async {
    final client = _client;
    if (client == null || id.isEmpty) return null;
    try {
      // The RPC returns the same shape as the feeds: tags, tag names,
      // favourite count and the separately stored sample statistics.
      final row = await client.rpc('get_application', params: {'p_id': id});
      if (row is! Map) return null;
      return Application.fromJson(asMap(row));
    } catch (_) {
      return null;
    }
  }

  Future<List<Application>> fetchRelated(Application app, {int limit = 8}) async {
    final rows = await discover(
      type: app.appType,
      section: 'related',
      category: app.categorySlug.isEmpty ? null : app.categorySlug,
      limit: limit + 1,
    );
    return rows.where((item) => item.id != app.id).take(limit).toList();
  }

  Future<List<Tag>> fetchTopTags() async {
    final client = _client;
    if (client == null) return [];
    try {
      final rows = await client.from('tags').select().order('name', ascending: true).limit(40);
      return rows.map((r) => Tag.fromJson(Map<String, dynamic>.from(r))).toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<Screenshot>> fetchScreenshots(String applicationId) async {
    final client = _client;
    if (client == null) return [];
    try {
      final rows = await client
          .from('screenshots')
          .select()
          .eq('application_id', applicationId)
          .order('sort_order', ascending: true);
      return rows.map((r) => Screenshot.fromJson(Map<String, dynamic>.from(r))).toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<ApplicationVersion>> fetchVersions(String applicationId) async {
    final client = _client;
    if (client == null) return [];
    try {
      final rows = await client
          .from('application_versions')
          .select()
          .eq('application_id', applicationId)
          .order('version_code', ascending: false)
          .limit(50);
      return rows
          .map((r) => ApplicationVersion.fromJson(Map<String, dynamic>.from(r)))
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> recordDownload(String applicationId, String? versionId) async {
    final client = _client;
    if (client == null) return;
    try {
      await client.rpc('record_download', params: {
        'p_application_id': applicationId,
        'p_version_id': versionId,
      });
    } catch (_) {}
  }

  Set<String> wishlistIds(String kind) => _wishlistStore.ids(kind);

  bool isInWishlist(String kind, String applicationId) =>
      _wishlistStore.contains(kind, applicationId);

  Future<bool> toggleWishlist(Application app, {String kind = 'saved'}) async {
    final client = _client;
    final userId = client?.auth.currentUser?.id;
    if (client == null || userId == null) {
      throw StateError('Sign in to save applications.');
    }
    final exists = _wishlistStore.contains(kind, app.id);
    try {
      if (exists) {
        await client
            .from('wishlists')
            .delete()
            .eq('user_id', userId)
            .eq('application_id', app.id)
            .eq('kind', kind);
      } else {
        await client.from('wishlists').insert({
          'user_id': userId,
          'application_id': app.id,
          'kind': kind,
        });
      }
    } catch (_) {
      throw StateError('Could not update your saved apps. Try again.');
    }
    await refreshWishlist(kind);
    return !exists;
  }

  Future<void> refreshWishlist(String kind) async {
    final client = _client;
    if (client == null) return;
    final userId = client.auth.currentUser?.id;
    if (userId == null) {
      _wishlistStore.setIds(kind, const []);
      return;
    }
    try {
      final rows = await client
          .from('wishlists')
          .select('application_id')
          .eq('user_id', userId)
          .eq('kind', kind)
          .limit(500);
      final ids = rows.map((r) => r['application_id'].toString()).toList();
      _wishlistStore.setIds(kind, ids);
    } catch (_) {}
  }

  Future<List<Application>> fetchWishlist(String kind) async {
    final client = _client;
    final userId = client?.auth.currentUser?.id;
    if (client == null || userId == null) return [];
    try {
      final rows = await client
          .from('wishlists')
          .select('*, application:applications(*, developer:developers(*), category:categories(*))')
          .eq('user_id', userId)
          .eq('kind', kind)
          .order('created_at', ascending: false)
          .limit(100);
      final apps = <Application>[];
      for (final row in rows) {
        final appJson = row['application'];
        if (appJson is Map) {
          apps.add(Application.fromJson(asMap(appJson)));
        }
      }
      return apps;
    } catch (_) {
      return [];
    }
  }
}
