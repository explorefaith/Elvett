import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/models.dart';
import 'auth_controller.dart';

class NotificationsController extends ChangeNotifier {
  NotificationsController(this._client, this._auth) {
    _auth.addListener(handleAuthChange);
  }

  final SupabaseClient? _client;
  final AuthController _auth;
  RealtimeChannel? _channel;
  String? _userId;
  List<AppNotification> _notifications = const [];
  bool _loading = false;

  List<AppNotification> get notifications => _notifications;
  bool get loading => _loading;
  int get unreadCount => _notifications.where((n) => !n.isRead).length;

  void handleAuthChange() {
    final userId = _auth.userId;
    if (userId == _userId) return;
    _userId = userId;
    _unsubscribe();
    if (userId == null || _client == null) {
      _notifications = const [];
      notifyListeners();
      return;
    }
    refresh();
    _subscribe(userId);
  }

  Future<void> refresh() async {
    final client = _client;
    final userId = _userId;
    if (client == null || userId == null) return;
    _loading = true;
    notifyListeners();
    try {
      final rows = await client
          .from('notifications')
          .select()
          .eq('user_id', userId)
          .order('created_at', ascending: false)
          .limit(50);
      _notifications = rows
          .map((r) => AppNotification.fromJson(Map<String, dynamic>.from(r)))
          .toList();
    } catch (_) {}
    _loading = false;
    notifyListeners();
  }

  Future<void> markRead(String id) async {
    final client = _client;
    if (client == null) return;
    try {
      await client
          .from('notifications')
          .update({'read_at': DateTime.now().toUtc().toIso8601String()})
          .eq('id', id);
      _notifications = _notifications
          .map((n) => n.id == id
              ? AppNotification(
                  id: n.id,
                  userId: n.userId,
                  type: n.type,
                  title: n.title,
                  body: n.body,
                  applicationId: n.applicationId,
                  isRead: true,
                  createdAt: n.createdAt,
                )
              : n)
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> markAllRead() async {
    final client = _client;
    final userId = _userId;
    if (client == null || userId == null) return;
    try {
      await client
          .from('notifications')
          .update({'read_at': DateTime.now().toUtc().toIso8601String()})
          .eq('user_id', userId)
          .isFilter('read_at', null);
      _notifications = _notifications
          .map((n) => AppNotification(
                id: n.id,
                userId: n.userId,
                type: n.type,
                title: n.title,
                body: n.body,
                applicationId: n.applicationId,
                isRead: true,
                createdAt: n.createdAt,
              ))
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  void _subscribe(String userId) {
    final client = _client;
    if (client == null) return;
    try {
      _channel = client
          .channel('elvett-notifications-$userId')
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'notifications',
            filter: PostgresChangeFilter(
              type: PostgresChangeFilterType.eq,
              column: 'user_id',
              value: userId,
            ),
            callback: (_) => refresh(),
          )
          .subscribe();
    } catch (_) {}
  }

  void _unsubscribe() {
    final channel = _channel;
    if (channel != null) {
      try {
        _client?.removeChannel(channel);
      } catch (_) {}
    }
    _channel = null;
  }

  @override
  void dispose() {
    _unsubscribe();
    _auth.removeListener(handleAuthChange);
    super.dispose();
  }
}
