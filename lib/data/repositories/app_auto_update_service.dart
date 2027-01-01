import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/native_bridge.dart';
import '../models/models.dart';
import 'catalog_repository.dart';
import 'download_controller.dart';

/// Keeps apps the user installed from MeowPack up to date. Runs only after the
/// user explicitly enables it in Profile and Android allows installs.
class AppAutoUpdateService extends ChangeNotifier {
  AppAutoUpdateService({
    required NativeBridge native,
    required CatalogRepository catalog,
    required DownloadController downloads,
    required SharedPreferences prefs,
    Future<DeviceInfo> Function()? deviceInfo,
    Future<int?> Function(String packageName)? installedVersionCode,
    Future<Application?> Function(String id)? fetchApplication,
    Future<List<ApplicationVersion>> Function(String id)? fetchVersions,
    Future<void> Function(String applicationId, String? versionId)? recordDownload,
    Future<String?> Function(Application app, ApplicationVersion version, String sha256)? enqueue,
    bool? androidOverride,
  })  : _downloads = downloads,
        _prefs = prefs,
        _deviceInfo = deviceInfo ?? native.deviceInfo,
        _installedVersionCode = installedVersionCode ?? native.installedVersionCode,
        _fetchApplication = fetchApplication ?? catalog.fetchApplication,
        _fetchVersions = fetchVersions ?? catalog.fetchVersions,
        _recordDownload = recordDownload ?? catalog.recordDownload,
        _enqueueOverride = enqueue,
        _supported = androidOverride ?? NativeBridge.isAndroid;

  static const enabledKey = 'meowpack_auto_update_enabled';
  static const _lastCheckKey = 'meowpack_auto_update_last_check';
  static const _knownAppsKey = 'meowpack_auto_update_known_apps';
  static const checkInterval = Duration(hours: 6);
  static const maxUpdatesPerCheck = 5;

  final DownloadController _downloads;
  final SharedPreferences _prefs;
  final Future<DeviceInfo> Function() _deviceInfo;
  final Future<int?> Function(String packageName) _installedVersionCode;
  final Future<Application?> Function(String id) _fetchApplication;
  final Future<List<ApplicationVersion>> Function(String id) _fetchVersions;
  final Future<void> Function(String applicationId, String? versionId) _recordDownload;
  final Future<String?> Function(Application app, ApplicationVersion version, String sha256)? _enqueueOverride;
  final bool _supported;

  bool _checking = false;

  /// The user's explicit auto-update permission. Off until they opt in.
  bool get enabled => _prefs.getBool(enabledKey) ?? false;
  bool get supported => _supported;

  Future<void> setEnabled(bool value) async {
    await _prefs.setBool(enabledKey, value);
    notifyListeners();
    if (value) {
      unawaited(checkForUpdates(force: true));
    }
  }

  /// Checks installed MeowPack apps for newer verified releases and queues
  /// their automatic download + install. Throttled and best-effort.
  Future<void> checkForUpdates({bool force = false}) async {
    if (!enabled || !_supported || _checking) return;
    final now = DateTime.now();
    if (!force) {
      final last = _prefs.getInt(_lastCheckKey);
      if (last != null && now.millisecondsSinceEpoch - last < checkInterval.inMilliseconds) {
        return;
      }
    }
    _checking = true;
    try {
      await _prefs.setInt(_lastCheckKey, now.millisecondsSinceEpoch);
      final candidates = await _candidates();
      var queued = 0;
      for (final candidate in candidates) {
        if (!enabled) break;
        if (queued >= maxUpdatesPerCheck) break;
        final applicationId = candidate.applicationId;
        final packageName = candidate.packageName;
        if (applicationId.isEmpty || packageName.isEmpty) continue;
        if (applicationId == DownloadController.selfUpdateApplicationId) continue;
        if (applicationId.startsWith('build-')) continue;

        final installed = await _installedVersionCode(packageName);
        if (installed == null) continue;

        final app = await _fetchApplication(applicationId);
        if (app == null) continue;
        final versions = await _fetchVersions(app.id);
        final version = _pickVersion(app, versions);
        if (version == null) continue;
        final targetCode = version.versionCode > 0 ? version.versionCode : app.versionCode;
        if (installed >= targetCode) continue;

        final sha = (version.sha256 ?? '').trim().isNotEmpty
            ? version.sha256!.trim()
            : (app.sha256 ?? '').trim();
        if (!RegExp(r'^[a-fA-F0-9]{64}$').hasMatch(sha)) continue;

        // If this exact (or newer) update is already downloading or waiting to
        // install, leave it alone. An older record must be replaced so
        // DownloadController can queue the new release.
        final existing = _downloads.records
            .where((r) => r.applicationId == applicationId && r.status != DownloadRecord.canceled)
            .toList();
        if (existing.isNotEmpty) {
          final latest = existing.first;
          if (latest.versionCode >= targetCode) continue;
          await _downloads.remove(latest.id);
        }

        if (!enabled) break;
        final error = await _enqueueUpdate(app, version, sha);
        if (error != null) continue;
        await _recordDownload(app.id, version.id);
        queued += 1;
      }
    } catch (_) {
      // Auto-update is best-effort and must never disturb the app.
    } finally {
      _checking = false;
    }
  }

