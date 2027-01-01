import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/native_bridge.dart';
import '../models/models.dart';
import 'download_controller.dart';

/// A published MeowPack release that this device should update to.
class AppUpdateInfo {
  const AppUpdateInfo({
    required this.tag,
    required this.version,
    required this.apkUrl,
    required this.sha256,
    required this.sizeBytes,
  });

  final String tag;
  final String version;
  final String apkUrl;
  final String sha256;
  final int sizeBytes;
}

/// Compares two dotted version names ("0.6.7", "v0.6.8-beta", "1.0").
/// Returns a negative number when [a] is older, positive when newer and 0
/// when equal or unparseable.
int compareAppVersions(String a, String b) {
  final left = _versionParts(a);
  final right = _versionParts(b);
  if (left.isEmpty || right.isEmpty) return 0;
  final length = left.length > right.length ? left.length : right.length;
  for (var index = 0; index < length; index++) {
    final l = index < left.length ? left[index] : 0;
    final r = index < right.length ? right[index] : 0;
    if (l != r) return l.compareTo(r);
  }
  return 0;
}

List<int> _versionParts(String value) {
  final cleaned = value.trim().replaceFirst(RegExp(r'^[vV]'), '');
  final core = cleaned.split('+').first.split('-').first;
  if (core.isEmpty) return const [];
  final parts = <int>[];
  for (final segment in core.split('.')) {
    final number = int.tryParse(segment);
    if (number == null) return const [];
    parts.add(number);
  }
  return parts;
}

/// Checks GitHub for a newer MeowPack release, then hands the verified APK
/// download to [DownloadController], which installs it through Android's
/// installer. Checking is throttled and never interrupts the user.
class UpdateController extends ChangeNotifier {
  UpdateController({
    required SharedPreferences prefs,
    required NativeBridge native,
    required DownloadController downloads,
    Future<String?> Function()? currentVersion,
    Future<AppUpdateInfo?> Function(http.Client client)? fetchLatest,
    Future<void> Function(AppUpdateInfo update)? startUpdate,
    http.Client Function()? clientFactory,
  })  : _prefs = prefs,
        _native = native,
        _downloads = downloads,
        _currentVersion = currentVersion,
        _fetchLatest = fetchLatest,
        _startUpdate = startUpdate,
        _clientFactory = clientFactory ?? http.Client.new;

  static const repository = 'explorefaith/MeowPack';
  static const _releasesUrl =
      'https://api.github.com/repos/$repository/releases?per_page=10';
  static const _lastCheckKey = 'meowpack_update_last_check';
  static const checkInterval = Duration(minutes: 15);

  final SharedPreferences _prefs;
  final NativeBridge _native;
  final DownloadController _downloads;
  final Future<String?> Function()? _currentVersion;
  final Future<AppUpdateInfo?> Function(http.Client client)? _fetchLatest;
  final Future<void> Function(AppUpdateInfo update)? _startUpdate;
  final http.Client Function() _clientFactory;

  bool _checking = false;
  AppUpdateInfo? _available;
  String? _lastError;

  AppUpdateInfo? get availableUpdate => _available;
  String? get lastError => _lastError;

