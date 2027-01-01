import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';

import '../models/models.dart';
import '../../core/app_config.dart';
import '../../core/native_bridge.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/haptics.dart';

class _Task {
  _Task({required this.client});
  final http.Client client;
  bool stopped = false;
  bool paused = false;
  bool canceled = false;
}

class DownloadController extends ChangeNotifier {
  DownloadController(this._native, this._prefs) {
    _installSubscription = NativeBridge.installEvents.listen(_onInstallEvent);
  }

  final NativeBridge _native;
  final SharedPreferences _prefs;
  StreamSubscription<Map<String, dynamic>>? _installSubscription;

  /// Set to a download id when Android needs the user to grant "Install unknown
  /// apps" before the verified APK can be installed.
  final ValueNotifier<String?> installPermissionRequest = ValueNotifier<String?>(null);
  String? _pendingInstallId;
  static const _storageKey = 'elvett_downloads';

  /// Download record id used for MeowPack's own auto-update APK.
  static const selfUpdateApplicationId = 'meowpack-self-update';
  static const allowedHosts = {
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'github-releases.githubusercontent.com',
  };

  // Releases built by the Web-to-APK Studio are stored in the MeowPack Supabase
  // storage bucket. Only that project's storage host is added to the allowlist.
  static final Set<String> _trustedHosts = {
    ...allowedHosts,
    if (AppConfig.isConfigured) Uri.parse(AppConfig.supabaseUrl).host,
  };

  final List<DownloadRecord> _records = [];
  final Map<String, _Task> _tasks = {};
  final Map<String, String> _notificationKeys = {};

  List<DownloadRecord> get records => List.unmodifiable(_records);
  int get activeCount => _records.where((r) => r.isActive).length;

  static bool isAllowedHost(String host) =>
      _trustedHosts.contains(host.toLowerCase());

