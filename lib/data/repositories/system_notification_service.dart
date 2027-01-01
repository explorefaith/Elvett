import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/app_navigator.dart';
import '../../core/native_bridge.dart';
import '../../core/theme/app_motion.dart';
import '../../ui/screens/details/details_screen.dart';
import '../models/models.dart';
import 'catalog_repository.dart';

/// Schedules local Android notifications: occasional trending-app picks with
/// artwork and essential details, plus navigation when a notification is tapped.
class SystemNotificationService {
  SystemNotificationService({
    required NativeBridge native,
    required CatalogRepository catalog,
    required SharedPreferences prefs,
    http.Client Function()? clientFactory,
    Future<List<Application>> Function()? fetchTrending,
    Future<String?> Function(Application app)? cacheImage,
    bool? androidOverride,
  })  : _native = native,
        _catalog = catalog,
        _prefs = prefs,
        _clientFactory = clientFactory ?? http.Client.new,
        _fetchTrending = fetchTrending,
        _cacheImageOverride = cacheImage,
        _supported = androidOverride ?? NativeBridge.isAndroid;

  static const _lastRefreshKey = 'meowpack_trending_last_refresh';
  static const _historyKey = 'meowpack_trending_history';
  static const _permissionAskedKey = 'meowpack_notification_permission_asked';

  static const refreshInterval = Duration(hours: 6);
  static const trendIntervalMinutes = 720; // one pick every 12 hours
  static const firstTrendDelayMinutes = 60;
  static const maxQueue = 4;
  static const historyWindow = Duration(days: 7);

  final NativeBridge _native;
  final CatalogRepository _catalog;
  final SharedPreferences _prefs;
  final http.Client Function() _clientFactory;
  final Future<List<Application>> Function()? _fetchTrending;
  final Future<String?> Function(Application app)? _cacheImageOverride;
  final bool _supported;

  StreamSubscription<Map<String, dynamic>>? _tapSubscription;
  bool _started = false;
  bool _refreshing = false;
  bool _shellReady = false;
  String? _pendingAppId;

  /// Subscribes to notification taps and processes taps that launched the app.
  void start() {
    if (_started) return;
    _started = true;
    _tapSubscription = NativeBridge.notificationTaps.listen(_handleTap);
    unawaited(_consumeInitialTaps());
  }

  Future<void> _consumeInitialTaps() async {
    final taps = await _native.consumePendingNotificationTaps();
    for (final tap in taps) {
      _handleTap(tap);
    }
  }

  /// Asks for Android 13+ notification permission once, on first run.
  Future<void> ensurePermission() async {
    if (!_supported) return;
    if (await _native.notificationsEnabled()) return;
    if (_prefs.getBool(_permissionAskedKey) == true) return;
    await _prefs.setBool(_permissionAskedKey, true);
    await _native.requestNotificationPermission();
  }

  /// Called when the app returns to the foreground.
  Future<void> onAppResumed() => refreshTrending();

  /// Picks fresh trending apps, caches their artwork, and hands the queue to
  /// Android's alarm scheduler. Throttled so launches do not repeat work.
  Future<void> refreshTrending({bool force = false}) async {
    if (!_supported || _refreshing) return;
    final now = DateTime.now();
    if (!force) {
      final last = _prefs.getInt(_lastRefreshKey);
      if (last != null && now.millisecondsSinceEpoch - last < refreshInterval.inMilliseconds) {
        return;
      }
    }
    if (!await _native.notificationsEnabled()) {
      await ensurePermission();
      return;
    }
    _refreshing = true;
    try {
      final apps = await _loadApps();
      if (apps.isEmpty) return;
      final queue = _selectApps(apps, now);
      if (queue.isEmpty) return;

      final payloads = <Map<String, dynamic>>[];
      Directory? imageDir;
      for (final app in queue) {
        String? imagePath;
        if (_cacheImageOverride != null) {
          imagePath = await _cacheImageOverride(app);
        } else {
          imageDir ??= await _imageDirectory();
          imagePath = await _cacheImage(app, imageDir);
        }
        payloads.add({
          'appId': app.id,
          'title': '${app.name} is trending',
          'body': _notificationBody(app),
          'imagePath': imagePath ?? '',
        });
      }
      await _native.scheduleTrendingNotifications(
        notifications: payloads,
        intervalMinutes: trendIntervalMinutes,
        firstDelayMinutes: firstTrendDelayMinutes,
      );
      await _recordHistory(queue, now);
      await _prefs.setInt(_lastRefreshKey, now.millisecondsSinceEpoch);
      if (imageDir != null) await _cleanupImages(imageDir, queue);
    } catch (_) {
      // Notifications are best-effort and must never disturb the app.
    } finally {
      _refreshing = false;
    }
  }

  Future<List<Application>> _loadApps() async {
    if (_fetchTrending != null) return _fetchTrending();
    if (!_catalog.isConfigured) return const [];
    return _catalog.fetchTrending(limit: 12);
  }

  List<Application> _selectApps(List<Application> apps, DateTime now) {
    final history = _loadHistory(now);
    final eligible = apps.where((app) => app.id.isNotEmpty).toList();
    if (eligible.isEmpty) return const [];
    final withArtwork = eligible.where(_hasArtwork).toList();
    var candidates = withArtwork.isNotEmpty ? withArtwork : eligible;
    var fresh = candidates.where((app) => !history.containsKey(app.id)).toList();
    if (fresh.isEmpty) {
      // Every candidate was shown recently: start a fresh rotation.
      history.clear();
      fresh = candidates;
    }
    candidates = fresh;
    return candidates.take(maxQueue).toList();
  }