  /// Looks for a newer release and starts its verified download. Returns the
  /// available update, or null when the app is current / offline / throttled.
  Future<AppUpdateInfo?> checkForUpdate({bool force = false}) async {
    if (_checking) return _available;
    if (_currentVersion == null && !NativeBridge.isAndroid) return null;

    final now = DateTime.now();
    if (!force) {
      final last = _prefs.getInt(_lastCheckKey);
      if (last != null &&
          now.millisecondsSinceEpoch - last < checkInterval.inMilliseconds) {
        return _available;
      }
    }

    _checking = true;
    try {
      await _prefs.setInt(_lastCheckKey, now.millisecondsSinceEpoch);
      final current = await _resolveCurrentVersion();
      if (current == null || current.isEmpty) return null;

      final client = _clientFactory();
      AppUpdateInfo? release;
      try {
        release = await (_fetchLatest ?? _fetchFromGitHub)(client);
      } finally {
        client.close();
      }
      if (release == null) {
        _available = null;
        _lastError = null;
        return null;
      }
      final latest = release;

      await _cleanStaleRecords(current);

      if (compareAppVersions(latest.version, current) <= 0) {
        _available = null;
        _lastError = null;
        notifyListeners();
        return null;
      }

      _available = latest;
      _lastError = null;
      notifyListeners();

      // Superseded or already-installed update downloads would otherwise block
      // the new release from being queued by DownloadController.
      final oldRecords = _downloads.records
          .where(
            (record) =>
                record.applicationId == DownloadController.selfUpdateApplicationId &&
                record.versionName != latest.version,
          )
          .map((record) => record.id)
          .toList();
      for (final id in oldRecords) {
        await _downloads.remove(id);
      }

      final existing = _downloads.records
          .where(
            (record) =>
                record.applicationId == DownloadController.selfUpdateApplicationId &&
                record.versionName == latest.version,
          )
          .toList();
      if (existing.isNotEmpty) {
        final record = existing.first;
        if (record.status == DownloadRecord.failed) {
          await _downloads.retry(record.id);
        }
        // Already queued, downloading, paused by the user, or downloaded.
        return latest;
      }

      if (_startUpdate != null) {
        await _startUpdate(latest);
      } else {
        final error = await _downloads.enqueueUpdate(
          versionName: latest.version,
          assetUrl: latest.apkUrl,
          sha256: latest.sha256,
          sizeBytes: latest.sizeBytes,
        );
        if (error != null) throw StateError(error);
      }
      return latest;
    } catch (error) {
      _lastError = error.toString();
      return null;
    } finally {
      _checking = false;
    }
  }

  Future<String?> _resolveCurrentVersion() async {
    if (_currentVersion != null) return _currentVersion();
    final info = await _native.deviceInfo();
    return info.versionName;
  }

  /// Removes finished update records from older versions so Downloads stays
  /// clean once the app has actually updated itself.
  Future<void> _cleanStaleRecords(String currentVersion) async {
    final stale = _downloads.records
        .where(
          (record) =>
              record.applicationId == DownloadController.selfUpdateApplicationId &&
              !record.isActive &&
              compareAppVersions(record.versionName, currentVersion) <= 0,
        )
        .map((record) => record.id)
        .toList();
    for (final id in stale) {
      await _downloads.remove(id);
    }
  }

  Future<AppUpdateInfo?> _fetchFromGitHub(http.Client client) async {
    final response = await client.get(
      Uri.parse(_releasesUrl),
      headers: const {
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'MeowPack-Android',
      },
    ).timeout(const Duration(seconds: 12));
    if (response.statusCode != 200) return null;
    return parseLatestRelease(response.body);
  }
}

/// Picks the newest non-draft, non-prerelease GitHub release with an APK.
AppUpdateInfo? parseLatestRelease(String body) {
  dynamic decoded;
  try {
    decoded = jsonDecode(body);
  } catch (_) {
    return null;
  }
  if (decoded is! List) return null;
  for (final item in decoded) {
    if (item is! Map) continue;
    final release = Map<String, dynamic>.from(item);
    if (release['draft'] == true || release['prerelease'] == true) continue;
    final tag = release['tag_name']?.toString().trim() ?? '';
    if (tag.isEmpty) continue;
    final assets = release['assets'];
    if (assets is! List) continue;
    for (final assetItem in assets) {
      if (assetItem is! Map) continue;
      final asset = Map<String, dynamic>.from(assetItem);
      final name = asset['name']?.toString() ?? '';
      final url = asset['browser_download_url']?.toString() ?? '';
      if (!name.toLowerCase().endsWith('.apk') || !url.startsWith('https://')) {
        continue;
      }
      final sha = _extractSha256(release['body']?.toString(), asset);
      if (sha == null) continue;
      final version = tag.replaceFirst(RegExp(r'^[vV]'), '');
      if (_versionParts(version).isEmpty) continue;
      return AppUpdateInfo(
        tag: tag,
        version: version,
        apkUrl: url,
        sha256: sha,
        sizeBytes: (asset['size'] as num?)?.toInt() ?? 0,
      );
    }
  }
  return null;
}

String? _extractSha256(String? body, Map<String, dynamic> asset) {
  if (body != null) {
    final match = RegExp(r'SHA-?256[:\s]+([a-fA-F0-9]{64})').firstMatch(body);
    if (match != null) return match.group(1)!.toLowerCase();
  }
  final digest = asset['digest']?.toString() ?? '';
  final normalized = digest.toLowerCase();
  if (normalized.startsWith('sha256:')) {
    final hex = normalized.substring(7);
    if (RegExp(r'^[a-f0-9]{64}$').hasMatch(hex)) return hex;
  }
  return null;
}
