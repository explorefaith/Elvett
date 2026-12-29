import 'dart:convert';
import 'dart:isolate';
import 'dart:typed_data';

import 'package:archive/archive.dart';

import '../models/studio_models.dart';

class StudioAnalysisException implements Exception {
  StudioAnalysisException(this.message);
  final String message;

  @override
  String toString() => message;
}

const int maxStudioZipBytes = 50 * 1024 * 1024;
const int maxStudioUncompressedBytes = 250 * 1024 * 1024;
const int maxStudioFiles = 5000;
const int maxStudioSingleFileBytes = 25 * 1024 * 1024;
const int maxStudioIconBytes = 2 * 1024 * 1024;
const int maxStudioSplashBytes = 6 * 1024 * 1024;
const int _maxTextFileBytes = 512 * 1024;
const int _maxTotalTextBytes = 10 * 1024 * 1024;
const int _maxReadableFileBytes = 4 * 1024 * 1024;

final RegExp _tagPattern = RegExp(
  r'<(script|link|img|source|video|audio|iframe|embed|input|track|a|object)\b([^>]*?)>',
  caseSensitive: false,
  dotAll: true,
);
final RegExp _attrPattern = RegExp(
  r'''\b(src|href|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))''',
  caseSensitive: false,
);
final RegExp _inlineStylePattern = RegExp(r'''\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')''', caseSensitive: false);
final RegExp _styleBlockPattern = RegExp(r'<style\b[^>]*>([\s\S]*?)</style>', caseSensitive: false);
final RegExp _inlineScriptPattern = RegExp(
  r'<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)</script>',
  caseSensitive: false,
);
final RegExp _cssUrlPattern = RegExp(
  r'''url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]+))\s*\)''',
  caseSensitive: false,
);
final RegExp _cssImportPattern = RegExp(
  r'''@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^'")\s;]+))''',
  caseSensitive: false,
);
final RegExp _httpUrlPattern = RegExp(r'''https?://[^\s"'`)<>\\)]+''', caseSensitive: false);

const List<String> _ignoredUrlPrefixes = [
  'http://www.w3.org/',
  'https://www.w3.org/',
  'http://schemas.android.com/',
  'http://ns.adobe.com/',
  'http://www.apple.com/',
  'http://purl.org/',
];

const List<Map<String, String>> _unsupportedApis = [
  {
    'code': 'geolocation',
    'label': 'Geolocation',
    'pattern': r'navigator\.geolocation',
    'detail':
        'GPS and location services are not granted to packaged WebView apps. Location features were left in place but will be denied at runtime.',
  },
  {
    'code': 'camera_microphone',
    'label': 'Camera and microphone',
    'pattern': r'getUserMedia|navigator\.mediaDevices',
    'detail':
        'This wrapper does not request camera or microphone permission, so getUserMedia calls are rejected. Your code is unchanged.',
  },
  {
    'code': 'webusb',
    'label': 'WebUSB',
    'pattern': r'navigator\.usb\b',
    'detail': 'WebUSB is not available in Android WebView. USB features will not connect.',
  },
  {
    'code': 'webbluetooth',
    'label': 'Web Bluetooth',
    'pattern': r'navigator\.bluetooth\b',
    'detail': 'Web Bluetooth is not available in Android WebView. Bluetooth features will not connect.',
  },
  {
    'code': 'webserial',
    'label': 'Web Serial',
    'pattern': r'navigator\.serial\b',
    'detail': 'Web Serial is not available in Android WebView. Serial device features will not connect.',
  },
  {
    'code': 'webhid',
    'label': 'WebHID',
    'pattern': r'navigator\.hid\b',
    'detail': 'WebHID is not available in Android WebView. HID device features will not connect.',
  },
  {
    'code': 'webnfc',
    'label': 'Web NFC',
    'pattern': r'NDEFReader|navigator\.nfc\b',
    'detail': 'Web NFC is not available in Android WebView. NFC features will not scan tags.',
  },
  {
    'code': 'webxr',
    'label': 'WebXR',
    'pattern': r'navigator\.xr\b',
    'detail': 'WebXR is not available in this WebView wrapper. VR/AR features will not start.',
  },
  {
    'code': 'notifications',
    'label': 'Web Notifications',
    'pattern': r'Notification\.requestPermission|new\s+Notification\s*\(',
    'detail':
        'Browser push notifications are not wired to Android notifications. The code runs but permission requests and notifications are unavailable.',
  },
  {
    'code': 'payment_request',
    'label': 'Payment Request API',
    'pattern': r'new\s+PaymentRequest\s*\(',
    'detail': 'Payment Request is not available in this WebView wrapper. Checkout flows based on it will not open.',
  },
  {
    'code': 'shared_array_buffer',
    'label': 'SharedArrayBuffer / cross-origin isolation',
    'pattern': r'SharedArrayBuffer',
    'detail':
        'Cross-origin isolation is not enabled, so SharedArrayBuffer may be unavailable. Threaded WASM that depends on it may fail.',
  },
];

