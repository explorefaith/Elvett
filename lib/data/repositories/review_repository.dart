import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/models.dart';

class ReviewRepository {
  ReviewRepository(this._client);
  final SupabaseClient? _client;

  Future<List<Review>> fetchReviews(
    String applicationId, {
    String sort = 'helpful',
    int limit = 15,
  }) async {
    final client = _client;
    if (client == null) return [];
    try {
      final rows = await client.rpc('get_application_reviews', params: {
        'p_application_id': applicationId,
        'p_sort': sort,
        'p_limit': limit,
        'p_offset': 0,
      });
      if (rows is! List) return [];
      return rows.map((r) => Review.fromJson(asMap(r))).toList();
    } catch (_) {
      return [];
    }
  }

  Future<String?> submitReview({
    required String applicationId,
    required int rating,
    String? title,
    required String body,
  }) async {
    final client = _client;
    final userId = client?.auth.currentUser?.id;
    if (client == null) return 'Reviews are not configured.';
    if (userId == null) return 'Sign in to review an application.';
    try {
      await client.rpc('submit_review', params: {
        'p_application_id': applicationId,
        'p_rating': rating,
        'p_title': (title ?? '').trim(),
        'p_body': body.trim(),
      });
      return null;
    } catch (error) {
      final raw = error.toString().toLowerCase();
      if (raw.contains('own application')) return 'You cannot review your own application.';
      if (raw.contains('one review') || raw.contains('duplicate')) {
        return 'You already reviewed this application.';
      }
      if (raw.contains('sign in')) return 'Sign in to review an application.';
      if (raw.contains('body')) return 'Review must be at least 5 characters.';
      return 'Could not submit your review. Try again.';
    }
  }

  Future<String?> voteReview(String reviewId, {required bool helpful}) async {
    final client = _client;
    if (client == null) return 'Reviews are not configured.';
    if (client.auth.currentUser?.id == null) return 'Sign in to vote on reviews.';
    try {
      await client.rpc('vote_review', params: {
        'p_review_id': reviewId,
        'p_helpful': helpful,
      });
      return null;
    } catch (_) {
      return 'Could not record your vote.';
    }
  }

  Future<String?> deleteReview(String reviewId) async {
    final client = _client;
    if (client == null) return 'Reviews are not configured.';
    try {
      await client.from('reviews').delete().eq('id', reviewId);
      return null;
    } catch (_) {
      return 'Could not delete the review.';
    }
  }
}
