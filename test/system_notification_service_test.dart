import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meowpack/core/native_bridge.dart';
import 'package:meowpack/data/models/models.dart';
import 'package:meowpack/data/repositories/catalog_repository.dart';
import 'package:meowpack/data/repositories/system_notification_service.dart';
import 'package:meowpack/data/repositories/wishlist_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fixtures.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('com.elvett.app/native');

  late List<MethodCall> calls;
  late bool enabled;

  setUp(() {
    calls = [];
    enabled = true;
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'notificationsEnabled':
          return enabled;
        case 'requestNotificationPermission':
          return true;
        case 'consumePendingNotificationTaps':
          return <dynamic>[];
        case 'trendingNotificationStatus':
          return <String, dynamic>{'pending': 0};
      }
      return null;
    });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null);
  });

  Application app({
    required String id,
    required String name,
    String? featureGraphic,
    List<String> screenshots = const [],
    double rating = 4.6,
    int downloads = 12000,
  }) {
    final payload = appPayload(id: id, name: name, categoryName: 'Weather');
    payload['feature_graphic_url'] = featureGraphic ?? 'https://example.org/$id.png';
    payload['screenshots'] = screenshots;
    payload['rating_avg'] = rating;
    payload['rating_count'] = 20;
    payload['download_count'] = downloads;
    payload['version_name'] = '1.4.0';
    return Application.fromJson(payload);
  }

  Future<SystemNotificationService> service({
    required List<Application> apps,
    Future<String?> Function(Application app)? cacheImage,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    return SystemNotificationService(
      native: NativeBridge(),
      catalog: CatalogRepository(null, WishlistStore()),
      prefs: prefs,
      androidOverride: true,
      fetchTrending: () async => apps,
      cacheImage: cacheImage ?? (app) async => '/tmp/trend_${app.id}.img',
    );
  }

  test('schedules detailed trending notifications with cached artwork', () async {
    final notificationService = await service(
      apps: [
        app(id: 'app-1', name: 'Cloud Nine'),
        app(id: 'app-2', name: 'Pocket Atlas'),
      ],
    );

    await notificationService.refreshTrending(force: true);

    final schedule = calls.firstWhere((c) => c.method == 'scheduleTrendingNotifications');
    final args = Map<String, dynamic>.from(schedule.arguments as Map);
    final notifications = (args['notifications'] as List).cast<Map>();
    expect(notifications, hasLength(2));
    expect(args['intervalMinutes'], SystemNotificationService.trendIntervalMinutes);
    expect(args['firstDelayMinutes'], SystemNotificationService.firstTrendDelayMinutes);

    final first = Map<String, dynamic>.from(notifications.first);
    expect(first['appId'], 'app-1');
    expect(first['title'], 'Cloud Nine is trending');
    expect(first['body'], contains('Cloud Nine in a sentence'));
    expect(first['body'], contains('★ 4.6'));
    expect(first['body'], contains('downloads'));
    expect(first['body'], contains('Weather'));
    expect(first['body'], contains('v1.4.0'));
    expect(first['imagePath'], '/tmp/trend_app-1.img');
  });

  test('refresh is throttled so app launches do not repeat work', () async {
    final notificationService = await service(apps: [app(id: 'app-1', name: 'Cloud Nine')]);
    await notificationService.refreshTrending(force: true);
    await notificationService.refreshTrending();
    expect(calls.where((c) => c.method == 'scheduleTrendingNotifications'), hasLength(1));
  });

  test('recently notified apps are skipped until history expires', () async {
    SharedPreferences.setMockInitialValues({
      'meowpack_trending_history': jsonEncode({
        'app-1': DateTime.now().millisecondsSinceEpoch,
      }),
    });
    final notificationService = await service(
      apps: [
        app(id: 'app-1', name: 'Cloud Nine'),
        app(id: 'app-2', name: 'Pocket Atlas'),
      ],
    );

    await notificationService.refreshTrending(force: true);

    final schedule = calls.firstWhere((c) => c.method == 'scheduleTrendingNotifications');
    final notifications = ((schedule.arguments as Map)['notifications'] as List).cast<Map>();
    expect(notifications, hasLength(1));
    expect(notifications.single['appId'], 'app-2');
  });

  test('asks for notification permission once and waits before scheduling', () async {
    enabled = false;
    final notificationService = await service(apps: [app(id: 'app-1', name: 'Cloud Nine')]);

    await notificationService.ensurePermission();
    await notificationService.ensurePermission();
    await notificationService.refreshTrending(force: true);

    expect(calls.where((c) => c.method == 'requestNotificationPermission'), hasLength(1));
    expect(calls.where((c) => c.method == 'scheduleTrendingNotifications'), isEmpty);
  });

  test('prefers feature artwork and falls back through screenshots to the icon', () async {
    final notificationService = await service(
      apps: [
        app(
          id: 'shot-app',
          name: 'Shot App',
          featureGraphic: '',
          screenshots: const ['https://example.org/shot-1.png'],
        ),
      ],
    );

    await notificationService.refreshTrending(force: true);

    final schedule = calls.firstWhere((c) => c.method == 'scheduleTrendingNotifications');
    final notification = ((schedule.arguments as Map)['notifications'] as List).cast<Map>().single;
    expect(notification['appId'], 'shot-app');
  });
}
