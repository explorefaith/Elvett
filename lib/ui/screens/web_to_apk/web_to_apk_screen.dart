import 'dart:async';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/app_config.dart';
import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_scroll.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/models/studio_models.dart';
import '../../../data/repositories/auth_controller.dart';
import '../../../data/repositories/web_to_apk_repository.dart';
import '../../../data/web_to_apk/image_prep.dart';
import '../../../data/web_to_apk/project_analyzer.dart';
import '../../components/ambient_backdrop.dart';
import '../../components/glass_button.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_dialog.dart';
import '../../components/glass_field.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_panel.dart';
import '../../components/glass_snackbar.dart';
import '../auth/auth_screen.dart';
import 'studio_panels.dart';

enum _Phase { upload, configure, building, result, history }

class WebToApkScreen extends StatefulWidget {
  const WebToApkScreen({super.key});

  @override
  State<WebToApkScreen> createState() => _WebToApkScreenState();
}

class _WebToApkScreenState extends State<WebToApkScreen> {
  final AuthController _auth = AppServices.instance.auth;
  late final WebToApkRepository _repo = WebToApkRepository(AppServices.instance.client);
  final ImagePicker _imagePicker = ImagePicker();

  Developer? _developer;
  bool _checkingDeveloper = true;

  // Developer onboarding controllers.
  final _onboardNameCtrl = TextEditingController();
  final _onboardSlugCtrl = TextEditingController();
  final _onboardDescCtrl = TextEditingController();
  final _onboardGithubCtrl = TextEditingController();
  final _onboardWebsiteCtrl = TextEditingController();
  bool _onboardSlugTouched = false;
  bool _savingDeveloper = false;

  // Upload + analysis state.
  Uint8List? _zipBytes;
  String _zipName = '';
  StudioAnalysis? _analysis;
  bool _pickingZip = false;
  bool _analyzing = false;
  String? _uploadError;

  // Configuration state.
  StudioConfig _config = StudioConfig.defaults('');
  final _nameCtrl = TextEditingController();
  final _packageCtrl = TextEditingController();
  final _versionCtrl = TextEditingController();
  final _versionCodeCtrl = TextEditingController();
  final _studioDeveloperCtrl = TextEditingController();
  final _descriptionCtrl = TextEditingController();
  final _themeCtrl = TextEditingController();
  final _backgroundCtrl = TextEditingController();
  PreparedStudioImage? _icon;
  PreparedStudioImage? _splash;
  bool _showSplash = false;
  String? _imageBusy;

  // Build state.
  StudioBuildJob? _job;
  Uint8List? _localIconBytes;
  String? _iconPreviewUrl;
  bool _submitting = false;
  String _uploadLabel = '';
  bool _retrying = false;
  bool _downloading = false;
  bool _polling = false;
  Timer? _pollTimer;
  Timer? _clockTimer;

  // History state.
  List<StudioBuildSummary> _history = [];
  bool _historyLoading = false;
  String? _historyBusyId;

  _Phase _phase = _Phase.upload;

  @override
  void initState() {
    super.initState();
    _auth.addListener(_onAuthChanged);
    _config = StudioConfig.defaults(_developerName());
    _syncControllers();
    _loadDeveloper();
  }

