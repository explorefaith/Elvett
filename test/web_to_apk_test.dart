import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:meowpack/data/models/studio_models.dart';
import 'package:meowpack/data/web_to_apk/image_prep.dart';
import 'package:meowpack/data/web_to_apk/project_analyzer.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;

Uint8List buildZip(Map<String, String> files) {
  final archive = Archive();
  files.forEach((name, content) => archive.add(ArchiveFile.string(name, content)));
  return Uint8List.fromList(ZipEncoder().encode(archive));
}

void main() {
  test('analyzes a wrapped web project and flags issues', () {
    final bytes = buildZip({
      'MyGame/index.html': '''
<!doctype html><html><head><link rel="stylesheet" href="style.css"></head>
<body><canvas id="c"></canvas><img src="assets/missing.png">
<script src="https://cdn.example.com/lib.js"></script>
<script>navigator.geolocation.getCurrentPosition(() => {});</script>
</body></html>''',
      'MyGame/style.css': 'body { background: url(assets/bg.png); }',
      'MyGame/assets/logo.png': 'fake',
      'MyGame/about.html': '<html></html>',
    });
    final result = analyzeStudioZip(bytes);
    expect(result.selectedEntry, 'index.html');
    expect(result.entryPoints, containsAll(['index.html', 'about.html']));
    expect(result.totalFiles, 4);
    expect(result.counts.html, 2);
    expect(result.counts.css, 1);
    expect(result.counts.images, 1);
    expect(result.missingResources.map((m) => m.reference), containsAll(['assets/missing.png', 'assets/bg.png']));
    expect(result.externalDomains, contains('cdn.example.com'));
    expect(result.issues.any((i) => i.code == 'unsupported_api:geolocation'), isTrue);
    expect(result.issues.any((i) => i.code == 'external_resources'), isTrue);
    expect(result.offlineReady, isFalse);
  });

  test('supports selecting a custom nested entry point', () {
    final bytes = buildZip({
      'site/index.html': '<html></html>',
      'site/game/start.html': '<html><link rel="stylesheet" href="../style.css"></html>',
      'site/style.css': 'body{}',
    });
    final result = analyzeStudioZip(bytes, preferredEntry: 'game/start.html');
    expect(result.selectedEntry, 'game/start.html');
    expect(result.missingResources, isEmpty);
  });

  test('rejects unsafe archive paths and missing entries', () {
    final unsafe = buildZip({'../evil.txt': 'x', 'index.html': '<html></html>'});
    expect(() => analyzeStudioZip(unsafe), throwsA(isA<StudioAnalysisException>()));

    final noHtml = buildZip({'style.css': 'body{}'});
    expect(() => analyzeStudioZip(noHtml), throwsA(isA<StudioAnalysisException>()));
  });

  test('config validation matches server rules', () {
    final valid = StudioConfig.defaults('Eyasin Arafat').copyWith(
      name: 'My Game',
      packageName: 'com.developer.mygame',
      description: 'A sample project.',
    );
    expect(validateStudioConfig(valid), isEmpty);
    expect(validateStudioConfig(valid.copyWith(packageName: 'not-a-package')), isNotEmpty);
    expect(validateStudioConfig(valid.copyWith(packageName: 'com.elvett.app')), isNotEmpty);
    expect(validateStudioConfig(valid.copyWith(themeColor: 'red')), isNotEmpty);
    expect(validateStudioConfig(valid.copyWith(versionCode: 0)), isNotEmpty);
  });

  test('prepares PNG images with size limits', () async {
    final source = img.Image(width: 160, height: 100);
    img.fill(source, color: img.ColorRgb8(154, 107, 67));
    final input = Uint8List.fromList(img.encodePng(source));
    final prepared = await prepareStudioPng(input: input, maxDimension: 80, maxBytes: 1024 * 1024, label: 'Icon');
    expect(prepared.width, 80);
    expect(prepared.height, 50);
    expect(prepared.bytes.take(4), [0x89, 0x50, 0x4E, 0x47]);
    await expectLater(
      prepareStudioPng(input: Uint8List.fromList([1, 2, 3]), maxDimension: 80, maxBytes: 1024, label: 'Icon'),
      throwsA(isA<StudioImageException>()),
    );
  });
}
