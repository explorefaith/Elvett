import 'package:meowpack/core/theme/app_theme.dart';
import 'package:meowpack/data/models/studio_models.dart';
import 'package:meowpack/ui/screens/web_to_apk/studio_panels.dart';
import 'package:meowpack/ui/screens/web_to_apk/web_to_apk_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/fixtures.dart';

StudioAnalysis _analysis() => const StudioAnalysis(
      ok: true,
      selectedEntry: 'index.html',
      recommendedEntry: 'index.html',
      entryPoints: ['index.html'],
      counts: StudioAnalysisCounts(
        files: 3,
        bytes: 1200,
        html: 1,
        css: 1,
        js: 1,
        images: 0,
        fonts: 0,
        audio: 0,
        video: 0,
        data: 0,
        other: 0,
      ),
      totalFiles: 3,
      totalBytes: 1200,
      files: [
        StudioAnalysisFile(path: 'index.html', size: 500),
        StudioAnalysisFile(path: 'style.css', size: 200),
        StudioAnalysisFile(path: 'script.js', size: 500),
      ],
      filesTruncated: false,
      externalResources: [],
      externalDomains: [],
      missingResources: [],
      unsupportedApis: [],
      offlineReady: true,
      internetRecommended: false,
      issues: [
        StudioIssue(
          severity: 'info',
          code: 'note',
          title: 'All local files resolved',
          detail: 'The project can run offline.',
        ),
      ],
    );

StudioBuildJob _job(String status) => StudioBuildJob.fromJson({
      'id': 'job-1',
      'projectName': 'MyGame',
      'projectFilename': 'MyGame.zip',
      'entryPath': 'index.html',
      'uploadSize': 2048,
      'config': {
        'name': 'My Game',
        'packageName': 'com.developer.mygame',
        'versionName': '1.0.0',
        'versionCode': 1,
        'developerName': 'Eyasin Arafat',
        'description': 'A game.',
        'themeColor': '#9A6B43',
        'backgroundColor': '#FFFFFF',
        'orientation': 'auto',
        'fullscreen': false,
        'statusBarVisible': true,
        'navBarBehavior': 'visible',
        'internetPermission': false,
        'keepScreenAwake': true,
        'showSplash': false,
        'entryPath': 'index.html',
      },
      'status': status,
      'stage': status == 'succeeded' ? 'completed' : status == 'failed' ? 'building' : 'resources',
      'progress': status == 'succeeded' ? 100 : 50,
      'logs': [
        {'at': '2026-12-29T10:00:00Z', 'level': 'info', 'message': 'Archive approved.'},
        {'at': '2026-12-29T10:00:10Z', 'level': 'info', 'message': 'BUILD SUCCESSFUL'},
      ],
      if (status == 'failed') 'errorMessage': 'Gradle build failed.',
      if (status == 'succeeded')
        'result': {
          'packageName': 'com.developer.mygame',
          'versionName': '1.0.0',
          'versionCode': 1,
          'minSdk': 24,
          'targetSdk': 34,
          'permissions': [],
          'architectures': [],
          'label': 'My Game',
          'entryPath': 'index.html',
          'sha256': 'a' * 64,
          'size': 33850,
          'durationMs': 24000,
          'builtAt': '2026-12-29T10:00:20Z',
        },
      'artifactSize': status == 'succeeded' ? 33850 : null,
      'apkPermissions': [],
      'attempts': 1,
      'hasIcon': false,
      'hasSplash': false,
      'downloadAvailable': status == 'succeeded',
      'createdAt': '2026-12-29T10:00:00Z',
      'updatedAt': '2026-12-29T10:00:20Z',
      'completedAt': status == 'succeeded' ? '2026-12-29T10:00:20Z' : null,
    });

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Size size = const Size(390, 844),
  double textScale = 1.0,
  bool scroll = true,
  bool settle = true,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(
    theme: buildThemeData(),
    builder: (context, widget) => MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
      child: widget!,
    ),
    home: scroll
        ? Scaffold(body: SingleChildScrollView(padding: const EdgeInsets.all(16), child: child))
        : child,
  ));
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump(const Duration(milliseconds: 120));
  }
}

void main() {
  setUpAll(() async {
    await loadAppFonts();
    await setUpTestServices(catalog: FakeCatalog(apps: const [], categories: sampleCategories()));
  });

  testWidgets('studio screen renders signed-out state at small sizes', (tester) async {
    for (final (size, scale) in [
      (const Size(280, 560), 1.0),
      (const Size(280, 560), 1.6),
      (const Size(390, 844), 1.0),
      (const Size(768, 1024), 1.3),
    ]) {
      await _pump(tester, const WebToApkScreen(), size: size, textScale: scale, scroll: false);
      expect(tester.takeException(), isNull, reason: '$size @$scale');
      expect(find.text('Web-to-APK Studio'), findsWidgets);
    }
  });

  testWidgets('analysis panel renders issues and entry point', (tester) async {
    await _pump(
      tester,
      StudioAnalysisPanel(
        analysis: _analysis(),
        zipName: 'MyGame.zip',
        zipSize: 4096,
        analyzing: false,
        onEntryChanged: (_) {},
        onChooseAnother: () {},
      ),
      size: const Size(390, 844),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('index.html'), findsWidgets);
    expect(find.text('All local files resolved'), findsOneWidget);
  });

  testWidgets('progress | result | history panels render on phone widths', (tester) async {
    await _pump(
      tester,
      StudioBuildProgressPanel(
        job: _job('failed'),
        onRetry: () {},
        onNewBuild: () {},
        retrying: false,
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('Building APK'), findsWidgets);

    await _pump(
      tester,
      StudioBuildResultPanel(
        job: _job('succeeded'),
        iconPreviewUrl: null,
        localIconBytes: null,
        downloading: false,
        rebuilding: false,
        onDownload: () {},
        onRebuild: () {},
        onPublish: () {},
        onNewBuild: () {},
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('Download APK & install'), findsOneWidget);

    await _pump(
      tester,
      StudioHistoryPanel(
        builds: [
          StudioBuildSummary(
            id: 'job-1',
            projectName: 'MyGame',
            appName: 'My Game',
            packageName: 'com.developer.mygame',
            versionName: '1.0.0',
            versionCode: 1,
            status: 'succeeded',
            stage: 'completed',
            progress: 100,
            artifactSize: 33850,
            durationMs: 24000,
            hasIcon: false,
            downloadAvailable: true,
            createdAt: DateTime.utc(2026, 12, 29),
            updatedAt: DateTime.utc(2026, 12, 29),
            completedAt: DateTime.utc(2026, 12, 29),
          ),
        ],
        loading: false,
        onRefresh: () {},
        onView: (_) {},
        onDownload: (_) {},
        onRebuild: (_) {},
        onDelete: (_) {},
        onNewBuild: () {},
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('My Game'), findsOneWidget);
  });
}
