import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

class DeviceInfo {
  const DeviceInfo({required this.sdkInt, required this.abis, required this.versionName});
  final int sdkInt;
  final List<String> abis;
  final String versionName;
}

class NativeBridge {
  NativeBridge() {
    _ensureInstallHandler();
  }

  static const MethodChannel _channel = MethodChannel('com.elvett.app/native');
  static final StreamController<Map<String, dynamic>> _installEvents =
      StreamController<Map<String, dynamic>>.broadcast();
  static final StreamController<Map<String, dynamic>> _notificationTaps =
      StreamController<Map<String, dynamic>>.broadcast();
  static bool _installHandlerInstalled = false;

  /// Install lifecycle events sent by the Android installer:
  /// opening, confirm, installed, failed, permission_denied, busy.
  static Stream<Map<String, dynamic>> get installEvents => _installEvents.stream;

  /// Taps on MeowPack notifications delivered while the app is running.
  static Stream<Map<String, dynamic>> get notificationTaps => _notificationTaps.stream;

  static void _ensureInstallHandler() {
    if (_installHandlerInstalled) return;
    _installHandlerInstalled = true;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'installEvent' && call.arguments is Map) {
        _installEvents.add(Map<String, dynamic>.from(call.arguments as Map));
      } else if (call.method == 'notificationTap' && call.arguments is Map) {
        _notificationTaps.add(Map<String, dynamic>.from(call.arguments as Map));
      }
      return null;
    });
  }

  Future<DeviceInfo> deviceInfo() async {
    try {
      final result = await _channel.invokeMethod<Map>('deviceInfo');
      final map = Map<String, dynamic>.from(result ?? {});
      return DeviceInfo(
        sdkInt: (map['sdkInt'] as num?)?.toInt() ?? 35,
        abis: (map['abis'] as List?)?.map((e) => e.toString()).toList() ?? [],
        versionName: map['versionName']?.toString() ?? '0.6.3',
      );
    } catch (_) {
      return const DeviceInfo(sdkInt: 35, abis: ['arm64-v8a'], versionName: '0.6.3');
    }
  }

  Future<String> downloadDirectory() async {
    try {
      final result = await _channel.invokeMethod<String>('downloadDirectory');
      if (result != null && result.isNotEmpty) return result;
    } catch (_) {}
    final base = await getApplicationSupportDirectory();
    final directory = Directory('${base.path}/downloads');
    await directory.create(recursive: true);
    return directory.path;
  }

  /// True when Android allows MeowPack to install unknown app packages.
  Future<bool> canInstallPackages() async {
    try {
      final result = await _channel.invokeMethod<bool>('canInstallPackages');
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Opens Android's "Install unknown apps" screen for MeowPack. Returns true
  /// when Settings was opened, false when permission is already granted or the
  /// platform does not need it.
  Future<bool> requestInstallPermission({String? path}) async {
    try {
      final result = await _channel.invokeMethod<bool>('requestInstallPermission', {'path': path});
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<String> installApk(String path) async {
    try {
      final result = await _channel.invokeMethod<String>('installApk', {'path': path});
      return result ?? 'opening';
    } catch (error) {
      return 'error:${error.toString()}';
    }
  }

  Future<bool> openInstalled(String packageName) async {
    try {
      final result = await _channel.invokeMethod<bool>('openInstalled', {'packageName': packageName});
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<int?> installedVersionCode(String packageName) async {
    try {
      final result = await _channel.invokeMethod<int>('installedVersionCode', {'packageName': packageName});
      return result;
    } catch (_) {
      return null;
    }
  }

  Future<Set<String>> installedPackages(Set<String> packages) async {
    try {
      final result = await _channel.invokeMethod<List>('installedPackages', {'packages': packages.toList()});
      return (result ?? const []).map((e) => e.toString()).toSet();
    } catch (_) {
      return const {};
    }
  }

  Future<void> shareText({required String text, String subject = ''}) async {
    try {
      await _channel.invokeMethod('shareText', {'text': text, 'subject': subject});
    } catch (_) {}
  }

  /// True when Android will show notifications from MeowPack (permission
  /// granted on Android 13+ and notifications not disabled for the app).
  Future<bool> notificationsEnabled() async {
    try {
      final result = await _channel.invokeMethod<bool>('notificationsEnabled');
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Shows Android's notification permission prompt on Android 13+.
  Future<bool> requestNotificationPermission() async {
    try {
      final result = await _channel.invokeMethod<bool>('requestNotificationPermission');
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<void> showDownloadNotification({
    required String id,
    required String title,
    required String text,
    required int progress,
    required bool ongoing,
  }) async {
    try {
      await _channel.invokeMethod('showDownloadNotification', {
        'id': id,
        'title': title,
        'text': text,
        'progress': progress,
        'ongoing': ongoing,
      });
    } catch (_) {}
  }

  Future<void> cancelDownloadNotification(String id) async {
    try {
      await _channel.invokeMethod('cancelDownloadNotification', {'id': id});
    } catch (_) {}
  }

  /// Hands a queue of prepared trending-app notifications to Android. The
  /// native alarm receiver shows the next one every [intervalMinutes].
  Future<void> scheduleTrendingNotifications({
    required List<Map<String, dynamic>> notifications,
    required int intervalMinutes,
    required int firstDelayMinutes,
  }) async {
    try {
      await _channel.invokeMethod('scheduleTrendingNotifications', {
        'notifications': notifications,
        'intervalMinutes': intervalMinutes,
        'firstDelayMinutes': firstDelayMinutes,
      });
    } catch (_) {}
  }

  Future<Map<String, dynamic>> trendingNotificationStatus() async {
    try {
      final result = await _channel.invokeMethod<Map>('trendingNotificationStatus');
      return Map<String, dynamic>.from(result ?? {});
    } catch (_) {
      return const {};
    }
  }

  /// Returns notification taps that launched the app before Dart was ready.
  Future<List<Map<String, dynamic>>> consumePendingNotificationTaps() async {
    try {
      final result = await _channel.invokeMethod<List>('consumePendingNotificationTaps');
      return (result ?? const [])
          .whereType<Map>()
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  static bool get isAndroid => !kIsWeb && Platform.isAndroid;
}