String _extensionOf(String path) {
  final lower = path.toLowerCase();
  final slash = lower.lastIndexOf('/');
  final dot = lower.lastIndexOf('.');
  if (dot <= slash || dot < 0) return '';
  return lower.substring(dot + 1);
}

String _categoryOf(String path) {
  final ext = _extensionOf(path);
  if (ext == 'html' || ext == 'htm') return 'html';
  if (ext == 'css') return 'css';
  if (const ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx'].contains(ext)) return 'js';
  if (const ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'avif'].contains(ext)) return 'images';
  if (const ['woff', 'woff2', 'ttf', 'otf', 'eot'].contains(ext)) return 'fonts';
  if (const ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus'].contains(ext)) return 'audio';
  if (const ['mp4', 'webm', 'ogv', 'mov', 'm4v'].contains(ext)) return 'video';
  if (const ['json', 'xml', 'txt', 'csv', 'map', 'wasm', 'glb', 'gltf', 'webmanifest'].contains(ext)) return 'data';
  return 'other';
}

bool _isTextFile(String path) => const [
      'html',
      'htm',
      'css',
      'js',
      'mjs',
      'cjs',
      'json',
      'svg',
      'xml',
      'txt',
      'csv',
      'map',
      'webmanifest',
    ].contains(_extensionOf(path));

bool _isJunkPath(String name) {
  if (name.startsWith('__MACOSX/')) return true;
  final base = name.split('/').last;
  return base == '.DS_Store' || base == 'Thumbs.db';
}

String? _safeZipPath(String raw) {
  if (raw.isEmpty || raw.contains('\u0000') || raw.contains('\\')) return null;
  if (raw.startsWith('/') || RegExp(r'^[A-Za-z]:').hasMatch(raw)) return null;
  final parts = raw.split('/').where((part) => part.isNotEmpty && part != '.').toList();
  if (parts.isEmpty) return null;
  if (parts.any((part) => part == '..' || part.contains(':'))) return null;
  if (parts.length > 24) return null;
  return parts.join('/');
}

bool _isIgnoredUrl(String url) => _ignoredUrlPrefixes.any((prefix) => url.startsWith(prefix));

String _safeDecode(String value) {
  try {
    return Uri.decodeComponent(value);
  } catch (_) {
    return value;
  }
}

String _normalizeRelative(String fromFile, String reference) {
  final pathPart = reference.split('#').first.split('?').first.trim();
  final clean = pathPart.replaceFirst(RegExp(r'^\./+'), '');
  if (clean.isEmpty) return '';
  final baseParts = fromFile.split('/')..removeLast();
  final parts = clean.startsWith('/')
      ? clean.replaceFirst(RegExp(r'^/+'), '').split('/')
      : [...baseParts, ...clean.split('/')];
  final out = <String>[];
  for (final part in parts) {
    if (part.isEmpty || part == '.') continue;
    if (part == '..') {
      if (out.isEmpty) return '';
      out.removeLast();
      continue;
    }
    out.add(part);
  }
  return out.join('/');
}

bool _isExternal(String value) =>
    RegExp(r'^https?://', caseSensitive: false).hasMatch(value) || value.startsWith('//');

class _Analyzer {
  _Analyzer(this.files, this.fileMap, this.readText);
  final List<StudioAnalysisFile> files;
  final Map<String, ArchiveFile> fileMap;
  final String? Function(String path) readText;

  final List<_Reference> references = [];
  final Map<String, StudioExternalResource> externalMap = {};
  final Map<String, StudioUnsupportedApi> apiHits = {};
  final List<StudioIssue> issues = [];
  final Set<String> _issueKeys = {};
  final Set<String> fileSet = {};

  void addIssue(StudioIssue issue) {
    final key = '${issue.code}|${issue.file ?? ''}|${issue.title}';
    if (_issueKeys.add(key)) issues.add(issue);
  }

  void addExternal(String rawUrl, String fromFile, String kind) {
    final url = rawUrl.startsWith('//') ? 'https:$rawUrl' : rawUrl;
    if (_isIgnoredUrl(url) || url.contains('www.w3.org')) return;
    final clean = url.length > 300 ? url.substring(0, 300) : url;
    if (externalMap.containsKey(clean)) return;
    var domain = '';
    try {
      domain = Uri.parse(clean).host.toLowerCase();
    } catch (_) {
      domain = '';
    }
    externalMap[clean] = StudioExternalResource(url: clean, domain: domain, file: fromFile.isEmpty ? null : fromFile, kind: kind);
  }

  void addReference(String reference, String fromFile) {
    if (_isExternal(reference) || reference.startsWith('#')) return;
    if (RegExp(r'^(?:data:|blob:|mailto:|tel:|sms:|javascript:|about:|intent:)', caseSensitive: false).hasMatch(reference)) {
      return;
    }
    final decoded = _safeDecode(reference).trim();
    if (decoded.isEmpty) return;
    if (decoded.startsWith('file:')) {
      addIssue(StudioIssue(
        severity: 'warning',
        code: 'file_urls',
        title: 'file:// references were found',
        detail: 'Replace ${decoded.length > 80 ? decoded.substring(0, 80) : decoded} with a relative path so it loads from the packaged app.',
        file: fromFile,
      ));
      return;
    }
    final resolved = _normalizeRelative(fromFile, decoded);
    if (resolved.isEmpty) return;
    references.add(_Reference(fromFile, decoded, resolved));
  }

  void scanCss(String content, String fromFile) {
    for (final match in _cssUrlPattern.allMatches(content)) {
      final value = (match.group(1) ?? match.group(2) ?? match.group(3) ?? '').trim();
      if (value.isEmpty || value.startsWith('{{') || value.contains(r'${') || value.contains('<%')) continue;
      if (_isExternal(value)) {
        addExternal(value, fromFile, 'asset');
      } else if (!RegExp(r'^(?:data:|blob:|about:|javascript:)', caseSensitive: false).hasMatch(value)) {
        addReference(value, fromFile);
      }
    }
    for (final match in _cssImportPattern.allMatches(content)) {
      final value = (match.group(1) ?? match.group(2) ?? match.group(3) ?? '').trim();
      if (value.isEmpty || value.startsWith('{{') || value.contains(r'${') || value.contains('<%')) continue;
      if (_isExternal(value)) {
        addExternal(value, fromFile, 'asset');
      } else if (!RegExp(r'^(?:data:|blob:)', caseSensitive: false).hasMatch(value)) {
        addReference(value, fromFile);
      }
    }
    for (final match in _httpUrlPattern.allMatches(content)) {
      addExternal(match.group(0) ?? '', fromFile, 'asset');
    }
  }

  void scanScript(String content, String fromFile) {
    for (final api in _unsupportedApis) {
      final pattern = RegExp(api['pattern']!);
      if (pattern.hasMatch(content)) {
        final code = api['code']!;
        if (!apiHits.containsKey(code)) {
          apiHits[code] = StudioUnsupportedApi(code: code, label: api['label']!, detail: api['detail']!);
          addIssue(StudioIssue(
            severity: 'warning',
            code: 'unsupported_api:$code',
            title: '${api['label']} is not available in the packaged WebView',
            detail: api['detail']!,
            file: fromFile,
          ));
        }
      }
    }
    if (RegExp(r'navigator\.serviceWorker|serviceWorker\.register\s*\(').hasMatch(content)) {
      addIssue(StudioIssue(
        severity: 'warning',
        code: 'service_worker',
        title: 'Service Worker code was found',
        detail:
            'Android WebView may not keep a service worker running, and the project is already packaged locally for offline use. The registration code is left unchanged; it may fail or do nothing.',
        file: fromFile,
      ));
    }
    if (RegExp(r'''\brequire\s*\(\s*['"][^'"]+['"]\s*\)|\bmodule\.exports\b|\b__dirname\b|\b__filename\b|\bprocess\.(?:env|argv|version|platform)\b''')
        .hasMatch(content)) {
      addIssue(StudioIssue(
        severity: 'warning',
        code: 'node_apis',
        title: 'Node.js / CommonJS APIs were found',
        detail:
            'require(), module.exports and process only work in a bundler, not in a browser WebView. Make sure the project is bundled into browser-ready JavaScript before building.',
        file: fromFile,
      ));
    }
    final bareImports = RegExp(r'''^\s*import\s+[^'"]*from\s*['"]([^./'"][^'"]*)['"]''', multiLine: true)
        .allMatches(content)
        .map((match) => match.group(1) ?? '')
        .where((name) => name.isNotEmpty)
        .toList();
    if (bareImports.isNotEmpty) {
      final names = bareImports.toSet().take(5).join(', ');
      addIssue(StudioIssue(
        severity: 'error',
        code: 'bare_imports',
        title: 'Unbundled ES module imports were found',
        detail:
            'The browser cannot resolve bare module names ($names). Bundle the project with Vite, esbuild, Rollup or a similar tool before uploading.',
        file: fromFile,
      ));
    }
    if (content.contains('file://')) {
      addIssue(StudioIssue(
        severity: 'warning',
        code: 'file_urls_script',
        title: 'file:// URLs were found in scripts',
        detail: 'Packaged files are served from a private app origin, not file://. Replace file:// references with relative paths.',
        file: fromFile,
      ));
    }
    for (final match in _httpUrlPattern.allMatches(content)) {
      addExternal(match.group(0) ?? '', fromFile, 'request');
    }
  }

  StudioAnalysis finish({required String selectedEntry, required String recommendedEntry}) {
    final htmlFiles = files
        .where((file) => const ['html', 'htm'].contains(_extensionOf(file.path)))
        .map((file) => file.path)
        .toList()
      ..sort((a, b) {
        final depth = a.split('/').length.compareTo(b.split('/').length);
        return depth != 0 ? depth : a.compareTo(b);
      });

    for (final htmlPath in htmlFiles.take(30)) {
      final content = readText(htmlPath);
      if (content == null) continue;
      for (final match in _tagPattern.allMatches(content)) {
        final tag = (match.group(1) ?? '').toLowerCase();
        final attrs = match.group(2) ?? '';
        for (final attrMatch in _attrPattern.allMatches(attrs)) {
          final attr = (attrMatch.group(1) ?? '').toLowerCase();
          final value = (attrMatch.group(2) ?? attrMatch.group(3) ?? attrMatch.group(4) ?? '').trim();
          if (value.isEmpty || value.startsWith('{{') || value.contains(r'${') || value.contains('<%')) continue;
          if (attr == 'data' && tag != 'object') continue;
          if (_isExternal(value)) {
            if (!_isIgnoredUrl(value)) {
              final kind = tag == 'script'
                  ? 'script'
                  : tag == 'link'
                      ? 'stylesheet'
                      : tag == 'img'
                          ? 'image'
                          : 'other';
              addExternal(value, htmlPath, kind);
            }
            continue;
          }
          if (tag == 'a' && (value.startsWith('#') || RegExp(r'^(?:mailto:|tel:)', caseSensitive: false).hasMatch(value))) {
            continue;
          }
          addReference(value, htmlPath);
        }
        final styleMatch = _inlineStylePattern.firstMatch(attrs);
        if (styleMatch != null) {
          scanCss(styleMatch.group(1) ?? styleMatch.group(2) ?? '', htmlPath);
        }
      }
      for (final styleMatch in _styleBlockPattern.allMatches(content)) {
        scanCss(styleMatch.group(1) ?? '', htmlPath);
      }
      for (final urlMatch in _httpUrlPattern.allMatches(content)) {
        addExternal(urlMatch.group(0) ?? '', htmlPath, 'other');
      }
      for (final scriptMatch in _inlineScriptPattern.allMatches(content)) {
        scanScript(scriptMatch.group(1) ?? '', htmlPath);
      }
    }

    for (final entry in files) {
      final ext = _extensionOf(entry.path);
      if (ext == 'css') {
        final content = readText(entry.path);
        if (content != null) scanCss(content, entry.path);
      } else if (const ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx'].contains(ext)) {
        final content = readText(entry.path);
        if (content != null) scanScript(content, entry.path);
      }
    }

    final missingMap = <String, StudioMissingResource>{};
    for (final ref in references) {
      if (fileSet.contains(ref.resolved) || fileSet.contains('${ref.resolved}/index.html')) continue;
      missingMap.putIfAbsent(
        '${ref.file}::${ref.reference}',
        () => StudioMissingResource(file: ref.file, reference: ref.reference, resolved: ref.resolved),
      );
    }
    final missingResources = missingMap.values.take(80).toList();
    if (missingResources.isNotEmpty) {
      final first = missingResources.first;
      addIssue(StudioIssue(
        severity: 'warning',
        code: 'missing_resources',
        title: '${missingResources.length} local resource${missingResources.length == 1 ? '' : 's'} could not be found',
        detail:
            'Some files referenced by your HTML or CSS are missing from the ZIP (for example ${first.reference} in ${first.file}). They will fail to load at runtime. Check paths and letter case.',
      ));
    }

    final externalResources = externalMap.values.take(80).toList();
    final domains = externalResources.map((item) => item.domain).where((d) => d.isNotEmpty).toSet().toList()..sort();
    if (externalResources.isNotEmpty) {
      addIssue(StudioIssue(
        severity: 'info',
        code: 'external_resources',
        title: '${externalResources.length} external resource${externalResources.length == 1 ? '' : 's'} detected',
        detail:
            'Requests to ${domains.take(6).join(', ')}${domains.length > 6 ? ' and others' : ''} need Internet permission and a network connection. The project is not fully offline.',
      ));
    }
    final cleartext = externalResources.where((item) => item.url.startsWith('http://')).toList();
    if (cleartext.isNotEmpty) {
      addIssue(StudioIssue(
        severity: 'warning',
        code: 'cleartext_http',
        title: 'Insecure http:// URLs were found',
        detail: 'Cleartext HTTP is blocked for security. Switch ${cleartext.first.url} to https:// or bundle the file inside the project.',
      ));
    }
    final tsFiles = files.where((entry) => const ['ts', 'tsx'].contains(_extensionOf(entry.path))).toList();
    if (tsFiles.isNotEmpty) {
      addIssue(StudioIssue(
        severity: 'warning',
        code: 'typescript_sources',
        title: 'TypeScript files were detected',
        detail:
            'Browsers cannot run TypeScript directly (${tsFiles.take(3).map((f) => f.path).join(', ')}). Upload compiled JavaScript output instead.',
        file: tsFiles.first.path,
      ));
    }
    final totalBytes = files.fold<int>(0, (sum, file) => sum + file.size);
    if (totalBytes > 60 * 1024 * 1024) {
      addIssue(StudioIssue(
        severity: 'info',
        code: 'large_project',
        title: 'Large project archive',
        detail: 'The extracted project is ${(totalBytes / 1048576).toStringAsFixed(1)} MB. Large assets increase APK size and install time.',
      ));
    }

    const rank = {'error': 3, 'warning': 2, 'info': 1};
    issues.sort((a, b) => (rank[b.severity] ?? 1).compareTo(rank[a.severity] ?? 1));
    final ok = !issues.any((issue) => issue.severity == 'error');

    final counts = StudioAnalysisCounts(
      files: files.length,
      bytes: totalBytes,
      html: files.where((f) => _categoryOf(f.path) == 'html').length,
      css: files.where((f) => _categoryOf(f.path) == 'css').length,
      js: files.where((f) => _categoryOf(f.path) == 'js').length,
      images: files.where((f) => _categoryOf(f.path) == 'images').length,
      fonts: files.where((f) => _categoryOf(f.path) == 'fonts').length,
      audio: files.where((f) => _categoryOf(f.path) == 'audio').length,
      video: files.where((f) => _categoryOf(f.path) == 'video').length,
      data: files.where((f) => _categoryOf(f.path) == 'data').length,
      other: files.where((f) => _categoryOf(f.path) == 'other').length,
    );

    final sortedFiles = [...files]..sort((a, b) => a.path.compareTo(b.path));
    return StudioAnalysis(
      ok: ok,
      selectedEntry: selectedEntry,
      recommendedEntry: recommendedEntry,
      entryPoints: htmlFiles,
      counts: counts,
      totalFiles: files.length,
      totalBytes: totalBytes,
      files: sortedFiles.take(800).toList(),
      filesTruncated: sortedFiles.length > 800,
      externalResources: externalResources,
      externalDomains: domains,
      missingResources: missingResources,
      unsupportedApis: apiHits.values.toList(),
      offlineReady: externalResources.isEmpty,
      internetRecommended: externalResources.isNotEmpty,
      issues: issues,
    );
  }
}

class _Reference {
  _Reference(this.file, this.reference, this.resolved);
  final String file;
  final String reference;
  final String resolved;
}

StudioAnalysis analyzeStudioZip(Uint8List bytes, {String preferredEntry = ''}) {
  if (bytes.isEmpty) throw StudioAnalysisException('The selected ZIP file is empty.');
  if (bytes.length > maxStudioZipBytes) {
    throw StudioAnalysisException('Project archives are limited to 50 MB.');
  }
  if (bytes.length < 4 || bytes[0] != 0x50 || bytes[1] != 0x4b) {
    throw StudioAnalysisException('That file is not a valid ZIP archive.');
  }

  Archive archive;
  try {
    archive = ZipDecoder().decodeBytes(bytes, verify: false);
  } catch (error) {
    final text = error.toString().toLowerCase();
    if (text.contains('password') || text.contains('encrypt')) {
      throw StudioAnalysisException('Encrypted ZIP archives are not supported. Remove the password and upload again.');
    }
    throw StudioAnalysisException('The uploaded file is not a readable ZIP archive.');
  }

  if (archive.files.length > maxStudioFiles) {
    throw StudioAnalysisException('The archive has ${archive.files.length} entries. The limit is $maxStudioFiles.');
  }

  final entries = <_ZipEntry>[];
  var declaredTotal = 0;
  for (final file in archive.files) {
    final rawName = file.name;
    if (!file.isFile) continue;
    if (file.isSymbolicLink) {
      throw StudioAnalysisException('The archive contains a symbolic link, which is not allowed.');
    }
    if (_isJunkPath(rawName)) continue;
    final safe = _safeZipPath(rawName);
    if (safe == null) {
      final short = rawName.length > 80 ? rawName.substring(0, 80) : rawName;
      throw StudioAnalysisException('The archive contains an unsafe path ($short).');
    }
    final size = file.size;
    if (size > maxStudioSingleFileBytes) {
      throw StudioAnalysisException('$safe is larger than the 25 MB single-file limit.');
    }
    declaredTotal += size;
    if (declaredTotal > maxStudioUncompressedBytes) {
      throw StudioAnalysisException('The archive expands beyond the allowed 250 MB size limit (zip bomb protection).');
    }
    entries.add(_ZipEntry(safe, size, file));
  }
  if (entries.isEmpty) throw StudioAnalysisException('The ZIP archive contains no project files.');

  final firstSegments = entries.map((entry) => entry.path.split('/').first).toSet();
  final rootPrefix = firstSegments.length == 1 && entries.every((entry) => entry.path.startsWith('${firstSegments.first}/'))
      ? '${firstSegments.first}/'
      : '';

  final files = <StudioAnalysisFile>[];
  final fileMap = <String, ArchiveFile>{};
  for (final entry in entries) {
    final stripped = rootPrefix.isNotEmpty && entry.path.startsWith(rootPrefix)
        ? entry.path.substring(rootPrefix.length)
        : entry.path;
    if (stripped.isEmpty) continue;
    files.add(StudioAnalysisFile(path: stripped, size: entry.size));
    fileMap[stripped] = entry.file;
  }
  if (files.isEmpty) throw StudioAnalysisException('The ZIP archive contains no project files.');
  final fileSet = fileMap.keys.toSet();

  final htmlFiles = files
      .where((file) => const ['html', 'htm'].contains(_extensionOf(file.path)))
      .map((file) => file.path)
      .toList()
    ..sort((a, b) {
      final depth = a.split('/').length.compareTo(b.split('/').length);
      return depth != 0 ? depth : a.compareTo(b);
    });
  if (htmlFiles.isEmpty) {
    throw StudioAnalysisException('No HTML entry point was found. Add an index.html to the ZIP before building.');
  }
  final rootIndex = htmlFiles.where((path) => path.toLowerCase() == 'index.html').firstOrNull;
  final anyIndex = htmlFiles
      .where((path) => path.split('/').last.toLowerCase() == 'index.html')
      .firstOrNull;
  final recommendedEntry = rootIndex ?? anyIndex ?? htmlFiles.first;
  final selectedEntry = preferredEntry.isNotEmpty && htmlFiles.contains(preferredEntry) ? preferredEntry : recommendedEntry;

  final textCache = <String, String?>{};
  var totalTextBytes = 0;

  String? readText(String path) {
    if (!_isTextFile(path)) return null;
    if (textCache.containsKey(path)) return textCache[path];
    if (totalTextBytes > _maxTotalTextBytes) return null;
    final file = fileMap[path];
    if (file == null) return null;
    if (file.size > _maxReadableFileBytes) {
      textCache[path] = null;
      return null;
    }
    try {
      final raw = file.readBytes();
      if (raw == null) {
        textCache[path] = null;
        return null;
      }
      final slice = raw.length > _maxTextFileBytes ? raw.sublist(0, _maxTextFileBytes) : raw;
      totalTextBytes += slice.length;
      final text = utf8.decode(slice, allowMalformed: true);
      textCache[path] = text;
      return text;
    } catch (_) {
      textCache[path] = null;
      return null;
    }
  }

  final analyzer = _Analyzer(files, fileMap, readText);
  analyzer.fileSet.addAll(fileSet);
  return analyzer.finish(selectedEntry: selectedEntry, recommendedEntry: recommendedEntry);
}

class _ZipEntry {
  _ZipEntry(this.path, this.size, this.file);
  final String path;
  final int size;
  final ArchiveFile file;
}

Future<StudioAnalysis> analyzeStudioZipAsync(Uint8List bytes, {String preferredEntry = ''}) {
  return Isolate.run(() => analyzeStudioZip(bytes, preferredEntry: preferredEntry));
}
