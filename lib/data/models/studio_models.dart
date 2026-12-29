import '../../core/utils/formatters.dart';
import 'models.dart';

class StudioStageInfo {
  const StudioStageInfo(this.key, this.label, this.progress);
  final String key;
  final String label;
  final int progress;
}

const List<StudioStageInfo> studioStages = [
  StudioStageInfo('uploading', 'Uploading project', 5),
  StudioStageInfo('extracting', 'Extracting files', 12),
  StudioStageInfo('analyzing', 'Analyzing project', 22),
  StudioStageInfo('preparing', 'Preparing Android environment', 34),
  StudioStageInfo('resources', 'Compiling resources', 50),
  StudioStageInfo('building', 'Building APK', 74),
  StudioStageInfo('signing', 'Signing APK', 88),
  StudioStageInfo('validating', 'Validating APK', 95),
  StudioStageInfo('completed', 'Build completed', 100),
];

int studioStageIndex(String stage) {
  final index = studioStages.indexWhere((item) => item.key == stage);
  return index < 0 ? 0 : index;
}

String formatStudioDuration(int? milliseconds) {
  if (milliseconds == null || milliseconds < 0) return '—';
  final seconds = milliseconds / 1000;
  if (seconds < 60) return '${seconds.toStringAsFixed(seconds < 10 ? 1 : 0)}s';
  final minutes = seconds ~/ 60;
  final rest = (seconds % 60).round();
  return '${minutes}m ${rest}s';
}

String formatStudioDateTime(DateTime? date) {
  if (date == null) return '—';
  final local = date.toLocal();
  String two(int value) => value.toString().padLeft(2, '0');
  return '${formatDate(date)} · ${two(local.hour)}:${two(local.minute)}';
}

class StudioIssue {
  const StudioIssue({
    required this.severity,
    required this.code,
    required this.title,
    required this.detail,
    this.file,
  });
  final String severity;
  final String code;
  final String title;
  final String detail;
  final String? file;

  factory StudioIssue.fromJson(Map<String, dynamic> json) => StudioIssue(
        severity: asString(json['severity'], fallback: 'info'),
        code: asString(json['code']),
        title: asString(json['title']),
        detail: asString(json['detail']),
        file: json['file']?.toString(),
      );
}

class StudioAnalysisCounts {
  const StudioAnalysisCounts({
    required this.files,
    required this.bytes,
    required this.html,
    required this.css,
    required this.js,
    required this.images,
    required this.fonts,
    required this.audio,
    required this.video,
    required this.data,
    required this.other,
  });

  final int files;
  final int bytes;
  final int html;
  final int css;
  final int js;
  final int images;
  final int fonts;
  final int audio;
  final int video;
  final int data;
  final int other;

  factory StudioAnalysisCounts.fromJson(Map<String, dynamic> json) => StudioAnalysisCounts(
        files: asInt(json['files']),
        bytes: asInt(json['bytes']),
        html: asInt(json['html']),
        css: asInt(json['css']),
        js: asInt(json['js']),
        images: asInt(json['images']),
        fonts: asInt(json['fonts']),
        audio: asInt(json['audio']),
        video: asInt(json['video']),
        data: asInt(json['data']),
        other: asInt(json['other']),
      );

  Map<String, int> get byCategory => {
        'HTML': html,
        'CSS': css,
        'JavaScript': js,
        'Images': images,
        'Fonts': fonts,
        'Audio': audio,
        'Video': video,
        'Data': data,
        'Other': other,
      };
}

class StudioAnalysisFile {
  const StudioAnalysisFile({required this.path, required this.size});
  final String path;
  final int size;

  factory StudioAnalysisFile.fromJson(Map<String, dynamic> json) =>
      StudioAnalysisFile(path: asString(json['path']), size: asInt(json['size']));
}

class StudioExternalResource {
  const StudioExternalResource({required this.url, required this.domain, this.file, this.kind = 'other'});
  final String url;
  final String domain;
  final String? file;
  final String kind;

  factory StudioExternalResource.fromJson(Map<String, dynamic> json) => StudioExternalResource(
        url: asString(json['url']),
        domain: asString(json['domain']),
        file: json['file']?.toString(),
        kind: asString(json['kind'], fallback: 'other'),
      );
}

class StudioMissingResource {
  const StudioMissingResource({required this.file, required this.reference, required this.resolved});
  final String file;
  final String reference;
  final String resolved;

