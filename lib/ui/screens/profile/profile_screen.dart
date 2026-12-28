import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_text.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/auth_controller.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../../data/repositories/download_controller.dart';
import '../../components/app_tile.dart';
import '../../components/elvett_mark.dart';
import '../../components/glass_button.dart';
import '../../components/glass_field.dart';
import '../../components/glass_panel.dart';
import '../../components/glass_snackbar.dart';
import '../../components/liquid_glass.dart';
import '../../components/section_header.dart';
import '../../components/skeleton.dart';
import '../auth/auth_screen.dart';
import '../details/details_screen.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final AuthController _auth = AppServices.instance.auth;
  final CatalogRepository _catalog = AppServices.instance.catalog;
  final DownloadController _downloads = AppServices.instance.downloads;

  List<Application> _saved = [];
  bool _loadingSaved = false;
  String _versionName = '0.5.0';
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
    await Navigator.of(context).push(ElvettPageRoute(builder: (_) => const AuthScreen()));
    if (!mounted) return;
    setState(() {});
    await _loadSaved();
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
          insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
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
                  Row(
                    children: [
                      Expanded(
                        child: GlassButton(
                          text: 'Cancel',
                          style: GlassButtonStyle.secondary,
                          height: 44,
                          onPressed: () => Navigator.of(dialogContext).pop(false),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: GlassButton(
                          text: 'Save',
                          height: 44,
                          onPressed: () => Navigator.of(dialogContext).pop(true),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
    if (saved != true) return;
    final error = await _auth.updateProfile(
      displayName: nameCtrl.text.trim(),
      bio: bioCtrl.text.trim(),
    );
    if (!mounted) return;
    _toast(error ?? 'Profile updated.');
  }

  Future<void> _signOut() async {
    await _auth.signOut();
    if (!mounted) return;
    setState(() => _saved = []);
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

    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
      slivers: [
        SliverToBoxAdapter(
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const ElvettWordmark(size: 22),
                  const SizedBox(height: 16),
                  Text('You', style: AppText.serif(26, weight: FontWeight.w500)),
                  const SizedBox(height: 4),
                  Text(
                    signedIn
                        ? 'Your saved apps, reviews and queue in one place.'
                        : 'Sign in to keep your library in sync.',
                    style: AppText.caption(12, color: AppColors.muted),
                  ),
                  const SizedBox(height: 16),
                  if (!signedIn)
                    GlassPanel(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        children: [
                          const LiquidGlass(
                            width: 72,
                            height: 72,
                            radius: 24,
                            elevated: false,
                            child: Center(child: Icon(Icons.person_outline_rounded, size: 34, color: AppColors.bronze)),
                          ),
                          const SizedBox(height: 12),
                          Text('Welcome to Elvett', style: AppText.serif(19, weight: FontWeight.w600)),
                          const SizedBox(height: 6),
                          Text(
                            'Create an account to save apps, write reviews and get your own download queue.',
                            textAlign: TextAlign.center,
                            style: AppText.caption(12, color: AppColors.muted),
                          ),
                          const SizedBox(height: 16),
                          GlassButton(
                            text: 'Sign in or create account',
                            onPressed: _openAuth,
                          ),
                        ],
                      ),
                    )
                  else
                    GlassPanel(
                      padding: const EdgeInsets.all(18),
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
                                    style: AppText.serif(22, weight: FontWeight.w600, color: AppColors.bronze),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      profile?.displayName.isNotEmpty == true
                                          ? profile!.displayName
                                          : 'Elvett member',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: AppText.serif(19, weight: FontWeight.w600),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      _auth.email ?? '',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: AppText.caption(12, color: AppColors.muted),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          if ((profile?.bio ?? '').isNotEmpty) ...[
                            const SizedBox(height: 12),
                            Text(profile!.bio!, style: AppText.sans(13, color: AppColors.inkSoft)),
                          ],
                          const SizedBox(height: 14),
                          Row(
                            children: [
                              Expanded(
                                child: GlassButton(
                                  text: 'Edit profile',
                                  style: GlassButtonStyle.secondary,
                                  height: 42,
                                  onPressed: _editProfile,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: GlassButton(
                                  text: 'Sign out',
                                  style: GlassButtonStyle.secondary,
                                  height: 42,
                                  onPressed: _signOut,
                                ),
                              ),
                            ],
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
                  const SizedBox(height: 22),
                  SectionHeader(
                    title: 'Saved for later',
                    subtitle: signedIn ? 'Apps you bookmarked' : null,
                  ),
                ],
              ),
            ),
          ),
        ),
        if (!signedIn)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 6, 20, 0),
              child: Text(
                'Sign in to see the apps you saved.',
                style: AppText.sans(13, color: AppColors.muted),
              ),
            ),
          )
        else if (_loadingSaved)
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
            sliver: SliverGrid(
              gridDelegate: appGridDelegate(context),
              delegate: SliverChildBuilderDelegate(
                (_, _) => const Skeleton(height: double.infinity, radius: 20),
                childCount: 2,
              ),
            ),
          )
        else if (_saved.isEmpty)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 6, 20, 0),
              child: Text(
                'No saved apps yet. Tap the bookmark on an app to keep it here.',
                style: AppText.sans(13, color: AppColors.muted),
              ),
            ),
          )
        else
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
            sliver: SliverGrid(
              gridDelegate: appGridDelegate(context),
              delegate: SliverChildBuilderDelegate(
                (context, index) => AppTile(
                  app: _saved[index],
                  onTap: () => Navigator.of(context).push(
                    ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: _saved[index].id)),
                  ),
                ),
                childCount: _saved.length,
              ),
            ),
          ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 26, 20, 0),
            child: GlassPanel(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('About Elvett', style: AppText.serif(17, weight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Text(
                    'Elvett $_versionName · A quiet marketplace for Android apps and games.',
                    style: AppText.caption(12, color: AppColors.muted),
                  ),
                  const SizedBox(height: 10),
                  GlassButton(
                    text: 'Visit elvett.vercel.app',
                    style: GlassButtonStyle.secondary,
                    height: 40,
                    onPressed: () => _openUrl('https://elvett.vercel.app'),
                  ),
                ],
              ),
            ),
          ),
        ),
        const SliverToBoxAdapter(child: SizedBox(height: 28)),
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
          Text(value, style: AppText.serif(20, weight: FontWeight.w600)),
          Text(label, style: AppText.caption(11, color: AppColors.muted)),
        ],
      ),
    );
  }
}
