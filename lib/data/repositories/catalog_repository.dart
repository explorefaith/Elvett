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

  Future<List<Application>> fetchAllApplications({String? type, int limit = 20}) =>
      discover(type: type, section: 'recommended', limit: limit);

  Future<List<Application>> fetchFeatured({String? type, int limit = 4}) =>
      discover(type: type, section: 'featured', limit: limit);

  Future<List<Application>> fetchTrending({String? type, int limit = 12}) =>
      discover(type: type, section: 'trending', limit: limit);

  Future<List<AppCategory>> fetchCategories({String? appType}) async {
    final client = _client;
    if (client == null) return [];
    try {
      var query = client.from('categories').select();
      if (appType != null && appType.isNotEmpty) {
        query = query.eq('app_type', appType);
      }
      final rows = await query.order('sort_order', ascending: true).limit(100);
      return rows.map((r) => AppCategory.fromJson(Map<String, dynamic>.from(r))).toList();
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
      final row = await client
          .from('applications')
          .select('*, developer:developers(*), category:categories(*)')
          .eq('id', id)
          .eq('status', 'published')
          .maybeSingle();
      if (row == null) return null;
      return Application.fromJson(Map<String, dynamic>.from(row));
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