  factory StudioMissingResource.fromJson(Map<String, dynamic> json) => StudioMissingResource(
        file: asString(json['file']),
        reference: asString(json['reference']),
        resolved: asString(json['resolved']),
      );
}

class StudioUnsupportedApi {
  const StudioUnsupportedApi({required this.code, required this.label, required this.detail});
  final String code;
  final String label;
  final String detail;

  factory StudioUnsupportedApi.fromJson(Map<String, dynamic> json) => StudioUnsupportedApi(
        code: asString(json['code']),
        label: asString(json['label']),
        detail: asString(json['detail']),
      );
}

class StudioAnalysis {
  const StudioAnalysis({
    required this.ok,
    required this.selectedEntry,
    required this.recommendedEntry,
    required this.entryPoints,
    required this.counts,
    required this.totalFiles,
    required this.totalBytes,
    required this.files,
    required this.filesTruncated,
    required this.externalResources,
    required this.externalDomains,
    required this.missingResources,
    required this.unsupportedApis,
    required this.offlineReady,
    required this.internetRecommended,
    required this.issues,
  });

  final bool ok;
  final String selectedEntry;
  final String recommendedEntry;
  final List<String> entryPoints;
  final StudioAnalysisCounts counts;
  final int totalFiles;
  final int totalBytes;
  final List<StudioAnalysisFile> files;
  final bool filesTruncated;
  final List<StudioExternalResource> externalResources;
  final List<String> externalDomains;
  final List<StudioMissingResource> missingResources;
  final List<StudioUnsupportedApi> unsupportedApis;
  final bool offlineReady;
  final bool internetRecommended;
  final List<StudioIssue> issues;

  int get warningCount => issues.where((issue) => issue.severity == 'warning').length;
  int get errorCount => issues.where((issue) => issue.severity == 'error').length;
  int get infoCount => issues.where((issue) => issue.severity == 'info').length;

  factory StudioAnalysis.fromJson(Map<String, dynamic> json) => StudioAnalysis(
        ok: json['ok'] != false,
        selectedEntry: asString(json['selectedEntry']),
        recommendedEntry: asString(json['recommendedEntry']),
        entryPoints: asStringList(json['entryPoints']),
        counts: StudioAnalysisCounts.fromJson(asMap(json['counts'])),
        totalFiles: asInt(json['totalFiles']),
        totalBytes: asInt(json['totalBytes']),
        files: (json['files'] is List)
            ? (json['files'] as List)
                .map((item) => StudioAnalysisFile.fromJson(asMap(item)))
                .toList()
            : const [],
        filesTruncated: json['filesTruncated'] == true,
        externalResources: (json['externalResources'] is List)
            ? (json['externalResources'] as List)
                .map((item) => StudioExternalResource.fromJson(asMap(item)))
                .toList()
            : const [],
        externalDomains: asStringList(json['externalDomains']),
        missingResources: (json['missingResources'] is List)
            ? (json['missingResources'] as List)
                .map((item) => StudioMissingResource.fromJson(asMap(item)))
                .toList()
            : const [],
        unsupportedApis: (json['unsupportedApis'] is List)
            ? (json['unsupportedApis'] as List)
                .map((item) => StudioUnsupportedApi.fromJson(asMap(item)))
                .toList()
            : const [],
        offlineReady: json['offlineReady'] != false,
        internetRecommended: json['internetRecommended'] == true,
        issues: (json['issues'] is List)
            ? (json['issues'] as List).map((item) => StudioIssue.fromJson(asMap(item))).toList()
            : const [],
      );
}

class StudioConfig {
  const StudioConfig({
    required this.name,
    required this.packageName,
    required this.versionName,
    required this.versionCode,
    required this.developerName,
    required this.description,
    required this.themeColor,
    required this.backgroundColor,
    required this.orientation,
    required this.fullscreen,
    required this.statusBarVisible,
    required this.navBarBehavior,
    required this.internetPermission,
    required this.keepScreenAwake,
    required this.showSplash,
    required this.entryPath,
  });

  final String name;
  final String packageName;
  final String versionName;
  final int versionCode;
  final String developerName;
  final String description;
  final String themeColor;
  final String backgroundColor;
  final String orientation;
  final bool fullscreen;
  final bool statusBarVisible;
  final String navBarBehavior;
  final bool internetPermission;
  final bool keepScreenAwake;
  final bool showSplash;
  final String entryPath;