  bool _hasArtwork(Application app) =>
      (app.featureGraphicUrl ?? '').trim().isNotEmpty ||
      app.screenshotUrls.any((url) => url.trim().isNotEmpty) ||
      app.displayIcon.trim().isNotEmpty;

  String? _imageUrlFor(Application app) {
    final graphic = app.featureGraphicUrl?.trim() ?? '';
    if (graphic.isNotEmpty) return graphic;
    for (final url in app.screenshotUrls) {
      if (url.trim().isNotEmpty) return url.trim();
    }
    final icon = app.displayIcon.trim();
    return icon.isEmpty ? null : icon;
  }

  String _notificationBody(Application app) {
    final parts = <String>[];
    if (app.hasRatings) parts.add('★ ${app.displayRating.toStringAsFixed(1)}');
    if (app.displayDownloads > 0) parts.add('${_compactCount(app.displayDownloads)} downloads');
    if (app.categoryName.trim().isNotEmpty) parts.add(app.categoryName.trim());
    if (app.versionName.trim().isNotEmpty) parts.add('v${app.versionName.trim()}');
    final short = app.shortDescription.trim().isNotEmpty
        ? app.shortDescription.trim()
        : app.description.trim().split('\n').first;
    final details = parts.join(' · ');
    return details.isEmpty ? short : '$short\n$details';
  }

  String _compactCount(int value) {
    if (value >= 1000000) return '${(value / 1000000).toStringAsFixed(1)}M';
    if (value >= 1000) return '${(value / 1000).toStringAsFixed(value >= 10000 ? 0 : 1)}K';
    return '$value';
  }

  Future<Directory> _imageDirectory() async {
    final base = await getTemporaryDirectory();
    final dir = Directory(p.join(base.path, 'meowpack_notifications'));
    await dir.create(recursive: true);
    return dir;
  }

  Future<String?> _cacheImage(Application app, Directory dir) async {
    final url = _imageUrlFor(app);
    if (url == null) return null;
    final uri = Uri.tryParse(url);
    if (uri == null || (uri.scheme != 'https' && uri.scheme != 'http')) return null;
    final client = _clientFactory();
    try {
      final response = await client
          .get(uri, headers: const {'User-Agent': 'MeowPack-Android/1.0'})
          .timeout(const Duration(seconds: 12));
      if (response.statusCode != 200) return null;
      final bytes = response.bodyBytes;
      if (bytes.isEmpty || bytes.length > 4 * 1024 * 1024) return null;
      final safeId = app.id.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
      final file = File(p.join(dir.path, 'trend_$safeId.img'));
      await file.writeAsBytes(bytes, flush: true);
      return file.path;
    } catch (_) {
      return null;
    } finally {
      client.close();
    }
  }

  Future<void> _cleanupImages(Directory dir, List<Application> queue) async {
    final keep = queue
        .map((app) => app.id.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_'))
        .toSet();
    try {
      await for (final entity in dir.list()) {
        if (entity is! File) continue;
        final name = p.basenameWithoutExtension(entity.path);
        if (!name.startsWith('trend_')) continue;
        if (!keep.contains(name.substring(6))) {
          await entity.delete().catchError((_) => entity);
        }
      }
    } catch (_) {}
  }

  Map<String, int> _loadHistory(DateTime now) {
    final raw = _prefs.getString(_historyKey);
    if (raw == null || raw.isEmpty) return {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return {};
      final history = <String, int>{};
      decoded.forEach((key, value) {
        final ms = value is num ? value.toInt() : int.tryParse(value.toString()) ?? 0;
        if (now.millisecondsSinceEpoch - ms <= historyWindow.inMilliseconds) {
          history[key.toString()] = ms;
        }
      });
      return history;
    } catch (_) {
      return {};
    }
  }

  Future<void> _recordHistory(List<Application> queue, DateTime now) async {
    final history = _loadHistory(now);
    for (final app in queue) {
      history[app.id] = now.millisecondsSinceEpoch;
    }
    await _prefs.setString(_historyKey, jsonEncode(history));
  }

  void _handleTap(Map<String, dynamic> tap) {
    if (tap['type']?.toString() != 'trending') return;
    final appId = tap['appId']?.toString() ?? '';
    if (appId.isEmpty) return;
    _pendingAppId = appId;
    _openPending();
  }

  /// Called once the main shell is on screen so taps that launched the app
  /// open the details page above the shell instead of during the splash.
  void markShellReady() {
    _shellReady = true;
    WidgetsBinding.instance.addPostFrameCallback((_) => _openPending());
  }

  void _openPending() {
    if (!_shellReady) return;
    final appId = _pendingAppId;
    if (appId == null || appId.isEmpty) return;
    final navigator = appNavigatorKey.currentState;
    if (navigator == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _openPending());
      return;
    }
    _pendingAppId = null;
    navigator.push(MeowPackPageRoute(builder: (_) => DetailsScreen(applicationId: appId)));
  }

  void dispose() {
    _tapSubscription?.cancel();
  }
}