  /// Every app the user ever installed through MeowPack, even if its download
  /// record was later removed from the Downloads list.
  Future<List<_UpdateCandidate>> _candidates() async {
    final known = <String, String>{};
    final raw = _prefs.getString(_knownAppsKey);
    if (raw != null && raw.isNotEmpty) {
      try {
        final decoded = jsonDecode(raw);
        if (decoded is Map) {
          decoded.forEach((packageName, applicationId) {
            final pkg = packageName.toString();
            final id = applicationId.toString();
            if (pkg.isNotEmpty && id.isNotEmpty) known[pkg] = id;
          });
        }
      } catch (_) {}
    }

    final byApp = <String, DownloadRecord>{};
    for (final record in _downloads.records) {
      if (record.applicationId.isEmpty || record.packageName.isEmpty) continue;
      if (record.applicationId == DownloadController.selfUpdateApplicationId) continue;
      if (record.applicationId.startsWith('build-')) continue;
      final existing = byApp[record.applicationId];
      if (existing == null ||
          (record.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0))
                  .isAfter(existing.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0))) {
        byApp[record.applicationId] = record;
      }
    }

    var changed = false;
    final byPackage = <String, String>{...known};
    for (final record in byApp.values) {
      if (byPackage[record.packageName] != record.applicationId) {
        byPackage[record.packageName] = record.applicationId;
        changed = true;
      }
    }
    if (changed) {
      await _prefs.setString(_knownAppsKey, jsonEncode(byPackage));
    }
    return byPackage.entries
        .map((entry) => _UpdateCandidate(entry.value, entry.key))
        .toList();
  }

  ApplicationVersion? _pickVersion(Application app, List<ApplicationVersion> versions) {
    final available = versions.where((v) => v.downloadUrl.isNotEmpty).toList();
    if (available.isEmpty) return null;
    for (final version in available) {
      if (version.isCurrent) return version;
    }
    available.sort((a, b) => b.versionCode.compareTo(a.versionCode));
    return available.first;
  }

  Future<String?> _enqueueUpdate(Application app, ApplicationVersion version, String sha256) async {
    final override = _enqueueOverride;
    if (override != null) return override(app, version, sha256);
    final info = await _deviceInfo();
    return _downloads.enqueue(
      app,
      assetUrl: version.downloadUrl,
      sha256: sha256,
      sizeBytes: version.downloadSize > 0 ? version.downloadSize : app.downloadSize,
      versionName: version.versionName.isNotEmpty ? version.versionName : app.versionName,
      versionCode: version.versionCode > 0 ? version.versionCode : app.versionCode,
      deviceSdk: info.sdkInt,
      deviceAbis: info.abis,
    );
  }
}

class _UpdateCandidate {
  const _UpdateCandidate(this.applicationId, this.packageName);
  final String applicationId;
  final String packageName;
}
