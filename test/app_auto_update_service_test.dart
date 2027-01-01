import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meowpack/core/native_bridge.dart';
import 'package:meowpack/data/models/models.dart';
import 'package:meowpack/data/repositories/app_auto_update_service.dart';
import 'package:meowpack/data/repositories/catalog_repository.dart';
import 'package:meowpack/data/repositories/download_controller.dart';
import 'package:meowpack/data/repositories/wishlist_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fixtures.dart';

const _sha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const _apkUrl = 'https://github.com/example/demo/releases/download/v2.0.0/demo.apk';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('com.elvett.app/native');

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async => null);
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  Map<String, dynamic> recordJson({
    String id = 'dl-1',
    String applicationId = 'app-1',
    String packageName = 'com.example.demo',
    int versionCode = 5,
    String status = DownloadRecord.completed,
    String? localPath = '/tmp/missing-old.apk',
  }) {
    return {
      'id': id,
      'application_id': applicationId,
      'app_name': 'Demo App',
      'icon_url': '',
      'package_name': packageName,
      'version_name': '1.0.0',
      'version_code': versionCode,
      'asset_url': _apkUrl,
      'sha256': _sha,
      'size_bytes': 1000,
      'local_path': localPath,
      'status': status,
      'progress': 1.0,
      'downloaded_bytes': 1000,
      'message': 'Installed',
      'created_at': DateTime(2026, 1, 1).toIso8601String(),
    };
  }

  Application makeApp({int versionCode = 20, String? sha = _sha}) {
    final payload = appPayload(id: 'app-1', name: 'Demo App', packageName: 'com.example.demo');
    payload['version_code'] = versionCode;
    payload['version_name'] = '2.0.0';
    payload['sha256'] = sha;
    return Application.fromJson(payload);
  }

  ApplicationVersion makeVersion({
    int versionCode = 20,
    String url = _apkUrl,
    String? sha = _sha,
    bool current = true,
  }) {
    return ApplicationVersion(
      id: 'ver-20',
      applicationId: 'app-1',
      versionName: '2.0.0',
      versionCode: versionCode,
      minSdk: 26,
      downloadSize: 1000,
      sha256: sha,
      downloadUrl: url,
      isCurrent: current,
    );
  }

  Future<DownloadController> downloadsWith({
    bool enabled = true,
    List<Map<String, dynamic>> records = const [],
    Map<String, dynamic> extra = const {},
  }) async {
    SharedPreferences.setMockInitialValues({
      'meowpack_auto_update_enabled': enabled,
      'elvett_downloads': jsonEncode(records),
      ...extra,
    });
    final prefs = await SharedPreferences.getInstance();
    final controller = DownloadController(NativeBridge(), prefs);
    await controller.load();
    return controller;
  }

  Future<AppAutoUpdateService> service({
    required DownloadController downloads,
    required Future<int?> Function(String packageName) installedVersionCode,
    Future<Application?> Function(String id)? fetchApplication,
    Future<List<ApplicationVersion>> Function(String id)? fetchVersions,
    Future<String?> Function(Application app, ApplicationVersion version, String sha256)? enqueue,
    List<String>? recorded,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    return AppAutoUpdateService(
      native: NativeBridge(),
      catalog: CatalogRepository(null, WishlistStore()),
      downloads: downloads,
      prefs: prefs,
      androidOverride: true,
      deviceInfo: () async => const DeviceInfo(sdkInt: 35, abis: ['arm64-v8a'], versionName: '0.6.7'),
      installedVersionCode: installedVersionCode,
      fetchApplication: fetchApplication ?? (_) async => makeApp(),
      fetchVersions: fetchVersions ?? (_) async => [makeVersion()],
      recordDownload: (appId, versionId) async => recorded?.add('$appId:$versionId'),
      enqueue: enqueue,
    );
  }

  test('does nothing until the user enables auto-update', () async {
    final downloads = await downloadsWith(
      enabled: false,
      records: [recordJson()],
    );
    var fetched = false;
    final controller = await service(
      downloads: downloads,
      installedVersionCode: (_) async => 5,
      fetchApplication: (_) async {
        fetched = true;
        return makeApp();
      },
    );

    expect(controller.enabled, isFalse);
    await controller.checkForUpdates(force: true);
    expect(fetched, isFalse);
    expect(downloads.records, hasLength(1));
    controller.dispose();
  });

  test('replaces an older record and queues the newer verified release', () async {
    final downloads = await downloadsWith(records: [recordJson()]);
    final queued = <String>[];
    final recorded = <String>[];
    final controller = await service(
      downloads: downloads,
      installedVersionCode: (_) async => 5,
      enqueue: (app, version, sha) async {
        queued.add('${app.id}:${version.id}:$sha');
        return null;
      },
      recorded: recorded,
    );

    await controller.checkForUpdates(force: true);

    expect(queued, ['app-1:ver-20:$_sha']);
    expect(recorded, contains('app-1:ver-20'));
    expect(downloads.records.where((r) => r.applicationId == 'app-1'), isEmpty);
    controller.dispose();
  });

  test('skips apps that are already up to date or not installed', () async {
    final downloads = await downloadsWith(records: [recordJson()]);
    var queued = 0;
    final upToDate = await service(
      downloads: downloads,
      installedVersionCode: (_) async => 20,
      enqueue: (_, __, ___) async {
        queued += 1;
        return null;
      },
    );
    await upToDate.checkForUpdates(force: true);
    expect(queued, 0);
    upToDate.dispose();

    final missing = await service(
      downloads: downloads,
      installedVersionCode: (_) async => null,
      enqueue: (_, __, ___) async {
        queued += 1;
        return null;
      },
    );
    await missing.checkForUpdates(force: true);
    expect(queued, 0);
    missing.dispose();
  });

  test('refuses releases without a valid SHA-256 checksum', () async {
    final downloads = await downloadsWith(records: [recordJson()]);
    var queued = 0;
    final controller = await service(
      downloads: downloads,
      installedVersionCode: (_) async => 5,
      fetchApplication: (_) async => makeApp(sha: ''),
      fetchVersions: (_) async => [makeVersion(sha: '')],
      enqueue: (_, __, ___) async {
        queued += 1;
        return null;
      },
    );
    await controller.checkForUpdates(force: true);
    expect(queued, 0);
    expect(downloads.records, hasLength(1));
    controller.dispose();
  });

  test('does not duplicate an update that is already downloading', () async {
    final downloads = await downloadsWith(
      records: [recordJson(versionCode: 20, status: DownloadRecord.running)],
    );
    var queued = 0;
    final controller = await service(
      downloads: downloads,
      installedVersionCode: (_) async => 5,
      enqueue: (_, __, ___) async {
        queued += 1;
        return null;
      },
    );
    await controller.checkForUpdates(force: true);
    expect(queued, 0);
    expect(downloads.records, hasLength(1));
    controller.dispose();
  });

  test('keeps tracking installed apps after their download record is removed', () async {
    final downloads = await downloadsWith(records: [recordJson()]);
    var queued = 0;
    final controller = await service(
      downloads: downloads,
      installedVersionCode: (_) async => 5,
      enqueue: (_, __, ___) async {
        queued += 1;
        return null;
      },
    );
    await controller.checkForUpdates(force: true);
    expect(queued, 1);
    expect(downloads.records.where((r) => r.applicationId == 'app-1'), isEmpty);
    await controller.checkForUpdates(force: true);
    expect(queued, 2);
    controller.dispose();
  });

  test('setEnabled persists consent, runs a check, and throttles repeats', () async {
    final downloads = await downloadsWith(
      enabled: false,
      records: [recordJson()],
    );
    var fetches = 0;
    final controller = await service(
      downloads: downloads,
      installedVersionCode: (_) async => 5,
      fetchApplication: (_) async {
        fetches += 1;
        return makeApp();
      },
      enqueue: (_, __, ___) async => null,
    );

    await controller.setEnabled(true);
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(controller.enabled, isTrue);
    expect(fetches, 1);

    await controller.checkForUpdates();
    expect(fetches, 1);

    await controller.setEnabled(false);
    expect(controller.enabled, isFalse);
    controller.dispose();
  });
}
