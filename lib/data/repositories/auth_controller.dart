import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart' hide AuthState;

import '../models/models.dart';

class AuthController extends ChangeNotifier {
  AuthController(this._client) {
    final client = _client;
    if (client == null) {
      _state = AuthState.signedOut;
      return;
    }
    client.auth.onAuthStateChange.listen((data) async {
      final event = data.event;
      final session = data.session ?? client.auth.currentSession;
      if (event == AuthChangeEvent.signedOut || session == null) {
        _state = AuthState.signedOut;
        notifyListeners();
        return;
      }
      await _refreshProfile(session.user.id, session.user.email);
    });
    final session = client.auth.currentSession;
    if (session == null) {
      _state = AuthState.signedOut;
    } else {
      _refreshProfile(session.user.id, session.user.email);
    }
  }

  final SupabaseClient? _client;
  AuthState _state = AuthState.loading;
  AuthState get state => _state;

  bool get isConfigured => _client != null;
  bool get isSignedIn => _state.isSignedIn;

  String? get userId => _state.userId;
  String? get email => _state.email;
  Profile? get profile => _state.profile;

  SupabaseClient? get client => _client;

  Future<void> _refreshProfile(String userId, String? email) async {
    final client = _client;
    if (client == null) return;
    try {
      final row = await client.from('profiles').select().eq('id', userId).maybeSingle();
      final profile = row == null ? null : Profile.fromJson(Map<String, dynamic>.from(row));
      _state = AuthState.signedIn(userId, email, profile);
      notifyListeners();
    } catch (error) {
      _state = AuthState.errorState(_friendly(error));
      notifyListeners();
    }
  }

  Future<String?> signIn({required String email, required String password}) async {
    final client = _client;
    if (client == null) return 'Authentication is not configured.';
    try {
      await client.auth.signInWithPassword(email: email.trim(), password: password);
      return null;
    } catch (error) {
      return _friendly(error);
    }
  }

  Future<String?> signUp({
    required String email,
    required String password,
    required String displayName,
  }) async {
    final client = _client;
    if (client == null) return 'Authentication is not configured.';
    try {
      final response = await client.auth.signUp(
        email: email.trim(),
        password: password,
        data: {'display_name': displayName.trim()},
      );
      final user = response.user;
      if (user != null && response.session != null) {
        await client.from('profiles').upsert({
          'id': user.id,
          'display_name': displayName.trim(),
        });
        await _refreshProfile(user.id, user.email);
      }
      return null;
    } catch (error) {
      return _friendly(error);
    }
  }

  Future<void> signOut() async {
    await _client?.auth.signOut();
    _state = AuthState.signedOut;
    notifyListeners();
  }

  Future<String?> updateProfile({
    required String displayName,
    String? bio,
    String? avatarUrl,
  }) async {
    final client = _client;
    final userId = _state.userId;
    if (client == null || userId == null) return 'Sign in first.';
    try {
      await client.from('profiles').update({
        'display_name': displayName.trim(),
        'bio': bio?.trim(),
        'avatar_url': avatarUrl?.trim(),
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      }).eq('id', userId);
      await _refreshProfile(userId, _state.email);
      return null;
    } catch (error) {
      return _friendly(error);
    }
  }

  Future<void> refresh() async {
    final session = _client?.auth.currentSession;
    if (session != null) await _refreshProfile(session.user.id, session.user.email);
  }

  String _friendly(Object error) {
    final text = error.toString().toLowerCase();
    if (text.contains('invalid login') || text.contains('invalid_credentials')) {
      return 'That email and password do not match.';
    }
    if (text.contains('email not confirmed')) return 'Confirm your email first, then sign in.';
    if (text.contains('already registered') || text.contains('user already')) {
      return 'An account already uses this email.';
    }
    if (text.contains('password')) return 'Use a password with at least 6 characters.';
    if (text.contains('rate limit')) return 'Too many attempts. Wait a minute and try again.';
    if (text.contains('network') || text.contains('socket')) {
      return 'Network error. Check your connection.';
    }
    return 'Something went wrong. Please try again.';
  }
}
