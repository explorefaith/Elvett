import 'dart:convert';

import 'package:meowpack/core/native_bridge.dart';
import 'package:meowpack/data/models/models.dart';
import 'package:meowpack/data/repositories/download_controller.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('com.elvett.app/native');
  late List<MethodCall> calls;
  late bool canInstall;
  late bool permissionStarted;

  setUp(() {
    calls = [];
    canInstall = false;
    permissionStarted = true;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'canInstallPackages':
          return canInstall;
        case 'requestInstallPermission':
          return permissionStarted;
        case 'installApk':
          return 'opening';
      }
      return null;
    });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null);
  });

  Future<DownloadController> controllerWithCompletedRecord() async {
    SharedPreferences.setMockInitialValues({
      'elvett_downloads': jsonEncode([
        {
          'id': 'dl-1',
          'application_id': 'app-1',
          'app_name': 'Demo App',
          'icon_url': '',
          'package_name': 'com.example.demo',
          'version_name': '1.2.3',
          'version_code': 12,
          'asset_url': 'https://github.com/example/demo/releases/download/v1.2.3/demo.apk',
          'sha256': 'a' * 64,
          'size_bytes': 1000,
          'local_path': '/tmp/demo.apk',
          'status': DownloadRecord.completed,
          'progress': 1.0,
          'downloaded_bytes': 1000,
          'message': 'Ready to install',
          'created_at': DateTime(2026, 1, 1).toIso8601String(),
        }
      ]),
    });
    final prefs = await SharedPreferences.getInstance();
    final controller = DownloadController(NativeBridge(), prefs);
    await controller.load();
    return controller;
  }

  test('install asks for permission when unknown-app installation is not allowed', () async {
    final controller = await controllerWithCompletedRecord();
    final message = await controller.install('dl-1');
    expect(message, contains('Allow MeowPack'));
    expect(controller.installPermissionRequest.value, 'dl-1');
    expect(controller.records.single.message, 'Allow install permission to continue');
    expect(calls.map((c) => c.method), contains('canInstallPackages'));
    controller.dispose();
  });

  test('requestInstallPermission opens Android settings and waits for the grant', () async {
    final controller = await controllerWithCompletedRecord();
    await controller.requestInstallPermission('dl-1');
    expect(calls.any((c) => c.method == 'requestInstallPermission'), isTrue);
    expect(controller.records.single.message, 'Waiting for install permission…');
    controller.dispose();
  });

  test('declining permission leaves a retryable message', () async {
    final controller = await controllerWithCompletedRecord();
    await controller.declineInstallPermission('dl-1');
    expect(controller.records.single.message, 'Installation needs permission. Tap Install APK to allow.');
    controller.dispose();
  });

  test('install opens the installer immediately when permission is already granted', () async {
    canInstall = true;
    final controller = await controllerWithCompletedRecord();
    final message = await controller.install('dl-1');
    expect(message, contains('Installer opened'));
    expect(controller.records.single.message, 'Installer opened');
    expect(calls.any((c) => c.method == 'installApk'), isTrue);
    controller.dispose();
  });

  test('download progress notifications mirror status, progress and installer events', () async {
    canInstall = true;
    final controller = await controllerWithCompletedRecord();
    await controller.install('dl-1');
    await Future<void>.delayed(Duration.zero);
    final progressCalls = calls.where((c) => c.method == 'showDownloadNotification').toList();
    expect(progressCalls, isNotEmpty);
    final last = Map<String, dynamic>.from(progressCalls.last.arguments as Map);
    expect(last['id'], 'dl-1');
    expect(last['title'], 'Demo App ready to install');
    expect(last['text'], 'Installer opened');
    expect(last['progress'], 100);
    expect(last['ongoing'], false);

    await controller.pause('dl-1');
    await Future<void>.delayed(Duration.zero);
    final paused = calls.where((c) => c.method == 'showDownloadNotification').last.arguments as Map;
    expect(paused['title'], 'Download paused');
    expect(paused['text'], 'Demo App · 100%');

    await controller.remove('dl-1');
    await Future<void>.delayed(Duration.zero);
    expect(
      calls.any((c) => c.method == 'cancelDownloadNotification' && (c.arguments as Map)['id'] == 'dl-1'),
      isTrue,
    );
    controller.dispose();
  });

  test('native install events update the download record', () async {
    final controller = await controllerWithCompletedRecord();
    const codec = StandardMethodCodec();
    Future<void> emit(Map<String, dynamic> event) async {
      await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.handlePlatformMessage(
        channel.name,
        codec.encodeMethodCall(MethodCall('installEvent', event)),
        (_) {},
      );
    }

    await emit({'status': 'installed', 'path': '/tmp/demo.apk'});
    expect(controller.records.single.message, 'Installed');
    await emit({
      'status': 'failed',
      'path': '/tmp/demo.apk',
      'message': 'Not enough storage to install this app.',
    });
    expect(controller.records.single.message, 'Not enough storage to install this app.');
    controller.dispose();
  });
}
