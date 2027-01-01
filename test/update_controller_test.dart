import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:meowpack/core/native_bridge.dart';
import 'package:meowpack/data/repositories/download_controller.dart';
import 'package:meowpack/data/repositories/update_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _sha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

String _releasesJson({
  String tag = 'v0.6.8',
  String apkName = 'MeowPack-0.6.8.apk',
  String? body = 'MeowPack 0.6.8\n- SHA-256: $_sha',
  bool draft = false,
  bool prerelease = false,
}) {
  return jsonEncode([
    {
      'tag_name': tag,
      'name': 'MeowPack ${tag.replaceFirst('v', '')}',
      'draft': draft,
      'prerelease': prerelease,
      'body': body,
      'assets': [
        {
          'name': apkName,
          'browser_download_url':
              'https://github.com/explorefaith/MeowPack/releases/download/$tag/$apkName',
          'size': 1024,
        },
      ],
    },
  ]);
}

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

  test('compareAppVersions orders dotted and v-prefixed versions', () {
    expect(compareAppVersions('0.6.8', '0.6.7'), greaterThan(0));
    expect(compareAppVersions('0.6.7', '0.6.8'), lessThan(0));
    expect(compareAppVersions('v0.6.8', '0.6.8'), 0);
    expect(compareAppVersions('0.6.10', '0.6.9'), greaterThan(0));
    expect(compareAppVersions('1.0', '1.0.0'), 0);
    expect(compareAppVersions('0.6.8+15', '0.6.7+14'), greaterThan(0));
    expect(compareAppVersions('nightly', '0.6.7'), 0);
  });

  test('parseLatestRelease picks the first published APK with a checksum', () {
    final parsed = parseLatestRelease(_releasesJson());
    expect(parsed, isNotNull);
    expect(parsed!.version, '0.6.8');
    expect(parsed.sha256, _sha);
    expect(parsed.sizeBytes, 1024);
    expect(parsed.apkUrl, contains('MeowPack-0.6.8.apk'));
  });

  test('parseLatestRelease skips drafts, prereleases and checksum-less releases', () {
    expect(parseLatestRelease(_releasesJson(draft: true)), isNull);
    expect(parseLatestRelease(_releasesJson(prerelease: true)), isNull);
    expect(parseLatestRelease(_releasesJson(body: 'no checksum here')), isNull);
    expect(parseLatestRelease('not json'), isNull);
  });

  test('parseLatestRelease falls back to the GitHub asset digest', () {
    final body = jsonEncode([
      {
        'tag_name': 'v0.6.9',
        'draft': false,
        'prerelease': false,
        'body': '',
        'assets': [
          {
            'name': 'MeowPack-0.6.9.apk',
            'browser_download_url':
                'https://github.com/explorefaith/MeowPack/releases/download/v0.6.9/MeowPack-0.6.9.apk',
            'size': 2048,
            'digest': 'sha256:$_sha',
          },
        ],
      },
    ]);
    final parsed = parseLatestRelease(body);
    expect(parsed, isNotNull);
    expect(parsed!.version, '0.6.9');
    expect(parsed.sha256, _sha);
  });

  test('checkForUpdate starts an update when a newer release exists', () async {
    final prefs = await SharedPreferences.getInstance();
    final downloads = DownloadController(NativeBridge(), prefs);
    var requests = 0;
    final started = <AppUpdateInfo>[];
    final controller = UpdateController(
      prefs: prefs,
      native: NativeBridge(),
      downloads: downloads,
      currentVersion: () async => '0.6.7',
      clientFactory: () => MockClient((request) async {
        requests += 1;
        expect(request.headers['User-Agent'], 'MeowPack-Android');
        return http.Response(_releasesJson(), 200);
      }),
      startUpdate: (update) async => started.add(update),
    );

    final update = await controller.checkForUpdate(force: true);
    expect(update, isNotNull);
    expect(update!.version, '0.6.8');
    expect(started, hasLength(1));
    expect(started.single.sha256, _sha);
    expect(controller.availableUpdate?.version, '0.6.8');

    // A second check within the throttle window reuses the cached answer.
    final cached = await controller.checkForUpdate();
    expect(cached?.version, '0.6.8');
    expect(requests, 1);
    controller.dispose();
  });

  test('checkForUpdate does nothing when the installed version is current', () async {
    final prefs = await SharedPreferences.getInstance();
    final downloads = DownloadController(NativeBridge(), prefs);
    var startedCount = 0;
    final controller = UpdateController(
      prefs: prefs,
      native: NativeBridge(),
      downloads: downloads,
      currentVersion: () async => '0.6.8',
      fetchLatest: (_) async => const AppUpdateInfo(
        tag: 'v0.6.8',
        version: '0.6.8',
        apkUrl: 'https://github.com/explorefaith/MeowPack/releases/download/v0.6.8/MeowPack-0.6.8.apk',
        sha256: _sha,
        sizeBytes: 1024,
      ),
      startUpdate: (_) async => startedCount += 1,
    );

    expect(await controller.checkForUpdate(force: true), isNull);
    expect(startedCount, 0);
    expect(controller.availableUpdate, isNull);
    controller.dispose();
  });

  test('checkForUpdate stays quiet when the release check fails', () async {
    final prefs = await SharedPreferences.getInstance();
    final downloads = DownloadController(NativeBridge(), prefs);
    final controller = UpdateController(
      prefs: prefs,
      native: NativeBridge(),
      downloads: downloads,
      currentVersion: () async => '0.6.7',
      clientFactory: () => MockClient((_) async => http.Response('rate limited', 403)),
    );

    expect(await controller.checkForUpdate(force: true), isNull);
    expect(controller.availableUpdate, isNull);
    controller.dispose();
  });

  test('enqueueUpdate rejects untrusted hosts and missing checksums', () async {
    final prefs = await SharedPreferences.getInstance();
    final downloads = DownloadController(NativeBridge(), prefs);

    final untrusted = await downloads.enqueueUpdate(
      versionName: '0.6.8',
      assetUrl: 'https://evil.example/MeowPack.apk',
      sha256: _sha,
      sizeBytes: 1024,
    );
    expect(untrusted, contains('not from a trusted'));

    final noChecksum = await downloads.enqueueUpdate(
      versionName: '0.6.8',
      assetUrl: 'https://github.com/explorefaith/MeowPack/releases/download/v0.6.8/MeowPack-0.6.8.apk',
      sha256: '',
      sizeBytes: 1024,
    );
    expect(noChecksum, contains('checksum'));
    expect(downloads.records, isEmpty);
  });
}
