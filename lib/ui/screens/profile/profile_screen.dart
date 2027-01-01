import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_scroll.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/auth_controller.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../../data/repositories/download_controller.dart';
import '../../components/app_tile.dart';
import '../../components/glass_button.dart';
import '../../components/glass_dialog.dart';
import '../../components/glass_field.dart';
import '../../components/glass_panel.dart';
import '../../components/glass_snackbar.dart';
import '../../components/liquid_glass.dart';
import '../../components/responsive_actions.dart';
import '../../components/section_header.dart';
import '../../components/skeleton.dart';
import '../../components/sticky_header.dart';
import '../auth/auth_screen.dart';
import '../details/details_screen.dart';
import '../web_to_apk/web_to_apk_screen.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final AuthController _auth = AppServices.instance.auth;
  final CatalogRepository _catalog = AppServices.instance.catalog;
  final DownloadController _downloads = AppServices.instance.downloads;
  late final _autoUpdates = AppServices.instance.autoUpdates;

  List<Application> _saved = [];
  bool _loadingSaved = false;
  bool _signingOut = false;
  String _versionName = '0.6.8';
  String _downloadsSummary = '';

  @override
  void initState() {
    super.initState();
    _auth.addListener(_onAuthChanged);
    _downloads.addListener(_onDownloadsChanged);
    _loadSaved();
    _loadVersion();
  }

  @override
  void dispose() {
    _auth.removeListener(_onAuthChanged);
    _downloads.removeListener(_onDownloadsChanged);
    super.dispose();
  }

  void _onAuthChanged() {
    if (!mounted) return;
    setState(() {});
    _loadSaved();
  }

  void _onDownloadsChanged() {
    if (!mounted) return;
    // Progress ticks change bytes, not these counts; only rebuild when the
    // visible summary actually changes.
    final summary = '${_downloads.records.length}|${_downloads.activeCount}';
    if (summary == _downloadsSummary) return;
    _downloadsSummary = summary;
    setState(() {});
  }

  Future<void> _loadVersion() async {
    final info = await AppServices.instance.nativeBridge.deviceInfo();
    if (!mounted) return;
    setState(() => _versionName = info.versionName);
  }

  Future<void> _loadSaved() async {
    if (!_auth.isSignedIn) {
      if (mounted) setState(() => _saved = []);
      return;
    }
    if (mounted) setState(() => _loadingSaved = true);
    final apps = await _catalog.fetchWishlist('saved');
    if (!mounted) return;
    setState(() {
      _saved = apps;
      _loadingSaved = false;
    });
  }

  Future<void> _openAuth() async {
    await Navigator.of(context).push(MeowPackPageRoute(builder: (_) => const AuthScreen()));
    if (!mounted) return;
    setState(() {});
    await _loadSaved();
  }

  Future<void> _openWebToApkStudio() async {
    if (!_auth.isSignedIn) {
      await Navigator.of(context).push(MeowPackPageRoute(builder: (_) => const AuthScreen()));
      if (!mounted || !_auth.isSignedIn) return;
    }
    await Navigator.of(context).push(MeowPackPageRoute(builder: (_) => const WebToApkScreen()));
  }

  Future<void> _enableAutoUpdate() async {
    final allow = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => GlassDialog(
        title: 'Allow automatic app updates?',
        actions: [
          GlassButton(
            text: 'Not now',
            style: GlassButtonStyle.secondary,
            height: 40,
            width: 96,
            onPressed: () => Navigator.of(dialogContext).pop(false),
          ),
          GlassButton(
            text: 'Allow',
            height: 40,
            width: 96,
            onPressed: () => Navigator.of(dialogContext).pop(true),
          ),
        ],
        child: Text(
          'MeowPack will check the apps you installed from MeowPack for newer versions. Each update is downloaded only from its verified release link, checked against its SHA-256 checksum, and then installed through Android\'s installer. You can turn this off anytime in Profile.',
          style: AppText.sans(13, color: AppColors.textSecondary, height: 1.45),
        ),
      ),
    );
    if (allow != true || !mounted) return;
    await _autoUpdates.setEnabled(true);
    if (!mounted) return;
    final canInstall = await AppServices.instance.nativeBridge.canInstallPackages();
    if (!canInstall) {
      await AppServices.instance.nativeBridge.requestInstallPermission();
      if (!mounted) return;
      _toast('Turn on “Allow from this source” so updates can install automatically.');
      return;
    }
    _toast('Auto-update is on. New releases install automatically after verification.');
  }

  Future<void> _disableAutoUpdate() async {
    await _autoUpdates.setEnabled(false);
    if (!mounted) return;
    _toast('Auto-update turned off.');
  }

  Future<void> _checkUpdatesNow() async {
    _toast('Checking installed apps for updates…');
    await _autoUpdates.checkForUpdates(force: true);
    if (!mounted) return;
    _toast('Update check finished. New releases download automatically.');
  }

  Future<void> _editProfile() async {
    final profile = _auth.profile;
    final nameCtrl = TextEditingController(text: profile?.displayName ?? '');
    final bioCtrl = TextEditingController(text: profile?.bio ?? '');
    final saved = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        final maxHeight = MediaQuery.sizeOf(dialogContext).height * 0.82;
        return Dialog(
          backgroundColor: Colors.transparent,
          insetPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: 440, maxHeight: maxHeight),
            child: GlassPanel(
              tone: LiquidGlassTone.strong,
              radius: 26,
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Edit profile', style: AppText.serif(20, weight: FontWeight.w600)),
                  const SizedBox(height: 12),
                  Flexible(
                    child: SingleChildScrollView(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          GlassTextField(label: 'Display name', controller: nameCtrl),
                          const SizedBox(height: 10),
                          GlassTextField(label: 'Bio', hint: 'A few words about you', controller: bioCtrl, maxLines: 3),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  ResponsiveActions(
                    leading: GlassButton(
                      text: 'Cancel',
                      style: GlassButtonStyle.secondary,
                      height: 44,
                      onPressed: () => Navigator.of(dialogContext).pop(false),
                    ),
                    trailing: GlassButton(
                      text: 'Save',
                      height: 44,
                      onPressed: () => Navigator.of(dialogContext).pop(true),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
    if (saved != true) return;
    _toast('Saving profile…');
    final error = await _auth.updateProfile(
      displayName: nameCtrl.text.trim(),
      bio: bioCtrl.text.trim(),
    );
    if (!mounted) return;
    _toast(error ?? 'Profile updated.');
  }

  Future<void> _signOut() async {
    if (_signingOut) return;
    setState(() => _signingOut = true);
    await _auth.signOut();
    if (!mounted) return;
    setState(() {
      _signingOut = false;
      _saved = [];
    });
    _toast('Signed out.');
  }

  Future<void> _openUrl(String url) async {
    try {
      await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } catch (_) {
      _toast('Could not open the link.');
    }
  }

  void _toast(String text) {
    if (!mounted) return;
    showGlassSnackBar(context, text);
  }

  @override
  Widget build(BuildContext context) {
    final profile = _auth.profile;
    final signedIn = _auth.isSignedIn;
    final side = pageSideInset(context);

    return CustomScrollView(
      physics: appScrollPhysics,
      slivers: [
        StickyPageTitleHeader(
          title: 'Profile',
          subtitle: signedIn ? 'Saved apps, reviews and downloads.' : 'Sign in to sync your library.',
          side: side,
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.fromLTRB(side, AppSpacing.xs, side, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                  if (!signedIn)
                    GlassPanel(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      child: Column(
                        children: [
                          LiquidGlass(
                            width: 72,
                            height: 72,
                            radius: AppRadius.xl,
                            elevated: false,
                            child: Center(
                              child: Icon(AppIcons.profile, size: 34, color: AppColors.brand),
                            ),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          Text('Welcome to MeowPack', style: AppText.serif(19, weight: FontWeight.w600)),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            'Save apps, write reviews and track downloads.',
                            textAlign: TextAlign.center,
                            style: AppText.caption(12, color: AppColors.textMuted),
                          ),
                          const SizedBox(height: AppSpacing.md),
                          GlassButton(
                            text: 'Sign in or create account',
                            onPressed: _openAuth,
                          ),
                        ],
                      ),
                    )
                  else
                    GlassPanel(
                      padding: const EdgeInsets.all(AppSpacing.md),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              LiquidGlass(
                                width: 54,
                                height: 54,
                                radius: 27,
                                elevated: false,
                                child: Center(
                                  child: Text(
                                    _initial(profile?.displayName.isNotEmpty == true
                                        ? profile!.displayName
                                        : (_auth.email ?? 'E')),
                                    style: AppText.serif(22, weight: FontWeight.w600, color: AppColors.brand),
                                  ),
                                ),
                              ),
                              const SizedBox(width: AppSpacing.sm),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      profile?.displayName.isNotEmpty == true
                                          ? profile!.displayName
                                          : 'MeowPack member',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: AppText.serif(19, weight: FontWeight.w600),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      _auth.email ?? '',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: AppText.caption(12, color: AppColors.textMuted),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          if ((profile?.bio ?? '').isNotEmpty) ...[
                            const SizedBox(height: AppSpacing.sm),
                            Text(profile!.bio!, style: AppText.sans(13, color: AppColors.textSecondary)),
                          ],
                          const SizedBox(height: 14),
                          ResponsiveActions(
                            leading: GlassButton(
                              text: 'Edit profile',
                              style: GlassButtonStyle.secondary,
                              height: 44,
                              onPressed: _signingOut ? null : _editProfile,
                            ),
                            trailing: GlassButton(
                              text: _signingOut ? 'Signing out…' : 'Sign out',
                              style: GlassButtonStyle.secondary,
                              height: 44,
                              onPressed: _signingOut ? null : _signOut,
                            ),
                          ),
                          const SizedBox(height: 14),
                          Row(
                            children: [
                              _Stat(label: 'Downloads', value: '${_downloads.records.length}'),
                              _Stat(label: 'Saved', value: '${_saved.length}'),
                              _Stat(label: 'Active', value: '${_downloads.activeCount}'),
                            ],
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: AppSpacing.md),
                  GlassPanel(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 46,
                              height: 46,
                              decoration: BoxDecoration(
                                color: AppColors.brandSurface,
                                borderRadius: BorderRadius.circular(14),
                              ),
                              alignment: Alignment.center,
                              child: Icon(AppIcons.studio, color: AppColors.brand, size: 23),
                            ),
                            const SizedBox(width: AppSpacing.sm),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Web-to-APK Studio', style: AppText.serif(17, weight: FontWeight.w600)),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Turn a ZIP project into a signed Android APK, right inside MeowPack.',
                                    style: AppText.caption(11.5, color: AppColors.textMuted),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        GlassButton(
                          text: 'Open Web-to-APK Studio',
                          icon: const Icon(AppIcons.studio),
                          style: GlassButtonStyle.secondary,
                          height: 44,
                          onPressed: _openWebToApkStudio,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  AnimatedBuilder(
                    animation: _autoUpdates,
                    builder: (context, _) {
                      final enabled = _autoUpdates.enabled;
                      return GlassPanel(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 46,
                                  height: 46,
                                  decoration: BoxDecoration(
                                    color: AppColors.brandSurface,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  alignment: Alignment.center,
                                  child: Icon(AppIcons.install, color: AppColors.brand, size: 23),
                                ),
                                const SizedBox(width: AppSpacing.sm),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Auto-update installed apps',
                                        style: AppText.serif(17, weight: FontWeight.w600),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        enabled
                                            ? 'On · New MeowPack releases download, verify and install automatically.'
                                            : 'Off · Let MeowPack update apps you installed from it automatically.',
                                        style: AppText.caption(11.5, color: AppColors.textMuted),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            ResponsiveActions(
                              leading: GlassButton(
                                text: enabled ? 'Turn off' : 'Enable auto-update',
                                icon: Icon(enabled ? AppIcons.close : AppIcons.install),
                                style: GlassButtonStyle.secondary,
                                height: 44,
                                onPressed: enabled ? _disableAutoUpdate : _enableAutoUpdate,
                              ),
                              trailing: GlassButton(
                                text: 'Check now',
                                style: GlassButtonStyle.secondary,
                                height: 44,
                                onPressed: enabled ? _checkUpdatesNow : null,
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  SectionHeader(
                    title: 'Saved for later',
                    subtitle: signedIn ? 'Apps you bookmarked' : null,
                  ),
                ],
              ),
            ),
        ),
        if (!signedIn)
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(side, 6, side, 0),
              child: Text(
                'Sign in to see the apps you saved.',
                style: AppText.sans(13, color: AppColors.textMuted),
              ),
            ),
          )
        else if (_loadingSaved)
          SliverPadding(
            padding: EdgeInsets.fromLTRB(side, 10, side, 0),
            sliver: SliverGrid(
              gridDelegate: appGridDelegate(context),
              delegate: SliverChildBuilderDelegate(
                (_, _) => const Skeleton(height: double.infinity, radius: 24),
                childCount: 2,
              ),
            ),
          )
        else if (_saved.isEmpty)
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(side, 6, side, 0),
              child: Text(
                'No saved apps yet. Tap the bookmark on an app to keep it here.',
                style: AppText.sans(13, color: AppColors.textMuted),
              ),
            ),
          )
        else
          SliverPadding(
            padding: EdgeInsets.fromLTRB(side, 10, side, 0),
            sliver: SliverGrid(
              gridDelegate: appGridDelegate(context),
              delegate: SliverChildBuilderDelegate(
                (context, index) {
                  final app = _saved[index];
                  final heroTag = 'profile-${app.id}';
                  return AppTile(
                    app: app,
                    heroTag: heroTag,
                    onTap: () => Navigator.of(context).push(
                      MeowPackPageRoute(
                        builder: (_) => DetailsScreen(applicationId: app.id, heroTag: heroTag, preview: app),
                      ),
                    ),
                  );
                },
                childCount: _saved.length,
              ),
            ),
          ),
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.fromLTRB(side, AppSpacing.lg, side, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Divider(height: 1, color: AppColors.borderSubtle),
                const SizedBox(height: AppSpacing.md),
                Text('About MeowPack', style: AppText.serif(17, weight: FontWeight.w600)),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  'MeowPack $_versionName · A quiet marketplace for Android apps and games.',
                  style: AppText.caption(12, color: AppColors.textMuted),
                ),
                const SizedBox(height: AppSpacing.sm),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: GlassButton(
                    text: 'Visit meowpack.vercel.app',
                    style: GlassButtonStyle.secondary,
                    width: 220,
                    height: 40,
                    onPressed: () => _openUrl('https://meowpack.vercel.app'),
                  ),
                ),
              ],
            ),
          ),
        ),
        SliverToBoxAdapter(child: SizedBox(height: pageBottomInset(context, base: 28))),
      ],
    );
  }

  String _initial(String name) {
    final trimmed = name.trim();
    return trimmed.isEmpty ? 'E' : trimmed[0].toUpperCase();
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(value, maxLines: 1, style: AppText.serif(20, weight: FontWeight.w600)),
          ),
          const SizedBox(height: 1),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(label, maxLines: 1, style: AppText.caption(11, color: AppColors.textMuted)),
          ),
        ],
      ),
    );
  }
}