  @override
  void dispose() {
    _auth.removeListener(_onAuthChanged);
    _stopPolling();
    for (final controller in [
      _onboardNameCtrl,
      _onboardSlugCtrl,
      _onboardDescCtrl,
      _onboardGithubCtrl,
      _onboardWebsiteCtrl,
      _nameCtrl,
      _packageCtrl,
      _versionCtrl,
      _versionCodeCtrl,
      _studioDeveloperCtrl,
      _descriptionCtrl,
      _themeCtrl,
      _backgroundCtrl,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  String _developerName() {
    final developer = _developer;
    if (developer != null && developer.name.trim().isNotEmpty) return developer.name;
    final profile = _auth.profile;
    if (profile != null && profile.displayName.trim().isNotEmpty) return profile.displayName;
    return '';
  }

  void _onAuthChanged() {
    if (!mounted) return;
    if (!_auth.isSignedIn) {
      _stopPolling();
      setState(() {
        _developer = null;
        _checkingDeveloper = false;
        _phase = _Phase.upload;
        _zipBytes = null;
        _analysis = null;
        _job = null;
        _history = [];
      });
      return;
    }
    _loadDeveloper();
  }

  Future<void> _loadDeveloper() async {
    if (!_auth.isSignedIn) {
      if (mounted) setState(() => _checkingDeveloper = false);
      return;
    }
    if (mounted) setState(() => _checkingDeveloper = true);
    final developer = await AppServices.instance.developer.fetchCurrent();
    if (!mounted) return;
    setState(() {
      _developer = developer;
      _checkingDeveloper = false;
      if (developer != null && _config.developerName.trim().isEmpty) {
        _config = _config.copyWith(developerName: developer.name);
        _syncControllers();
      }
    });
    if (developer != null) {
      await _loadHistory(silent: true);
    }
  }

  Future<void> _loadHistory({bool silent = false}) async {
    if (!_auth.isSignedIn) return;
    if (mounted) setState(() => _historyLoading = true);
    try {
      final builds = await _repo.listBuilds();
      if (!mounted) return;
      setState(() => _history = builds);
    } catch (error) {
      if (!silent && mounted) _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _historyLoading = false);
    }
  }

  String _friendlyError(Object error) {
    if (error is StudioApiException) return error.message;
    if (error is StudioAnalysisException) return error.message;
    if (error is StudioImageException) return error.message;
    return 'Something went wrong. Please try again.';
  }

  void _toast(String text) {
    if (!mounted) return;
    showGlassSnackBar(context, text);
  }

  Future<void> _openAuth() async {
    await Navigator.of(context).push(MeowPackPageRoute(builder: (_) => const AuthScreen()));
    if (!mounted) return;
    if (_auth.isSignedIn) await _loadDeveloper();
  }

  Future<void> _openUrl(String url) async {
    try {
      await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } catch (_) {
      _toast('Could not open the link.');
    }
  }

  void _syncControllers() {
    void setIfChanged(TextEditingController controller, String value) {
      if (controller.text != value) controller.text = value;
    }

    setIfChanged(_nameCtrl, _config.name);
    setIfChanged(_packageCtrl, _config.packageName);
    setIfChanged(_versionCtrl, _config.versionName);
    setIfChanged(_versionCodeCtrl, '${_config.versionCode}');
    setIfChanged(_studioDeveloperCtrl, _config.developerName);
    setIfChanged(_descriptionCtrl, _config.description);
    setIfChanged(_themeCtrl, _config.themeColor);
    setIfChanged(_backgroundCtrl, _config.backgroundColor);
  }

  void _updateConfig(StudioConfig next) {
    setState(() => _config = next);
  }

  /* Developer onboarding --------------------------------------------------- */

  String _slugify(String input) {
    final clean = input
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
        .replaceAll(RegExp(r'^-+|-+$'), '');
    return clean.length > 48 ? clean.substring(0, 48).replaceAll(RegExp(r'-+$'), '') : clean;
  }

  Future<void> _saveDeveloper() async {
    if (_savingDeveloper) return;
    final name = _onboardNameCtrl.text.trim();
    final slug = _onboardSlugCtrl.text.trim().toLowerCase();
    final description = _onboardDescCtrl.text.trim();
    final github = _onboardGithubCtrl.text.trim().replaceFirst(RegExp(r'^@'), '');
    final website = _onboardWebsiteCtrl.text.trim();

    if (name.length < 2 || name.length > 60) {
      _toast('Enter a developer name between 2 and 60 characters.');
      return;
    }
    if (!RegExp(r'^[a-z0-9]+(-[a-z0-9]+)*$').hasMatch(slug) || slug.length < 2 || slug.length > 48) {
      _toast('Storefront address must use 2–48 lowercase letters, numbers and single hyphens.');
      return;
    }
    if (description.length < 20 || description.length > 1200) {
      _toast('Describe your work in 20–1200 characters.');
      return;
    }
    if (!RegExp(r'^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$').hasMatch(github)) {
      _toast('Enter a valid GitHub username.');
      return;
    }
    if (website.isNotEmpty && !RegExp(r'^https://.+\..+', caseSensitive: false).hasMatch(website)) {
      _toast('Website must be a full https:// link.');
      return;
    }

    setState(() => _savingDeveloper = true);
    final error = await AppServices.instance.developer.upsertDeveloper(
      name: name,
      slug: slug,
      description: description,
      githubUsername: github,
      githubProfileUrl: 'https://github.com/$github',
      website: website.isEmpty ? null : website,
    );
    if (!mounted) return;
    if (error != null) {
      setState(() => _savingDeveloper = false);
      _toast(error);
      return;
    }
    final developer = await AppServices.instance.developer.fetchCurrent();
    if (!mounted) return;
    setState(() {
      _savingDeveloper = false;
      _developer = developer;
      if (developer != null) {
        _config = _config.copyWith(developerName: developer.name);
        _syncControllers();
      }
    });
    if (developer != null) {
      _toast('Developer profile ready.');
      await _loadHistory(silent: true);
    }
  }

  /* ZIP upload + analysis -------------------------------------------------- */

  String _prettyName(String filename) {
    final base = filename.replaceFirst(RegExp(r'\.zip$', caseSensitive: false), '').replaceAll(RegExp(r'[_-]+'), ' ').trim();
    if (base.isEmpty) return 'My App';
    final words = base.split(RegExp(r'\s+')).map((word) {
      if (word.length <= 2) return word;
      return '${word[0].toUpperCase()}${word.substring(1)}';
    }).join(' ');
    return words.length > 60 ? words.substring(0, 60) : words;
  }

  String _suggestPackage(String slug, String filename) {
    final dev = slug.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
    var app = filename.replaceFirst(RegExp(r'\.zip$', caseSensitive: false), '').toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
    if (app.isEmpty) app = 'app';
    if (RegExp(r'^[0-9]').hasMatch(app)) app = 'app$app';
    final result = 'com.${dev.isEmpty ? 'developer' : dev}.$app';
    return result.length > 100 ? result.substring(0, 100) : result;
  }

  Future<void> _pickZip() async {
    if (_pickingZip || _analyzing || _submitting) return;
    setState(() {
      _pickingZip = true;
      _uploadError = null;
    });
    try {
      final picked = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: const ['zip'],
      );
      if (picked == null) return;
      if (!picked.name.toLowerCase().endsWith('.zip')) {
        setState(() => _uploadError = 'Upload your project as a .zip archive.');
        return;
      }
      final size = await picked.length() ?? 0;
      if (size <= 0) {
        setState(() => _uploadError = 'The selected ZIP file is empty.');
        return;
      }
      if (size > maxStudioZipBytes) {
        setState(() => _uploadError = 'Project archives are limited to 50 MB.');
        return;
      }
      final bytes = await picked.readAsBytes();
      if (bytes.isEmpty) {
        setState(() => _uploadError = 'Could not read that ZIP file. Try selecting it again.');
        return;
      }
      await _acceptZip(bytes, picked.name);
    } catch (error) {
      if (mounted) {
        setState(() => _uploadError = _friendlyError(error));
      }
    } finally {
      if (mounted) setState(() => _pickingZip = false);
    }
  }

  Future<void> _acceptZip(Uint8List bytes, String name) async {
    setState(() {
      _analyzing = true;
      _uploadError = null;
      _zipBytes = bytes;
      _zipName = name;
    });
    try {
      final analysis = await analyzeStudioZipAsync(bytes);
      if (!mounted) return;
      final developerSlug = _developer?.slug ?? '';
      final suggestedName = _prettyName(name);
      final suggestedPackage = _suggestPackage(developerSlug, name);
      setState(() {
        _analysis = analysis;
        _config = _config.copyWith(
          name: suggestedName,
          packageName: suggestedPackage,
          entryPath: analysis.selectedEntry,
          developerName: _config.developerName.trim().isEmpty ? _developerName() : _config.developerName,
        );
        _syncControllers();
        _phase = _Phase.configure;
      });
      if (!analysis.ok) {
        _toast('Fix the blocking errors in the analysis report before building.');
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _analysis = null;
        _zipBytes = null;
        _zipName = '';
        _uploadError = _friendlyError(error);
      });
    } finally {
      if (mounted) setState(() => _analyzing = false);
    }
  }

