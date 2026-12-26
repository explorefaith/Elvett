import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/models.dart';

class DeveloperRepository {
  DeveloperRepository(this._client);
  final SupabaseClient? _client;

  Future<Developer?> fetchBySlug(String slug) async {
    final client = _client;
    if (client == null || slug.isEmpty) return null;
    try {
      final row = await client.from('developers').select().eq('slug', slug).maybeSingle();
      if (row == null) return null;
      return Developer.fromJson(Map<String, dynamic>.from(row));
    } catch (_) {
      return null;
    }
  }

  Future<Developer?> fetchCurrent() async {
    final client = _client;
    if (client == null) return null;
    try {
      final userId = client.auth.currentUser?.id;
      if (userId == null) return null;
      final row = await client.from('developers').select().eq('user_id', userId).maybeSingle();
      if (row == null) return null;
      return Developer.fromJson(Map<String, dynamic>.from(row));
    } catch (_) {
      return null;
    }
  }

  Future<String?> upsertDeveloper({
    required String name,
    required String slug,
    required String description,
    required String githubUsername,
    required String githubProfileUrl,
    String? website,
    String? avatarUrl,
  }) async {
    final client = _client;
    final userId = client?.auth.currentUser?.id;
    if (client == null) return 'Developer studio is not configured.';
    if (userId == null) return 'Sign in first.';
    try {
      await client.from('developers').upsert({
        'user_id': userId,
        'name': name,
        'slug': slug,
        'description': description,
        'website': website,
        'github_username': githubUsername,
        'github_profile_url': githubProfileUrl,
        'avatar_url': avatarUrl,
      }, onConflict: 'user_id');
      return null;
    } catch (_) {
      return 'Could not save developer profile.';
    }
  }
}