  factory StudioConfig.defaults(String developerName) => StudioConfig(
        name: '',
        packageName: '',
        versionName: '1.0.0',
        versionCode: 1,
        developerName: developerName,
        description: '',
        themeColor: '#9A6B43',
        backgroundColor: '#FFFFFF',
        orientation: 'auto',
        fullscreen: false,
        statusBarVisible: true,
        navBarBehavior: 'visible',
        internetPermission: false,
        keepScreenAwake: false,
        showSplash: false,
        entryPath: '',
      );

  factory StudioConfig.fromJson(Map<String, dynamic> json) => StudioConfig(
        name: asString(json['name']),
        packageName: asString(json['packageName']),
        versionName: asString(json['versionName'], fallback: '1.0.0'),
        versionCode: asInt(json['versionCode'], fallback: 1),
        developerName: asString(json['developerName']),
        description: asString(json['description']),
        themeColor: asString(json['themeColor'], fallback: '#9A6B43').toUpperCase(),
        backgroundColor: asString(json['backgroundColor'], fallback: '#FFFFFF').toUpperCase(),
        orientation: asString(json['orientation'], fallback: 'auto'),
        fullscreen: json['fullscreen'] == true,
        statusBarVisible: json['statusBarVisible'] != false,
        navBarBehavior: asString(json['navBarBehavior'], fallback: 'visible'),
        internetPermission: json['internetPermission'] == true,
        keepScreenAwake: json['keepScreenAwake'] == true,
        showSplash: json['showSplash'] == true,
        entryPath: asString(json['entryPath']),
      );

  StudioConfig copyWith({
    String? name,
    String? packageName,
    String? versionName,
    int? versionCode,
    String? developerName,
    String? description,
    String? themeColor,
    String? backgroundColor,
    String? orientation,
    bool? fullscreen,
    bool? statusBarVisible,
    String? navBarBehavior,
    bool? internetPermission,
    bool? keepScreenAwake,
    bool? showSplash,
    String? entryPath,
  }) =>
      StudioConfig(
        name: name ?? this.name,
        packageName: packageName ?? this.packageName,
        versionName: versionName ?? this.versionName,
        versionCode: versionCode ?? this.versionCode,
        developerName: developerName ?? this.developerName,
        description: description ?? this.description,
        themeColor: themeColor ?? this.themeColor,
        backgroundColor: backgroundColor ?? this.backgroundColor,
        orientation: orientation ?? this.orientation,
        fullscreen: fullscreen ?? this.fullscreen,
        statusBarVisible: statusBarVisible ?? this.statusBarVisible,
        navBarBehavior: navBarBehavior ?? this.navBarBehavior,
        internetPermission: internetPermission ?? this.internetPermission,
        keepScreenAwake: keepScreenAwake ?? this.keepScreenAwake,
        showSplash: showSplash ?? this.showSplash,
        entryPath: entryPath ?? this.entryPath,
      );

  Map<String, dynamic> toJson() => {
        'name': name.trim(),
        'packageName': packageName.trim(),
        'versionName': versionName.trim(),
        'versionCode': versionCode,
        'developerName': developerName.trim(),
        'description': description.trim(),
        'themeColor': themeColor.toUpperCase(),
        'backgroundColor': backgroundColor.toUpperCase(),
        'orientation': orientation,
        'fullscreen': fullscreen,
        'statusBarVisible': statusBarVisible,
        'navBarBehavior': navBarBehavior,
        'internetPermission': internetPermission,
        'keepScreenAwake': keepScreenAwake,
        'showSplash': showSplash,
        'entryPath': entryPath,
      };
}

final RegExp _packagePattern = RegExp(r'^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$');
final RegExp _versionPattern = RegExp(r'^[0-9]+(\.[0-9]+){0,3}([-+][A-Za-z0-9.-]+)?$');
final RegExp _hexColorPattern = RegExp(r'^#[0-9a-fA-F]{6}$');