  Future<void> load() async {
    final raw = _prefs.getString(_storageKey);
    if (raw == null || raw.isEmpty) return;
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      _records
        ..clear()
        ..addAll(decoded.map((e) => DownloadRecord.fromJson(Map<String, dynamic>.from(e))));
      for (var i = 0; i < _records.length; i++) {
        if (_records[i].status == DownloadRecord.running) {
          _records[i] = _records[i].copyWith(status: DownloadRecord.queued);
        }
      }
      notifyListeners();
    } catch (_) {}
  }

  @override
  void dispose() {
    _installSubscription?.cancel();
    installPermissionRequest.dispose();
    super.dispose();
  }

  void clearInstallPermissionRequest([String? id]) {
    if (id == null || installPermissionRequest.value == id) {
      installPermissionRequest.value = null;
    }
  }

  Future<void> _persist() async {
    await _prefs.setString(_storageKey, jsonEncode(_records.map((e) => e.toJson()).toList()));
  }

  void startQueued() {
    for (final record in _records) {
      if (record.status == DownloadRecord.queued) {
        _run(record.id);
      }
    }
  }

  Future<String?> enqueue(
    Application app, {
    required String assetUrl,
    required String sha256,
    required int sizeBytes,
    required String versionName,
    required int versionCode,
    required int deviceSdk,
    required List<String> deviceAbis,
  }) async {
    final uri = Uri.tryParse(assetUrl);
    if (uri == null || uri.scheme != 'https' || !isAllowedHost(uri.host)) {
      return 'This application does not have a verified GitHub release asset.';
    }
    if (app.minSdk > deviceSdk) {
      return 'This app requires Android ${app.minSdk} or newer.';
    }
    if (app.abiList.isNotEmpty && !app.abiList.any(deviceAbis.contains)) {
      return 'This device architecture is not supported.';
    }
    if (sha256.trim().isEmpty) {
      return 'This release has no SHA-256 checksum, so MeowPack cannot verify the download.';
    }
    final existing = _records.where(
      (r) => r.applicationId == app.id && r.status != DownloadRecord.canceled,
    );
    if (existing.isNotEmpty) {
      final record = existing.first;
      if (record.status == DownloadRecord.paused) {
        await resume(record.id);
      }
      return null;
    }
    final record = DownloadRecord(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      applicationId: app.id,
      appName: app.name,
      iconUrl: app.displayIcon,
      packageName: app.packageName,
      versionName: versionName.isNotEmpty ? versionName : app.versionName,
      versionCode: versionCode > 0 ? versionCode : app.versionCode,
      assetUrl: assetUrl,
      sha256: sha256,
      sizeBytes: sizeBytes > 0 ? sizeBytes : app.downloadSize,
      localPath: null,
      status: DownloadRecord.queued,
      progress: 0,
      downloadedBytes: 0,
      createdAt: DateTime.now(),
    );
    _records.add(record);
    await _persist();
    notifyListeners();
    unawaited(_run(record.id));
    return null;
  }

  /// Queue and install an APK generated by the Web-to-APK Studio. Uses the
  /// same verified download + installer pipeline as marketplace releases.
  Future<String?> enqueueBuild({
    required String buildId,
    required String appName,
    required String packageName,
    required String assetUrl,
    required String sha256,
    required int sizeBytes,
    required String versionName,
    required int versionCode,
    required int minSdk,
    required int deviceSdk,
    required List<String> deviceAbis,
    String iconUrl = '',
  }) async {
    final uri = Uri.tryParse(assetUrl);
    if (uri == null || uri.scheme != 'https' || !isAllowedHost(uri.host)) {
      return 'The APK download link is not from a trusted MeowPack source.';
    }
    if (minSdk > deviceSdk) {
      return 'This app requires Android ${androidVersionName(minSdk)} or newer.';
    }
    if (sha256.trim().isEmpty) {
      return 'This APK has no SHA-256 checksum, so MeowPack cannot verify the download.';
    }
    final applicationId = 'build-$buildId';
    final existing = _records.where(
      (r) => r.applicationId == applicationId && r.status != DownloadRecord.canceled,
    );
    if (existing.isNotEmpty) {
      final record = existing.first;
      if (record.status == DownloadRecord.paused) {
        await resume(record.id);
      }
      return null;
    }
    final record = DownloadRecord(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      applicationId: applicationId,
      appName: appName,
      iconUrl: iconUrl,
      packageName: packageName,
      versionName: versionName,
      versionCode: versionCode,
      assetUrl: assetUrl,
      sha256: sha256,
      sizeBytes: sizeBytes > 0 ? sizeBytes : 0,
      localPath: null,
      status: DownloadRecord.queued,
      progress: 0,
      downloadedBytes: 0,
      createdAt: DateTime.now(),
    );
    _records.add(record);
    await _persist();
    notifyListeners();
    unawaited(_run(record.id));
    return null;
  }

  /// Queue MeowPack's own update APK. Once the SHA-256 checksum verifies, the
  /// same install pipeline opens Android's installer with the update.
  Future<String?> enqueueUpdate({
    required String versionName,
    required String assetUrl,
    required String sha256,
    required int sizeBytes,
  }) async {
    final uri = Uri.tryParse(assetUrl);
    if (uri == null || uri.scheme != 'https' || !isAllowedHost(uri.host)) {
      return 'The update download link is not from a trusted MeowPack source.';
    }
    if (!RegExp(r'^[a-fA-F0-9]{64}$').hasMatch(sha256.trim())) {
      return 'This update has no valid SHA-256 checksum, so MeowPack cannot verify it.';
    }
    final existing = _records.where(
      (r) => r.applicationId == selfUpdateApplicationId && r.status != DownloadRecord.canceled,
    );
    if (existing.isNotEmpty) {
      final record = existing.first;
      if (record.status == DownloadRecord.paused) {
        await resume(record.id);
      }
      return null;
    }
    final record = DownloadRecord(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      applicationId: selfUpdateApplicationId,
      appName: 'MeowPack',
      packageName: AppConfig.androidPackageId,
      versionName: versionName,
      versionCode: 0,
      assetUrl: assetUrl,
      sha256: sha256.toLowerCase(),
      sizeBytes: sizeBytes > 0 ? sizeBytes : 0,
      localPath: null,
      status: DownloadRecord.queued,
      progress: 0,
      downloadedBytes: 0,
      createdAt: DateTime.now(),
    );
    _records.add(record);
    await _persist();
    notifyListeners();
    unawaited(_run(record.id));
    return null;
  }

  Future<void> _run(String recordId) async {
    final index = _records.indexWhere((r) => r.id == recordId);
    if (index < 0) return;
    final record = _records[index];
    if (record.status != DownloadRecord.queued) return;

    final dir = await _native.downloadDirectory();
    final target = File(p.join(dir, '$recordId.apk'));
    final task = _Task(client: http.Client());
    _tasks[recordId] = task;

    _update(recordId, status: DownloadRecord.running, message: null);
    int existing = 0;
    if (await target.exists()) existing = await target.length();

    try {
      final uri = Uri.parse(record.assetUrl);
      final request = http.Request('GET', uri);
      if (existing > 0) request.headers['Range'] = 'bytes=$existing-';
      request.headers['User-Agent'] = 'MeowPack-Android/1.0';
      final response = await task.client.send(request);

      if (response.statusCode != 200 && response.statusCode != 206 && response.statusCode != 416) {
        throw Exception('Download failed (${response.statusCode}).');
      }
      final finalHost = response.request?.url.host ?? uri.host;
      if (!isAllowedHost(finalHost)) throw Exception('Download source is not trusted.');

      IOSink sink;
      int start = existing;
      if (response.statusCode == 200) {
        if (await target.exists()) await target.delete();
        sink = target.openWrite();
        start = 0;
      } else if (response.statusCode == 416) {
        sink = target.openWrite(mode: FileMode.append);
      } else {
        sink = target.openWrite(mode: FileMode.append);
      }

      final total = _resolveTotal(record, response, start);
      int downloaded = start;
      DateTime lastNotify = DateTime.now();

      await for (final chunk in response.stream) {
        if (task.stopped) break;
        sink.add(chunk);
        downloaded += chunk.length;
        if (DateTime.now().difference(lastNotify).inMilliseconds > 300) {
          final progress = total > 0 ? downloaded / total : 0.0;
          _update(
            recordId,
            progress: progress.clamp(0.0, 1.0),
            downloadedBytes: downloaded,
            sizeBytes: total > 0 ? total : record.sizeBytes,
          );
          lastNotify = DateTime.now();
        }
      }
      await sink.flush();
      await sink.close();

      if (task.stopped) {
        if (task.paused) _update(recordId, status: DownloadRecord.paused, message: 'Paused');
        if (task.canceled) {
          if (await target.exists()) await target.delete();
          _update(
            recordId,
            status: DownloadRecord.canceled,
            progress: 0,
            downloadedBytes: 0,
            localPath: null,
            message: 'Canceled',
          );
        }
        return;
      }

      final bytes = await target.readAsBytes();
      if (bytes.length < 4 || bytes[0] != 0x50 || bytes[1] != 0x4B) {
        await target.delete();
        throw Exception('Downloaded file is not a valid APK.');
      }
      if (record.sha256 != null && record.sha256!.isNotEmpty) {
        final digest = sha256.convert(await target.readAsBytes()).toString();
        if (digest.toLowerCase() != record.sha256!.toLowerCase()) {
          await target.delete();
          throw Exception('Downloaded file failed integrity verification.');
        }
      }
      final actualSize = await target.length();
      _update(
        recordId,
        status: DownloadRecord.completed,
        progress: 1,
        downloadedBytes: actualSize,
        sizeBytes: actualSize > 0 ? actualSize : record.sizeBytes,
        localPath: target.path,
        message: 'Ready to install',
      );
      // Verified download: hand it straight to Android's installer. If the
      // install permission is missing the UI asks for it and native continues
      // automatically once the user grants it.
      unawaited(install(recordId));
    } catch (error) {
      if (task.paused) {
        _update(recordId, status: DownloadRecord.paused, message: 'Paused');
      } else if (task.canceled) {
        if (await target.exists()) await target.delete();
        _update(
          recordId,
          status: DownloadRecord.canceled,
          progress: 0,
          downloadedBytes: 0,
          localPath: null,
          message: 'Canceled',
        );
      } else {
        _update(recordId, status: DownloadRecord.failed, message: _friendly(error));
      }
    } finally {
      task.client.close();
      _tasks.remove(recordId);
      await _persist();
      notifyListeners();
    }
  }

  int _resolveTotal(DownloadRecord record, http.StreamedResponse response, int start) {
    final contentLength = response.contentLength ?? 0;
    final contentRange = response.headers['content-range'];
    if (contentRange != null) {
      final match = RegExp(r'/(\d+)\s*$').firstMatch(contentRange);
      if (match != null) return int.tryParse(match.group(1)!) ?? record.sizeBytes;
    }
    if (contentLength > 0) return start + contentLength;
    return record.sizeBytes;
  }

  void _update(
    String id, {
    String? status,
    double? progress,
    int? downloadedBytes,
    String? localPath,
    String? message,
    int? sizeBytes,
  }) {
    final index = _records.indexWhere((r) => r.id == id);
    if (index < 0) return;
    _records[index] = _records[index].copyWith(
      status: status,
      progress: progress,
      downloadedBytes: downloadedBytes,
      localPath: localPath,
      message: message,
      sizeBytes: sizeBytes,
    );
    _syncNotification(_records[index]);
    notifyListeners();
  }

  /// Mirrors download/install state into an Android progress notification.
  void _syncNotification(DownloadRecord record) {
    if (record.status == DownloadRecord.canceled) {
      if (_notificationKeys.remove(record.id) != null) {
        unawaited(_native.cancelDownloadNotification(record.id));
      }
      return;
    }
    final percent = (record.progress * 100).round().clamp(0, 100);
    final isUpdate = record.applicationId == selfUpdateApplicationId;
    final name = isUpdate
        ? 'MeowPack'
        : (record.appName.isNotEmpty ? record.appName : record.packageName);
    final String title;
    final String text;
    var progress = percent;
    var ongoing = false;
    switch (record.status) {
      case DownloadRecord.queued:
        title = isUpdate ? 'Preparing MeowPack update' : 'Preparing $name';
        text = 'Starting download…';
        progress = -1;
        ongoing = true;
      case DownloadRecord.running:
        title = isUpdate ? 'Downloading MeowPack update' : 'Downloading $name';
        final downloaded = formatSize(record.downloadedBytes);
        final total = record.sizeBytes > 0 ? formatSize(record.sizeBytes) : '';
        text = total.isEmpty ? '$downloaded · $percent%' : '$downloaded of $total · $percent%';
        ongoing = true;
      case DownloadRecord.paused:
        title = 'Download paused';
        text = '$name · $percent%';
      case DownloadRecord.completed:
        title = record.message == 'Installed'
            ? '$name installed'
            : (isUpdate ? 'MeowPack update ready' : '$name ready to install');
        text = (record.message ?? '').isNotEmpty ? record.message! : 'Tap to install';
        progress = 100;
      case DownloadRecord.failed:
        title = isUpdate ? 'MeowPack update failed' : 'Download failed';
        text = (record.message ?? '').isNotEmpty ? record.message! : name;
      default:
        return;
    }
    final key = '$title|$text|$progress|$ongoing';
    if (_notificationKeys[record.id] == key) return;
    _notificationKeys[record.id] = key;
    unawaited(
      _native.showDownloadNotification(
        id: record.id,
        title: title,
        text: text,
        progress: progress,
        ongoing: ongoing,
      ),
    );
  }

  Future<void> pause(String id) async {
    final task = _tasks[id];
    if (task != null) {
      task.stopped = true;
      task.paused = true;
      task.client.close();
    }
    _update(id, status: DownloadRecord.paused, message: 'Paused');
    await _persist();
  }

  Future<void> resume(String id) async {
    final index = _records.indexWhere((r) => r.id == id);
    if (index < 0) return;
    final record = _records[index];
    if (record.status != DownloadRecord.paused && record.status != DownloadRecord.failed) return;
    _records[index] = record.copyWith(status: DownloadRecord.queued, message: null);
    notifyListeners();
    await _persist();
    unawaited(_run(id));
  }

  Future<void> cancel(String id) async {
    final task = _tasks[id];
    if (task != null) {
      task.stopped = true;
      task.canceled = true;
      task.client.close();
    }
    final index = _records.indexWhere((r) => r.id == id);
    if (index < 0) return;
    final record = _records[index];
    if (record.localPath != null) {
      final file = File(record.localPath!);
      if (await file.exists()) await file.delete();
    }
    _update(
      id,
      status: DownloadRecord.canceled,
      progress: 0,
      downloadedBytes: 0,
      localPath: null,
      message: 'Canceled',
    );
    await _persist();
  }

  Future<void> retry(String id) async {
    final index = _records.indexWhere((r) => r.id == id);
    if (index < 0) return;
    final record = _records[index];
    if (record.status == DownloadRecord.running || record.status == DownloadRecord.queued) return;
    _records[index] = record.copyWith(status: DownloadRecord.queued, message: null);
    notifyListeners();
    await _persist();
    unawaited(_run(id));
  }

  Future<void> remove(String id) async {
    await cancel(id);
    _records.removeWhere((r) => r.id == id);
    _notificationKeys.remove(id);
    unawaited(_native.cancelDownloadNotification(id));
    await _persist();
    notifyListeners();
  }

  Future<String> install(String id) async {
    final index = _records.indexWhere((r) => r.id == id);
    if (index < 0) return 'Download record not found.';
    final record = _records[index];
    if (record.status != DownloadRecord.completed || record.localPath == null) {
      return 'Download is not complete yet.';
    }
    final path = record.localPath!;
    _pendingInstallId = id;

    if (!await _native.canInstallPackages()) {
      _update(id, message: 'Allow install permission to continue');
      installPermissionRequest.value = id;
      await _persist();
      return 'Allow MeowPack to install apps, then installation continues automatically.';
    }

    _update(id, message: 'Opening installer…');
    await _persist();
    final result = await _native.installApk(path);
    if (result == 'permission_required') {
      _update(id, message: 'Allow install permission to continue');
      installPermissionRequest.value = id;
      await _persist();
      return 'Allow MeowPack to install apps, then installation continues automatically.';
    }
    if (result == 'opening' || result == 'opened') {
      _update(id, status: DownloadRecord.completed, message: 'Installer opened');
      await _persist();
      return 'Installer opened. Confirm the installation on your device.';
    }
    if (result == 'busy') {
      _update(id, message: 'Another installation is already in progress');
      await _persist();
      return 'Another installation is already in progress.';
    }
    final message = result.startsWith('error:') ? 'Could not open the installer.' : result;
    _update(id, message: message);
    await _persist();
    return message;
  }

  /// Opens Android's permission screen for installing unknown apps. If the
  /// permission is already granted, installation starts immediately.
  Future<void> requestInstallPermission(String id) async {
    final index = _records.indexWhere((r) => r.id == id);
    if (index < 0) return;
    final record = _records[index];
    if (record.status != DownloadRecord.completed || record.localPath == null) return;
    _pendingInstallId = id;
    final started = await _native.requestInstallPermission(path: record.localPath);
    if (!started) {
      await install(id);
      return;
    }
    _update(id, message: 'Waiting for install permission…');
    await _persist();
  }

  Future<void> declineInstallPermission(String id) async {
    final index = _records.indexWhere((r) => r.id == id);
    if (index < 0) return;
    _update(id, message: 'Installation needs permission. Tap Install APK to allow.');
    _pendingInstallId = null;
    await _persist();
  }

  void _onInstallEvent(Map<String, dynamic> event) {
    final status = event['status']?.toString() ?? '';
    final path = event['path']?.toString();
    final message = event['message']?.toString();
    String? id;
    if (path != null && path.isNotEmpty) {
      for (final record in _records) {
        if (record.localPath == path) {
          id = record.id;
          break;
        }
      }
    }
    id ??= _pendingInstallId;
    if (id == null) return;
    switch (status) {
      case 'opening':
      case 'confirm':
        AppHaptics.tap();
        _update(id, message: 'Installer opened');
      case 'installed':
        AppHaptics.success();
        _update(id, message: 'Installed');
        _pendingInstallId = null;
        clearInstallPermissionRequest(id);
      case 'permission_denied':
        AppHaptics.tap();
        _update(id, message: 'Installation permission was not granted.');
        _pendingInstallId = null;
        clearInstallPermissionRequest(id);
      case 'missing_file':
        AppHaptics.error();
        _update(id, message: 'The APK file is missing. Download it again.');
      case 'busy':
        AppHaptics.tap();
        _update(id, message: 'Another installation is already in progress');
      case 'failed':
        AppHaptics.error();
        _update(id, message: message?.isNotEmpty == true ? message! : 'Installation failed.');
        _pendingInstallId = null;
      default:
        return;
    }
    unawaited(_persist());
  }

  Future<bool> openInstalled(String packageName) => _native.openInstalled(packageName);

  Future<void> markInstalled(String id) async {
    _update(id, status: DownloadRecord.completed, message: 'Installed');
    await _persist();
  }

  Future<int?> installedVersionCode(String packageName) =>
      _native.installedVersionCode(packageName);

  String _friendly(Object error) {
    final text = error.toString().toLowerCase();
    if (text.contains('socket') || text.contains('network')) return 'Network error. Check your connection.';
    if (text.contains('integrity')) return 'Downloaded file failed integrity verification.';
    if (text.contains('not a valid apk')) return 'Downloaded file is not a valid APK.';
    if (text.contains('not trusted')) return 'Download source is not trusted.';
    return 'Download failed. Please try again.';
  }
}