  Future<void> _changeEntry(String entry) async {
    final bytes = _zipBytes;
    if (bytes == null || _analyzing) return;
    setState(() => _analyzing = true);
    try {
      final analysis = await analyzeStudioZipAsync(bytes, preferredEntry: entry);
      if (!mounted) return;
      setState(() {
        _analysis = analysis;
        _config = _config.copyWith(entryPath: analysis.selectedEntry);
      });
    } catch (error) {
      _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _analyzing = false);
    }
  }

  /* Icon / splash ---------------------------------------------------------- */

  Future<void> _pickIcon() async {
    if (_imageBusy != null) return;
    try {
      final file = await _imagePicker.pickImage(source: ImageSource.gallery);
      if (file == null) return;
      setState(() => _imageBusy = 'icon');
      final bytes = await file.readAsBytes();
      final prepared = await prepareStudioPng(
        input: bytes,
        maxDimension: 512,
        maxBytes: maxStudioIconBytes,
        label: 'Application icon',
      );
      if (!mounted) return;
      setState(() => _icon = prepared);
    } catch (error) {
      _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _imageBusy = null);
    }
  }

  Future<void> _pickSplash() async {
    if (_imageBusy != null) return;
    try {
      final file = await _imagePicker.pickImage(source: ImageSource.gallery);
      if (file == null) return;
      setState(() => _imageBusy = 'splash');
      final bytes = await file.readAsBytes();
      final prepared = await prepareStudioPng(
        input: bytes,
        maxDimension: 1600,
        maxBytes: maxStudioSplashBytes,
        label: 'Splash screen',
      );
      if (!mounted) return;
      setState(() {
        _splash = prepared;
        _showSplash = true;
      });
    } catch (error) {
      _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _imageBusy = null);
    }
  }

  /* Build flow ------------------------------------------------------------- */

  Future<void> _startBuild() async {
    final bytes = _zipBytes;
    final analysis = _analysis;
    if (bytes == null || analysis == null || _submitting) return;
    final errors = validateStudioConfig(_config);
    if (errors.isNotEmpty) {
      _toast(errors.first);
      return;
    }
    if (!analysis.ok) {
      _toast('Fix the blocking project analysis errors before building.');
      return;
    }
    setState(() {
      _submitting = true;
      _uploadLabel = 'Reserving a secure upload slot…';
    });
    String? pendingJobId;
    try {
      final showSplash = _showSplash && _splash != null;
      final prepared = await _repo.prepareBuild(
        filename: _zipName,
        size: bytes.length,
        iconSize: _icon?.bytes.length,
        splashSize: showSplash ? _splash!.bytes.length : null,
      );
      pendingJobId = prepared.jobId;

      if (mounted) setState(() => _uploadLabel = 'Uploading project archive…');
      await _repo.uploadToSignedTarget(prepared.project, bytes, 'application/zip');
      if (_icon != null && prepared.icon != null) {
        if (mounted) setState(() => _uploadLabel = 'Uploading application icon…');
        await _repo.uploadToSignedTarget(prepared.icon!, _icon!.bytes, 'image/png');
      }
      if (showSplash && _splash != null && prepared.splash != null) {
        if (mounted) setState(() => _uploadLabel = 'Uploading splash screen…');
        await _repo.uploadToSignedTarget(prepared.splash!, _splash!.bytes, 'image/png');
      }
      if (mounted) setState(() => _uploadLabel = 'Queueing the Android build…');
      final config = _config.copyWith(
        name: _config.name.trim(),
        packageName: _config.packageName.trim(),
        versionName: _config.versionName.trim(),
        developerName: _config.developerName.trim(),
        description: _config.description.trim(),
        entryPath: analysis.selectedEntry,
        showSplash: showSplash,
      );
      final job = await _repo.startBuild(jobId: prepared.jobId, config: config, entryPath: analysis.selectedEntry);
      pendingJobId = null;
      if (!mounted) return;
      setState(() {
        _config = config;
        _job = job;
        _iconPreviewUrl = null;
        _localIconBytes = _icon?.bytes;
        _phase = _Phase.building;
      });
      _startPolling(job.id);
      unawaited(_loadHistory(silent: true));
    } catch (error) {
      if (pendingJobId != null) {
        unawaited(_repo.deleteBuild(pendingJobId).catchError((_) => ''));
      }
      _toast(_friendlyError(error));
      unawaited(_loadHistory(silent: true));
    } finally {
      if (mounted) {
        setState(() {
          _submitting = false;
          _uploadLabel = '';
        });
      }
    }
  }

  void _startPolling(String jobId) {
    _stopPolling();
    _pollOnce(jobId);
    _pollTimer = Timer.periodic(const Duration(milliseconds: 1200), (_) => _pollOnce(jobId));
    _clockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _phase == _Phase.building) setState(() {});
    });
  }

  Future<void> _pollOnce(String jobId) async {
    if (_polling) return;
    _polling = true;
    try {
      final detail = await _repo.getBuild(jobId);
      if (!mounted) return;
      final job = detail.job;
      setState(() {
        _job = job;
          _iconPreviewUrl = detail.iconPreviewUrl;
      });
      if (job.isSucceeded) {
        _stopPolling();
        if (mounted && _phase == _Phase.building) setState(() => _phase = _Phase.result);
        unawaited(_loadHistory(silent: true));
      } else if (job.isFailed || job.status == 'uploading') {
        _stopPolling();
        unawaited(_loadHistory(silent: true));
      }
    } catch (_) {
      // Keep polling on transient network errors.
    } finally {
      _polling = false;
    }
  }

  void _stopPolling() {
    _pollTimer?.cancel();
    _pollTimer = null;
    _clockTimer?.cancel();
    _clockTimer = null;
  }

  Future<void> _retryBuild(String jobId) async {
    if (_retrying) return;
    setState(() => _retrying = true);
    try {
      final job = await _repo.retryBuild(jobId);
      if (!mounted) return;
      setState(() {
        _job = job;
        _iconPreviewUrl = null;
        _localIconBytes = _icon?.bytes;
        _phase = _Phase.building;
      });
      _startPolling(jobId);
      unawaited(_loadHistory(silent: true));
    } catch (error) {
      _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _retrying = false);
    }
  }

  Future<void> _downloadJob(StudioBuildJob job) async {
    if (_downloading) return;
    setState(() => _downloading = true);
    try {
      final info = await _repo.getDownloadUrl(job.id);
      final device = await AppServices.instance.nativeBridge.deviceInfo();
      final error = await AppServices.instance.downloads.enqueueBuild(
        buildId: job.id,
        appName: job.displayName,
        packageName: job.displayPackage,
        assetUrl: info.url,
        sha256: job.displaySha256,
        sizeBytes: job.displaySize,
        versionName: job.displayVersion,
        versionCode: job.displayVersionCode,
        minSdk: job.result?.minSdk ?? job.apkMinSdk ?? 24,
        deviceSdk: device.sdkInt,
        deviceAbis: device.abis,
        iconUrl: _iconPreviewUrl ?? '',
      );
      _toast(error ?? 'Verified download queued. It installs after checksum verification.');
    } catch (error) {
      _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _downloading = false);
    }
  }

  Future<void> _publishJob(StudioBuildJob job) async {
    final url = '${AppConfig.portalWebUrl}/portal?build=${Uri.encodeComponent(job.id)}&tab=publish';
    await _openUrl(url);
  }

  void _resetNewBuild() {
    _stopPolling();
    setState(() {
      _zipBytes = null;
      _zipName = '';
      _analysis = null;
      _uploadError = null;
      _analyzing = false;
      _pickingZip = false;
      _icon = null;
      _splash = null;
      _showSplash = false;
      _imageBusy = null;
      _job = null;
      _localIconBytes = null;
      _iconPreviewUrl = null;
      _submitting = false;
      _uploadLabel = '';
      _config = StudioConfig.defaults(_developerName());
      _syncControllers();
      _phase = _Phase.upload;
    });
  }

  Future<void> _viewBuild(StudioBuildSummary summary) async {
    if (summary.isActive || summary.isUploading || _historyBusyId != null) return;
    setState(() => _historyBusyId = summary.id);
    try {
      final detail = await _repo.getBuild(summary.id);
      if (!mounted) return;
      setState(() {
        _job = detail.job;
          _iconPreviewUrl = detail.iconPreviewUrl;
        _localIconBytes = null;
        _phase = detail.job.isSucceeded ? _Phase.result : _Phase.building;
      });
      if (detail.job.isActive) _startPolling(summary.id);
    } catch (error) {
      _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _historyBusyId = null);
    }
  }

  Future<void> _downloadSummary(StudioBuildSummary summary) async {
    if (_historyBusyId != null) return;
    setState(() => _historyBusyId = summary.id);
    try {
      final detail = await _repo.getBuild(summary.id);
      if (!mounted) return;
      setState(() => _historyBusyId = null);
      await _downloadJob(detail.job);
    } catch (error) {
      if (mounted) setState(() => _historyBusyId = null);
      _toast(_friendlyError(error));
    }
  }

  Future<void> _rebuildSummary(StudioBuildSummary summary) async {
    if (_historyBusyId != null) return;
    await _retryBuild(summary.id);
  }

  Future<void> _deleteSummary(StudioBuildSummary summary) async {
    if (_historyBusyId != null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => GlassDialog(
        title: 'Delete this build?',
        child: Text(
          'The stored APK and uploaded project files for ${summary.appName} will be removed. This cannot be undone.',
          style: AppText.sans(13, color: AppColors.textSecondary),
        ),
        actions: [
          GlassButton(
            text: 'Cancel',
            style: GlassButtonStyle.secondary,
            width: 100,
            height: 42,
            onPressed: () => Navigator.of(dialogContext).pop(false),
          ),
          GlassButton(
            text: 'Delete',
            style: GlassButtonStyle.danger,
            width: 110,
            height: 42,
            onPressed: () => Navigator.of(dialogContext).pop(true),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _historyBusyId = summary.id);
    try {
      final message = await _repo.deleteBuild(summary.id);
      if (!mounted) return;
      if (_job?.id == summary.id) {
        _resetNewBuild();
        setState(() => _phase = _Phase.history);
      }
      await _loadHistory(silent: true);
      _toast(message);
    } catch (error) {
      _toast(_friendlyError(error));
    } finally {
      if (mounted) setState(() => _historyBusyId = null);
    }
  }

  /* Build ---------------------------------------------------------------- */

  @override
  Widget build(BuildContext context) {
    final side = pageSideInset(context);
    final signedIn = _auth.isSignedIn;
    return Scaffold(
      body: AmbientBackdrop(
        child: SafeArea(
          child: Column(
            children: [
              _header(context, side),
              Expanded(
                child: SingleChildScrollView(
                  physics: appScrollPhysics,
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: EdgeInsets.fromLTRB(side, 4, side, pageBottomInset(context, base: 28)),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 760),
                      child: _body(context, signedIn),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _header(BuildContext context, double side) {
    return Padding(
      padding: EdgeInsets.fromLTRB(side, 4, side, 8),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 760),
          child: Row(
            children: [
              GlassIconButton(
                icon: AppIcons.back,
                tooltip: 'Back',
                onPressed: () => Navigator.of(context).maybePop(),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Web-to-APK Studio', style: AppText.serif(20, weight: FontWeight.w600)),
                    if (_developer != null)
                      Text(
                        _developer!.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.caption(11.5, color: AppColors.textMuted),
                      ),
                  ],
                ),
              ),
              if (_developer != null && _phase != _Phase.history)
                GlassIconButton(
                  icon: AppIcons.history,
                  tooltip: 'Build history',
                  onPressed: () {
                    setState(() => _phase = _Phase.history);
                    unawaited(_loadHistory());
                  },
                ),
              if (_developer != null && _phase == _Phase.history)
                GlassIconButton(
                  icon: AppIcons.close,
                  tooltip: 'Back to studio',
                  onPressed: () => setState(() => _phase = _Phase.upload),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _body(BuildContext context, bool signedIn) {
    if (!signedIn) return _signedOutView();
    if (_checkingDeveloper) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 48),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (_developer == null) return _onboardingView();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _phaseNav(),
        const SizedBox(height: 12),
        if (_phase == _Phase.history)
          StudioHistoryPanel(
            builds: _history,
            loading: _historyLoading,
            onRefresh: () => unawaited(_loadHistory()),
            onView: (item) => unawaited(_viewBuild(item)),
            onDownload: (item) => unawaited(_downloadSummary(item)),
            onRebuild: (item) => unawaited(_rebuildSummary(item)),
            onDelete: (item) => unawaited(_deleteSummary(item)),
            onNewBuild: _resetNewBuild,
            busyId: _historyBusyId,
          )
        else if (_phase == _Phase.upload) _uploadView()
        else if (_phase == _Phase.configure && _analysis != null) _configureView()
        else if (_phase == _Phase.building && _job != null)
          StudioBuildProgressPanel(
            job: _job!,
            onRetry: () => unawaited(_retryBuild(_job!.id)),
            onNewBuild: _resetNewBuild,
            retrying: _retrying,
          )
        else if (_phase == _Phase.result && _job != null)
          StudioBuildResultPanel(
            job: _job!,
            iconPreviewUrl: _iconPreviewUrl,
            localIconBytes: _localIconBytes,
            downloading: _downloading,
            rebuilding: _retrying,
            onDownload: () => unawaited(_downloadJob(_job!)),
            onRebuild: () => unawaited(_retryBuild(_job!.id)),
            onPublish: () => unawaited(_publishJob(_job!)),
            onNewBuild: _resetNewBuild,
          )
        else
          _uploadView(),
      ],
    );
  }

  Widget _phaseNav() {
    final activeJob = _job?.isActive == true;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          GlassChip(
            label: 'Upload',
            icon: AppIcons.upload,
            selected: _phase == _Phase.upload,
            onTap: () {
              if (_submitting || activeJob) {
                if (activeJob) _toast('A build is in progress. Wait for it to finish before starting a new project.');
                return;
              }
              _resetNewBuild();
            },
          ),
          const SizedBox(width: 8),
          GlassChip(
            label: 'Configure',
            icon: AppIcons.source,
            selected: _phase == _Phase.configure,
            onTap: _analysis == null
                ? null
                : () {
                    if (activeJob || _submitting) {
                      _toast('A build is in progress. Wait for it to finish before editing.');
                      return;
                    }
                    setState(() => _phase = _Phase.configure);
                  },
          ),
          const SizedBox(width: 8),
          GlassChip(
            label: 'Build',
            icon: AppIcons.studio,
            selected: _phase == _Phase.building || _phase == _Phase.result,
            onTap: _job == null ? null : () => setState(() => _phase = _job!.isSucceeded ? _Phase.result : _Phase.building),
          ),
          const SizedBox(width: 8),
          GlassChip(
            label: 'History',
            icon: AppIcons.history,
            selected: _phase == _Phase.history,
            onTap: () {
              setState(() => _phase = _Phase.history);
              unawaited(_loadHistory());
            },
          ),
        ],
      ),
    );
  }

  /* Signed out / onboarding ------------------------------------------------ */

  Widget _signedOutView() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const StudioPanelHeader(
          kicker: 'Web-to-APK Studio',
          title: 'Turn a web project into a signed Android app.',
          subtitle: 'Sign in with your MeowPack developer account to upload a ZIP project, configure the Android wrapper and build a real signed APK.',
        ),
        const SizedBox(height: 16),
        GlassPanel(
          padding: const EdgeInsets.all(AppSpacing.lg),
          radius: 24,
          child: Column(
            children: [
              Icon(AppIcons.studio, size: 42, color: AppColors.brand),
              const SizedBox(height: 10),
              Text('Sign in to open the studio', style: AppText.serif(19, weight: FontWeight.w600)),
              const SizedBox(height: 6),
              Text(
                'One MeowPack account works on the site and in the Android app. Projects are built with the real Android SDK and Gradle on an isolated worker — never executed on this device or website.',
                textAlign: TextAlign.center,
                style: AppText.caption(12, color: AppColors.textMuted),
              ),
              const SizedBox(height: 14),
              GlassButton(
                text: 'Sign in or create account',
                icon: const Icon(AppIcons.profile),
                width: 280,
                onPressed: _openAuth,
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _onboardingView() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const StudioPanelHeader(
          kicker: 'Developer profile',
          title: 'Open your developer account.',
          subtitle:
              'The studio belongs to your public MeowPack developer profile. Add your studio details once — you can edit them later on meowpack.vercel.app.',
        ),
        const SizedBox(height: 16),
        GlassPanel(
          padding: const EdgeInsets.all(AppSpacing.md),
          radius: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              GlassTextField(
                label: 'Developer or studio name',
                hint: 'For example, North Window Studio',
                controller: _onboardNameCtrl,
                onChanged: (value) {
                  if (!_onboardSlugTouched) {
                    _onboardSlugCtrl.text = _slugify(value);
                  }
                },
              ),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'Storefront address',
                hint: 'your-studio',
                controller: _onboardSlugCtrl,
                onChanged: (value) {
                  _onboardSlugCtrl.text = value.toLowerCase().replaceAll(RegExp(r'[^a-z0-9-]'), '');
                  _onboardSlugCtrl.selection = TextSelection.collapsed(offset: _onboardSlugCtrl.text.length);
                  _onboardSlugTouched = true;
                },
              ),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'GitHub username',
                hint: 'your-handle',
                controller: _onboardGithubCtrl,
              ),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'About your work',
                hint: 'What do you make, and what should people expect from your apps or games?',
                controller: _onboardDescCtrl,
                maxLines: 3,
              ),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'Website (optional)',
                hint: 'https://your-site.com',
                controller: _onboardWebsiteCtrl,
                keyboardType: TextInputType.url,
              ),
              const SizedBox(height: 16),
              GlassButton(
                text: _savingDeveloper ? 'Creating developer account…' : 'Create developer profile',
                icon: const Icon(AppIcons.done),
                onPressed: _savingDeveloper ? null : _saveDeveloper,
              ),
              const SizedBox(height: 8),
              Text(
                'Your email stays private. Your developer profile becomes visible as soon as you create it. Description must be 20–1200 characters.',
                style: AppText.caption(11, color: AppColors.textMuted),
              ),
            ],
          ),
        ),
      ],
    );
  }

  /* Upload view ------------------------------------------------------------ */

  Widget _uploadView() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const StudioPanelHeader(
          kicker: 'Web-to-APK Studio',
          title: 'Turn the web you built into a signed Android app.',
          subtitle:
              'Upload a ZIP with index.html, CSS, JavaScript and assets. MeowPack analyses the project, wraps it in a secure Android WebView shell, builds it with Gradle on an isolated worker, signs it and gives you an installable APK.',
        ),
        const SizedBox(height: 14),
        GlassPanel(
          padding: const EdgeInsets.all(AppSpacing.lg),
          radius: 26,
          child: Column(
            children: [
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(color: AppColors.ink, borderRadius: BorderRadius.circular(20)),
                alignment: Alignment.center,
                child: _analyzing || _pickingZip
                    ? const SizedBox(width: 26, height: 26, child: CircularProgressIndicator(strokeWidth: 2.5, color: AppColors.white))
                    : const Icon(AppIcons.upload, color: AppColors.white, size: 28),
              ),
              const SizedBox(height: 12),
              Text(
                _analyzing ? 'Reading your project…' : 'Choose your project ZIP',
                style: AppText.serif(20, weight: FontWeight.w600),
              ),
              const SizedBox(height: 6),
              Text(
                'The archive is inspected locally first and never executed on the MeowPack website or API. Supported structure: MyGame/index.html, style.css, script.js and an assets folder.',
                textAlign: TextAlign.center,
                style: AppText.caption(12, color: AppColors.textMuted),
              ),
              const SizedBox(height: 14),
              GlassButton(
                text: _analyzing || _pickingZip ? 'Analyzing…' : 'Choose ZIP archive',
                icon: const Icon(AppIcons.upload),
                width: 260,
                height: 48,
                onPressed: _pickingZip || _analyzing ? null : _pickZip,
              ),
              const SizedBox(height: 8),
              Text(
                'ZIP up to 50 MB · index.html required · nested folders and local libraries supported',
                textAlign: TextAlign.center,
                style: AppText.caption(11, color: AppColors.textFaint),
              ),
              if (_uploadError != null) ...[
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(11),
                  decoration: BoxDecoration(
                    color: AppColors.errorSurface,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFFDFBCB1)),
                  ),
                  child: Text(_uploadError!, style: AppText.sans(12, color: AppColors.danger, weight: FontWeight.w600)),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
        const _FeatureRow(
          icon: AppIcons.layers,
          title: 'Real Android build',
          body: 'Android SDK, JDK and Gradle run a genuine WebView wrapper build — never a simulated APK.',
        ),
        const SizedBox(height: 8),
        const _FeatureRow(
          icon: AppIcons.installed,
          title: 'Signed and validated',
          body: 'Every APK is aligned, signed, signature-verified and checked for package, version and permissions.',
        ),
        const SizedBox(height: 8),
        const _FeatureRow(
          icon: AppIcons.openExternal,
          title: 'Publish to MeowPack',
          body: 'Send the finished APK into the existing MeowPack publishing flow with metadata prefilled.',
        ),
        if (_history.isNotEmpty) ...[
          const SizedBox(height: 12),
          GlassPanel(
            padding: const EdgeInsets.all(12),
            radius: 18,
            child: Row(
              children: [
                Icon(AppIcons.history, color: AppColors.brand),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'You have ${_history.length} saved build${_history.length == 1 ? '' : 's'} in history.',
                    style: AppText.sans(12.5, weight: FontWeight.w600),
                  ),
                ),
                GlassButton(
                  text: 'History',
                  style: GlassButtonStyle.secondary,
                  width: 108,
                  height: 38,
                  onPressed: () {
                    setState(() => _phase = _Phase.history);
                    unawaited(_loadHistory());
                  },
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }

  /* Configure view --------------------------------------------------------- */

  Widget _configureView() {
    final analysis = _analysis!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        StudioAnalysisPanel(
          analysis: analysis,
          zipName: _zipName,
          zipSize: _zipBytes?.length ?? 0,
          analyzing: _analyzing,
          onEntryChanged: (entry) => unawaited(_changeEntry(entry)),
          onChooseAnother: () => unawaited(_pickZip()),
        ),
        if (!analysis.ok) ...[
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppColors.errorSurface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFFDFBCB1)),
            ),
            child: Text(
              'This project has ${analysis.errorCount} blocking error(s). Fix the files and upload a new ZIP before building.',
              style: AppText.sans(12, color: AppColors.danger, weight: FontWeight.w600),
            ),
          ),
        ],
        const SizedBox(height: 12),
        GlassPanel(
          padding: const EdgeInsets.all(AppSpacing.md),
          radius: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const StudioPanelHeader(
                kicker: 'Application configuration',
                title: 'Shape the Android app.',
                subtitle:
                    'These values become the Android manifest, launcher label, resources and metadata used later when publishing to MeowPack.',
              ),
              const SizedBox(height: 16),
              const _SectionLabel(number: '01', title: 'Application identity', subtitle: 'Package name, version and developer details baked into the APK.'),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'Application name',
                controller: _nameCtrl,
                onChanged: (value) => _updateConfig(_config.copyWith(name: value)),
              ),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'Package name',
                hint: 'com.developer.mygame',
                controller: _packageCtrl,
                onChanged: (value) => _updateConfig(_config.copyWith(packageName: value.replaceAll(RegExp(r'\s+'), ''))),
              ),
              const SizedBox(height: 4),
              Text('Unique Android ID. Letters, numbers and dots.', style: AppText.caption(11, color: AppColors.textMuted)),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: GlassTextField(
                      label: 'Application version',
                      hint: '1.0.0',
                      controller: _versionCtrl,
                      onChanged: (value) => _updateConfig(_config.copyWith(versionName: value.replaceAll(RegExp(r'\s+'), ''))),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: GlassTextField(
                      label: 'Version code',
                      hint: '1',
                      controller: _versionCodeCtrl,
                      keyboardType: TextInputType.number,
                      onChanged: (value) => _updateConfig(_config.copyWith(versionCode: int.tryParse(value) ?? 0)),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'Developer name',
                controller: _studioDeveloperCtrl,
                onChanged: (value) => _updateConfig(_config.copyWith(developerName: value)),
              ),
              const SizedBox(height: 12),
              GlassTextField(
                label: 'Application description',
                hint: 'What does your game or web app do?',
                controller: _descriptionCtrl,
                maxLines: 3,
                onChanged: (value) => _updateConfig(_config.copyWith(description: value)),
              ),
              const SizedBox(height: 6),
              Text(
                'Used on the build result and prefilled when publishing to MeowPack. ${_config.description.length} / 4000',
                style: AppText.caption(11, color: AppColors.textMuted),
              ),
              const SizedBox(height: 18),
              const _SectionLabel(number: '02', title: 'Icon & splash screen', subtitle: 'Pick PNG, JPEG or WebP images. They are converted to Android-ready PNGs automatically.'),
              const SizedBox(height: 12),
              StudioImageField(
                title: 'Application icon',
                subtitle: 'Optional · default MeowPack-style launcher icon',
                image: _icon,
                busy: _imageBusy == 'icon',
                onPick: () => unawaited(_pickIcon()),
                onRemove: _icon == null ? null : () => setState(() => _icon = null),
              ),
              const SizedBox(height: 10),
              StudioImageField(
                title: 'Splash screen',
                subtitle: 'Optional · shown briefly while the app loads',
                image: _splash,
                busy: _imageBusy == 'splash',
                square: false,
                onPick: () => unawaited(_pickSplash()),
                onRemove: _splash == null
                    ? null
                    : () => setState(() {
                          _splash = null;
                          _showSplash = false;
                        }),
              ),
              if (_splash != null)
                StudioToggleRow(
                  title: 'Show splash screen on launch',
                  subtitle: 'Disable to keep the image uploaded but skip the splash overlay.',
                  value: _showSplash,
                  onChanged: (value) => setState(() => _showSplash = value),
                ),
              const SizedBox(height: 18),
              const _SectionLabel(number: '03', title: 'Appearance & behavior', subtitle: 'Colors, orientation, system bars, permissions and screen behavior.'),
              const SizedBox(height: 12),
              StudioColorField(
                label: 'Theme color',
                value: _config.themeColor,
                controller: _themeCtrl,
                onChanged: (value) => _updateConfig(_config.copyWith(themeColor: value)),
              ),
              const SizedBox(height: 14),
              StudioColorField(
                label: 'Background color',
                value: _config.backgroundColor,
                controller: _backgroundCtrl,
                onChanged: (value) => _updateConfig(_config.copyWith(backgroundColor: value)),
              ),
              const SizedBox(height: 16),
              Text('Screen orientation', style: AppText.caption(11, color: AppColors.textSecondary)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final orientation in const ['portrait', 'landscape', 'auto'])
                    GlassChip(
                      label: orientation == 'portrait'
                          ? 'Portrait'
                          : orientation == 'landscape'
                              ? 'Landscape'
                              : 'Auto',
                      selected: _config.orientation == orientation,
                      onTap: () => _updateConfig(_config.copyWith(orientation: orientation)),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              Text('Navigation bar behavior', style: AppText.caption(11, color: AppColors.textSecondary)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final behavior in const ['visible', 'hidden', 'immersive'])
                    GlassChip(
                      label: behavior == 'visible'
                          ? 'Visible'
                          : behavior == 'hidden'
                              ? 'Hidden'
                              : 'Immersive',
                      selected: _config.navBarBehavior == behavior,
                      onTap: () => _updateConfig(_config.copyWith(navBarBehavior: behavior)),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              StudioToggleRow(
                title: 'Fullscreen mode',
                subtitle: 'Hide system bars and use an immersive edge-to-edge canvas. Good for games.',
                value: _config.fullscreen,
                onChanged: (value) => _updateConfig(_config.copyWith(fullscreen: value)),
              ),
              StudioToggleRow(
                title: 'Status bar visible',
                subtitle: 'Keep the clock and battery indicator visible unless fullscreen is enabled.',
                value: _config.statusBarVisible,
                onChanged: (value) => _updateConfig(_config.copyWith(statusBarVisible: value)),
              ),
              StudioToggleRow(
                title: 'Internet permission',
                subtitle: analysis.externalDomains.isNotEmpty
                    ? 'Required by the external domains detected in your project.'
                    : 'Only needed if your app loads remote URLs or calls online APIs.',
                value: _config.internetPermission,
                onChanged: (value) => _updateConfig(_config.copyWith(internetPermission: value)),
              ),
              StudioToggleRow(
                title: 'Keep screen awake',
                subtitle: 'Prevent the display from sleeping while the app is open.',
                value: _config.keepScreenAwake,
                onChanged: (value) => _updateConfig(_config.copyWith(keepScreenAwake: value)),
              ),
              const SizedBox(height: 14),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.textPrimary.withValues(alpha: 0.04),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('READY TO COMPILE', style: AppText.label(10.5, color: AppColors.brand)),
                    const SizedBox(height: 4),
                    Text(
                      '${_config.packageName.isEmpty ? 'com.developer.app' : _config.packageName} · v${_config.versionName.isEmpty ? '1.0.0' : _config.versionName} (code ${_config.versionCode})',
                      style: AppText.sans(13, weight: FontWeight.w700),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      'Real Android SDK + Gradle build on the worker. Usually 30–90 seconds. Nothing runs on this device while the worker builds.',
                      style: AppText.caption(11.5, color: AppColors.textMuted),
                    ),
                    if (_submitting) ...[
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                          const SizedBox(width: 8),
                          Expanded(child: Text(_uploadLabel.isEmpty ? 'Starting build…' : _uploadLabel, style: AppText.caption(11.5, color: AppColors.textSecondary))),
                        ],
                      ),
                    ],
                    const SizedBox(height: 12),
                    GlassButton(
                      text: _submitting ? 'Starting build…' : 'Build signed APK',
                      icon: const Icon(AppIcons.studio),
                      onPressed: _submitting || _imageBusy != null || !analysis.ok ? null : _startBuild,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _FeatureRow extends StatelessWidget {
  const _FeatureRow({required this.icon, required this.title, required this.body});
  final IconData icon;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return GlassPanel(
      padding: const EdgeInsets.all(13),
      radius: 18,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(color: AppColors.brandSurface, borderRadius: BorderRadius.circular(12)),
            alignment: Alignment.center,
            child: Icon(icon, size: 19, color: AppColors.brand),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppText.serif(15, weight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(body, style: AppText.caption(11.5, color: AppColors.textMuted)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel({required this.number, required this.title, required this.subtitle});
  final String number;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(number, style: AppText.serif(20, color: AppColors.brand)),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: AppText.serif(16, weight: FontWeight.w600)),
              const SizedBox(height: 2),
              Text(subtitle, style: AppText.caption(11.5, color: AppColors.textMuted)),
            ],
          ),
        ),
      ],
    );
  }
}