List<String> validateStudioConfig(StudioConfig config) {
  final errors = <String>[];
  final name = config.name.trim();
  if (name.length < 2 || name.length > 80) {
    errors.add('Application name must be between 2 and 80 characters.');
  }
  final packageName = config.packageName.trim();
  if (!_packagePattern.hasMatch(packageName) || packageName.length > 120) {
    errors.add('Package name must look like com.developer.app and use letters, numbers and dots.');
  } else if (packageName.toLowerCase() == 'com.elvett.app') {
    errors.add('com.elvett.app is reserved for the MeowPack app itself. Choose another package name.');
  }
  final versionName = config.versionName.trim();
  if (!_versionPattern.hasMatch(versionName) || versionName.length > 40) {
    errors.add('Version must be a number such as 1.0.0 (up to four dot-separated parts).');
  }
  if (config.versionCode < 1 || config.versionCode > 2100000000) {
    errors.add('Version code must be a whole number between 1 and 2100000000.');
  }
  if (config.developerName.trim().length < 2 || config.developerName.trim().length > 60) {
    errors.add('Developer name must be between 2 and 60 characters.');
  }
  if (config.description.trim().length > 4000) {
    errors.add('Description must be 4000 characters or fewer.');
  }
  if (!_hexColorPattern.hasMatch(config.themeColor)) {
    errors.add('Theme color must be a #RRGGBB hex color.');
  }
  if (!_hexColorPattern.hasMatch(config.backgroundColor)) {
    errors.add('Background color must be a #RRGGBB hex color.');
  }
  return errors;
}

class StudioLogEntry {
  const StudioLogEntry({required this.at, required this.level, required this.message, this.stage});
  final DateTime at;
  final String level;
  final String message;
  final String? stage;

  factory StudioLogEntry.fromJson(Map<String, dynamic> json) => StudioLogEntry(
        at: parseIsoDate(json['at']) ?? DateTime.now(),
        level: asString(json['level'], fallback: 'info'),
        message: asString(json['message']),
        stage: json['stage']?.toString(),
      );
}

class StudioBuildResult {
  const StudioBuildResult({
    required this.packageName,
    required this.versionName,
    required this.versionCode,
    required this.minSdk,
    this.targetSdk,
    required this.permissions,
    required this.architectures,
    required this.label,
    required this.entryPath,
    required this.sha256,
    required this.size,
    this.certificateSha256,
    required this.durationMs,
    required this.builtAt,
    this.workerId,
    this.launchableActivity,
  });

  final String packageName;
  final String versionName;
  final int versionCode;
  final int minSdk;
  final int? targetSdk;
  final List<String> permissions;
  final List<String> architectures;
  final String label;
  final String entryPath;
  final String sha256;
  final int size;
  final String? certificateSha256;
  final int durationMs;
  final DateTime? builtAt;
  final String? workerId;
  final String? launchableActivity;

  factory StudioBuildResult.fromJson(Map<String, dynamic> json) => StudioBuildResult(
        packageName: asString(json['packageName']),
        versionName: asString(json['versionName']),
        versionCode: asInt(json['versionCode']),
        minSdk: asInt(json['minSdk'], fallback: 24),
        targetSdk: json['targetSdk'] == null ? null : asInt(json['targetSdk']),
        permissions: asStringList(json['permissions']),
        architectures: asStringList(json['architectures']),
        label: asString(json['label']),
        entryPath: asString(json['entryPath'], fallback: 'index.html'),
        sha256: asString(json['sha256']),
        size: asInt(json['size']),
        certificateSha256: json['certificateSha256']?.toString(),
        durationMs: asInt(json['durationMs']),
        builtAt: parseIsoDate(json['builtAt']),
        workerId: json['workerId']?.toString(),
        launchableActivity: json['launchableActivity']?.toString(),
      );
}

class StudioBuildJob {
  const StudioBuildJob({
    required this.id,
    required this.projectName,
    this.projectFilename,
    this.entryPath,
    required this.uploadSize,
    this.config,
    this.analysis,
    required this.status,
    required this.stage,
    required this.progress,
    required this.logs,
    this.errorMessage,
    this.result,
    this.artifactSize,
    this.artifactSha256,
    this.apkPackage,
    this.apkVersionName,
    this.apkVersionCode,
    this.apkMinSdk,
    this.apkTargetSdk,
    required this.apkPermissions,
    this.durationMs,
    this.workerId,
    required this.attempts,
    required this.hasIcon,
    required this.hasSplash,
    required this.downloadAvailable,
    required this.createdAt,
    required this.updatedAt,
    this.startedAt,
    this.completedAt,
  });

  final String id;
  final String projectName;
  final String? projectFilename;
  final String? entryPath;
  final int uploadSize;
  final StudioConfig? config;
  final StudioAnalysis? analysis;
  final String status;
  final String stage;
  final int progress;
  final List<StudioLogEntry> logs;
  final String? errorMessage;
  final StudioBuildResult? result;
  final int? artifactSize;
  final String? artifactSha256;
  final String? apkPackage;
  final String? apkVersionName;
  final int? apkVersionCode;
  final int? apkMinSdk;
  final int? apkTargetSdk;
  final List<String> apkPermissions;
  final int? durationMs;
  final String? workerId;
  final int attempts;
  final bool hasIcon;
  final bool hasSplash;
  final bool downloadAvailable;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final DateTime? startedAt;
  final DateTime? completedAt;

  bool get isRunning => status == 'running';
  bool get isQueued => status == 'queued';
  bool get isActive => status == 'running' || status == 'queued';
  bool get isFailed => status == 'failed' || status == 'cancelled';
  bool get isSucceeded => status == 'succeeded';

  String get displayName {
    final configName = config?.name.trim() ?? '';
    if (configName.isNotEmpty) return configName;
    final label = result?.label.trim() ?? '';
    if (label.isNotEmpty) return label;
    return projectName;
  }

  String get displayPackage => result?.packageName ?? apkPackage ?? config?.packageName ?? '—';
  String get displayVersion => result?.versionName ?? apkVersionName ?? config?.versionName ?? '—';
  int get displayVersionCode => result?.versionCode ?? apkVersionCode ?? config?.versionCode ?? 0;
  int get displaySize => result?.size ?? artifactSize ?? 0;
  String get displaySha256 => result?.sha256 ?? artifactSha256 ?? '';

  factory StudioBuildJob.fromJson(Map<String, dynamic> json) {
    final configMap = asMap(json['config']);
    final config = configMap.isEmpty ? null : StudioConfig.fromJson(configMap);
    final analysisMap = asMap(json['analysis']);
    return StudioBuildJob(
      id: asString(json['id']),
      projectName: asString(json['projectName'], fallback: 'web-project'),
      projectFilename: json['projectFilename']?.toString(),
      entryPath: json['entryPath']?.toString(),
      uploadSize: asInt(json['uploadSize']),
      config: config,
      analysis: analysisMap.isEmpty ? null : StudioAnalysis.fromJson(analysisMap),
      status: asString(json['status'], fallback: 'queued'),
      stage: asString(json['stage'], fallback: 'queued'),
      progress: asInt(json['progress']).clamp(0, 100),
      logs: (json['logs'] is List)
          ? (json['logs'] as List)
              .map((item) => StudioLogEntry.fromJson(asMap(item)))
              .toList()
          : const [],
      errorMessage: json['errorMessage']?.toString(),
      result: json['result'] == null ? null : StudioBuildResult.fromJson(asMap(json['result'])),
      artifactSize: json['artifactSize'] == null ? null : asInt(json['artifactSize']),
      artifactSha256: json['artifactSha256']?.toString(),
      apkPackage: json['apkPackage']?.toString(),
      apkVersionName: json['apkVersionName']?.toString(),
      apkVersionCode: json['apkVersionCode'] == null ? null : asInt(json['apkVersionCode']),
      apkMinSdk: json['apkMinSdk'] == null ? null : asInt(json['apkMinSdk']),
      apkTargetSdk: json['apkTargetSdk'] == null ? null : asInt(json['apkTargetSdk']),
      apkPermissions: asStringList(json['apkPermissions']),
      durationMs: json['durationMs'] == null ? null : asInt(json['durationMs']),
      workerId: json['workerId']?.toString(),
      attempts: asInt(json['attempts']),
      hasIcon: json['hasIcon'] == true,
      hasSplash: json['hasSplash'] == true,
      downloadAvailable: json['downloadAvailable'] == true,
      createdAt: parseIsoDate(json['createdAt']),
      updatedAt: parseIsoDate(json['updatedAt']),
      startedAt: parseIsoDate(json['startedAt']),
      completedAt: parseIsoDate(json['completedAt']),
    );
  }
}

class StudioBuildSummary {
  const StudioBuildSummary({
    required this.id,
    required this.projectName,
    required this.appName,
    required this.packageName,
    required this.versionName,
    required this.versionCode,
    required this.status,
    required this.stage,
    required this.progress,
    this.errorMessage,
    this.artifactSize,
    this.durationMs,
    required this.hasIcon,
    required this.downloadAvailable,
    required this.createdAt,
    required this.updatedAt,
    this.completedAt,
    this.result,
  });

  final String id;
  final String projectName;
  final String appName;
  final String packageName;
  final String versionName;
  final int versionCode;
  final String status;
  final String stage;
  final int progress;
  final String? errorMessage;
  final int? artifactSize;
  final int? durationMs;
  final bool hasIcon;
  final bool downloadAvailable;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final DateTime? completedAt;
  final StudioBuildResult? result;

  bool get isActive => status == 'running' || status == 'queued';
  bool get isUploading => status == 'uploading';

  factory StudioBuildSummary.fromJson(Map<String, dynamic> json) => StudioBuildSummary(
        id: asString(json['id']),
        projectName: asString(json['projectName'], fallback: 'web-project'),
        appName: asString(json['appName'], fallback: 'Web app'),
        packageName: asString(json['packageName']),
        versionName: asString(json['versionName']),
        versionCode: asInt(json['versionCode']),
        status: asString(json['status'], fallback: 'queued'),
        stage: asString(json['stage'], fallback: 'queued'),
        progress: asInt(json['progress']).clamp(0, 100),
        errorMessage: json['errorMessage']?.toString(),
        artifactSize: json['artifactSize'] == null ? null : asInt(json['artifactSize']),
        durationMs: json['durationMs'] == null ? null : asInt(json['durationMs']),
        hasIcon: json['hasIcon'] == true,
        downloadAvailable: json['downloadAvailable'] == true,
        createdAt: parseIsoDate(json['createdAt']),
        updatedAt: parseIsoDate(json['updatedAt']),
        completedAt: parseIsoDate(json['completedAt']),
        result: json['result'] == null ? null : StudioBuildResult.fromJson(asMap(json['result'])),
      );
}

class StudioUploadTarget {
  const StudioUploadTarget({required this.bucket, required this.path, required this.token, required this.signedUrl});
  final String bucket;
  final String path;
  final String token;
  final String signedUrl;

  factory StudioUploadTarget.fromJson(Map<String, dynamic> json) => StudioUploadTarget(
        bucket: asString(json['bucket']),
        path: asString(json['path']),
        token: asString(json['token']),
        signedUrl: asString(json['signedUrl']),
      );
}

class StudioPrepareResponse {
  const StudioPrepareResponse({required this.jobId, required this.project, this.icon, this.splash});
  final String jobId;
  final StudioUploadTarget project;
  final StudioUploadTarget? icon;
  final StudioUploadTarget? splash;

  factory StudioPrepareResponse.fromJson(Map<String, dynamic> json) {
    final uploads = asMap(json['uploads']);
    return StudioPrepareResponse(
      jobId: asString(json['jobId']),
      project: StudioUploadTarget.fromJson(asMap(uploads['project'])),
      icon: uploads['icon'] == null ? null : StudioUploadTarget.fromJson(asMap(uploads['icon'])),
      splash: uploads['splash'] == null ? null : StudioUploadTarget.fromJson(asMap(uploads['splash'])),
    );
  }
}

class StudioBuildDetail {
  const StudioBuildDetail({required this.job, this.iconPreviewUrl});
  final StudioBuildJob job;
  final String? iconPreviewUrl;

  factory StudioBuildDetail.fromJson(Map<String, dynamic> json) => StudioBuildDetail(
        job: StudioBuildJob.fromJson(asMap(json['job'])),
        iconPreviewUrl: json['iconPreviewUrl']?.toString(),
      );
}

class StudioDownloadInfo {
  const StudioDownloadInfo({required this.url, required this.filename, this.sha256, this.size, this.expiresIn = 300});
  final String url;
  final String filename;
  final String? sha256;
  final int? size;
  final int expiresIn;

  factory StudioDownloadInfo.fromJson(Map<String, dynamic> json) => StudioDownloadInfo(
        url: asString(json['url']),
        filename: asString(json['filename'], fallback: 'app.apk'),
        sha256: json['sha256']?.toString(),
        size: json['size'] == null ? null : asInt(json['size']),
        expiresIn: asInt(json['expiresIn'], fallback: 300),
      );
}
