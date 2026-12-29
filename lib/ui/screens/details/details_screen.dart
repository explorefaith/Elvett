import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_scroll.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../../data/repositories/download_controller.dart';
import '../../../data/repositories/review_repository.dart';
import '../../components/ambient_backdrop.dart';
import '../../components/app_icon.dart';
import '../../components/app_tile.dart';
import '../../components/error_state.dart';
import '../../components/glass_button.dart';
import '../../components/glass_field.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_panel.dart';
import '../../components/glass_progress.dart';
import '../../components/glass_snackbar.dart';
import '../../components/liquid_glass.dart';
import '../../components/pressable.dart';
import '../../components/responsive_actions.dart';
import '../../components/rating_summary.dart';
import '../../components/review_card.dart';
import '../../components/sample_badge.dart';
import '../../components/section_header.dart';
import '../auth/auth_screen.dart';
import '../catalog_list/catalog_list_screen.dart';
import 'listing_sections.dart';

class DetailsScreen extends StatefulWidget {
  const DetailsScreen({super.key, required this.applicationId, this.heroTag, this.preview});

  final String applicationId;

  /// Shared-element tag linking the opening card's icon to this page's header.
  final String? heroTag;

  /// Listing data already known by the opening card, shown in the header
  /// immediately so the shared-element transition never waits on the fetch.
  final Application? preview;

  @override
  State<DetailsScreen> createState() => _DetailsScreenState();
}

class _DetailsScreenState extends State<DetailsScreen> {
  final CatalogRepository _catalog = AppServices.instance.catalog;
  final ReviewRepository _reviewsRepo = AppServices.instance.reviews;
  final DownloadController _downloads = AppServices.instance.downloads;
  final ScrollController _scroll = ScrollController();

  Application? _app;
  List<Screenshot> _screenshots = [];
  List<ApplicationVersion> _versions = [];
  List<Review> _reviews = [];
  List<Application> _related = [];
  bool _loading = true;
  bool _installing = false;
  bool _saved = false;
  bool _showStickyAction = false;
  bool _headerCollapsed = false;
  double _stickyThreshold = 0;
  String? _error;
  int? _installedVersionCode;
  String? _lastInstallMessage;

  @override
  void initState() {
    super.initState();
    _app = widget.preview;
    AppServices.instance.wishlistStore.addListener(_onWishlistChanged);
    _downloads.addListener(_onDownloadsChanged);
    _scroll.addListener(_onScroll);
    _load();
  }

  @override
  void dispose() {
    AppServices.instance.wishlistStore.removeListener(_onWishlistChanged);
    _downloads.removeListener(_onDownloadsChanged);
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scroll.hasClients) return;
    final pixels = _scroll.position.pixels;
    final show = pixels > _stickyThreshold;
    final headerExtent = math.max(0.0, ListingHeader.heightFor(context, app: _app) - kToolbarHeight);
    final collapsed = pixels > headerExtent * 0.72;
    if (!mounted) return;
    if (show != _showStickyAction || collapsed != _headerCollapsed) {
      setState(() {
        _showStickyAction = show;
        _headerCollapsed = collapsed;
      });
    }
  }

  void _onDownloadsChanged() {
    if (!mounted) return;
    final message = _record?.message;
    if (message == _lastInstallMessage) return;
    _lastInstallMessage = message;
    if (message == 'Installed') _refreshInstalled();
  }

  void _onWishlistChanged() {
    if (!mounted) return;
    final app = _app;
    final saved = app != null && AppServices.instance.wishlistStore.contains('saved', app.id);
    if (saved != _saved) setState(() => _saved = saved);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final app = await _catalog.fetchApplication(widget.applicationId);
    if (!mounted) return;
    if (app == null) {
      setState(() {
        _loading = false;
        _error = 'This application could not be found or is not published.';
      });
      return;
    }

    final screenshotsFuture = _catalog.fetchScreenshots(app.id);
    final versionsFuture = _catalog.fetchVersions(app.id);
    final reviewsFuture = _reviewsRepo.fetchReviews(app.id, limit: 20);
    final relatedFuture = _catalog.fetchRelated(app, limit: 6);
    final installedFuture = AppServices.instance.nativeBridge.installedVersionCode(app.packageName);

    final screenshots = await screenshotsFuture;
    final versions = await versionsFuture;
    final reviews = await reviewsFuture;
    final related = await relatedFuture;
    final installed = await installedFuture;

    if (!mounted) return;
    setState(() {
      _app = app;
      _screenshots = screenshots;
      _versions = versions;
      _reviews = reviews;
      _related = related;
      _installedVersionCode = installed;
      _saved = AppServices.instance.wishlistStore.contains('saved', app.id);
      _loading = false;
    });
    AppServices.instance.preferences.addRecentlyViewed(app.id);
  }

  DownloadRecord? get _record {
    final app = _app;
    if (app == null) return null;
    final matches = _downloads.records
        .where((r) => r.applicationId == app.id && r.status != DownloadRecord.canceled)
        .toList();
    if (matches.isEmpty) return null;
    matches.sort((a, b) =>
        (b.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0))
            .compareTo(a.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0)));
    return matches.first;
  }

  ApplicationVersion? get _latestVersion {
    final available = _versions.where((v) => v.downloadUrl.isNotEmpty).toList();
    if (available.isEmpty) return null;
    for (final version in available) {
      if (version.isCurrent) return version;
    }
    return available.first;
  }

  Future<void> _refreshInstalled() async {
    final app = _app;
    if (app == null) return;
    final installed = await AppServices.instance.nativeBridge.installedVersionCode(app.packageName);
    if (!mounted) return;
    setState(() => _installedVersionCode = installed);
  }

  Future<void> _installOrOpen() async {
    final app = _app;
    if (app == null) return;
    final installed = _installedVersionCode;
    if (installed != null && installed >= app.versionCode) {
      final opened = await _downloads.openInstalled(app.packageName);
      _toast(opened ? 'Opening ${app.name}…' : 'This application is not installed on this device.');
      return;
    }

    final record = _record;
    if (record != null) {
      if (record.status == DownloadRecord.completed) {
        final message = await _downloads.install(record.id);
        _toast(message);
        await _refreshInstalled();
        return;
      }
      if (record.status == DownloadRecord.paused || record.status == DownloadRecord.failed) {
        await _downloads.resume(record.id);
        return;
      }
      if (record.isActive) return;
    }

    final version = _latestVersion;
    if (version == null) {
      _toast('No verified APK release is available for this application yet.');
      return;
    }
    final sha = (version.sha256 ?? '').isNotEmpty ? version.sha256! : (app.sha256 ?? '');
    if (sha.isEmpty) {
      _toast('This release has no SHA-256 checksum, so Elvett cannot verify the download.');
      return;
    }

    setState(() => _installing = true);
    final info = await AppServices.instance.nativeBridge.deviceInfo();
    final error = await _downloads.enqueue(
      app,
      assetUrl: version.downloadUrl,
      sha256: sha,
      sizeBytes: version.downloadSize > 0 ? version.downloadSize : app.downloadSize,
      versionName: version.versionName.isNotEmpty ? version.versionName : app.versionName,
      versionCode: version.versionCode > 0 ? version.versionCode : app.versionCode,
      deviceSdk: info.sdkInt,
      deviceAbis: info.abis,
    );
    await _catalog.recordDownload(app.id, version.id);
    if (!mounted) return;
    setState(() => _installing = false);
    _toast(error ?? 'Download queued. It installs automatically after verification.');
  }

  Future<void> _toggleSaved() async {
    final app = _app;
    if (app == null) return;
    if (!AppServices.instance.auth.isSignedIn) {
      await _openAuth();
      if (!AppServices.instance.auth.isSignedIn) return;
    }
    try {
      final added = await _catalog.toggleWishlist(app, kind: 'saved');
      if (!mounted) return;
      setState(() => _saved = added);
      _toast(added ? 'Saved for later.' : 'Removed from saved.');
    } catch (_) {
      _toast('Could not update your saved apps.');
    }
  }

  Future<void> _share() async {
    final app = _app;
    if (app == null) return;
    final text = '${app.name} on Elvett\n${app.shortDescription}\nPackage: ${app.packageName}';
    await AppServices.instance.nativeBridge.shareText(text: text, subject: app.name);
  }

  Future<void> _openAuth() async {
    await Navigator.of(context).push(ElvettPageRoute(builder: (_) => const AuthScreen()));
    if (!mounted) return;
    final app = _app;
    await _catalog.refreshWishlist('saved');
    if (!mounted) return;
    setState(() {
      _saved = app != null && AppServices.instance.wishlistStore.contains('saved', app.id);
    });
  }

  Future<void> _reloadReviews(String applicationId) async {
    final reviewsFuture = _reviewsRepo.fetchReviews(applicationId, limit: 20);
    final appFuture = _catalog.fetchApplication(applicationId);
    final reviews = await reviewsFuture;
    final fresh = await appFuture;
    if (!mounted) return;
    setState(() {
      _reviews = reviews;
      if (fresh != null) _app = fresh;
    });
  }

  Future<void> _vote(Review review, bool helpful) async {
    // Sample reviews were not written by anyone, so there is nobody to vote for.
    if (review.isDemo) return;
    final error = await _reviewsRepo.voteReview(review.id, helpful: helpful);
    if (!mounted) return;
    if (error != null) {
      _toast(error);
      return;
    }
    await _reloadReviews(review.applicationId);
  }

  Future<void> _openReviewDialog() async {
    final app = _app;
    if (app == null) return;
    if (!AppServices.instance.auth.isSignedIn) {
      await _openAuth();
      if (!AppServices.instance.auth.isSignedIn) return;
    }
    final titleCtrl = TextEditingController();
    final bodyCtrl = TextEditingController();
    int rating = 5;
    String error = '';

    final submitted = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) {
          final maxHeight = MediaQuery.sizeOf(dialogContext).height * 0.82;
          return Dialog(
            backgroundColor: Colors.transparent,
            insetPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: 440, maxHeight: maxHeight),
              child: GlassPanel(
                tone: LiquidGlassTone.strong,
                radius: AppRadius.xxl,
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Review ${app.name}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.serif(20, weight: FontWeight.w600),
                    ),
                    const SizedBox(height: 12),
                    Flexible(
                      child: SingleChildScrollView(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Your rating', style: AppText.caption(11, color: AppColors.textMuted)),
                            const SizedBox(height: 4),
                            LayoutBuilder(
                              builder: (context, constraints) {
                                final starSize = ((constraints.maxWidth - 24) / 5).clamp(34.0, 42.0);
                                return Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: List.generate(5, (i) {
                                    final selected = i < rating;
                                    return Semantics(
                                      button: true,
                                      selected: selected,
                                      label: '${i + 1} ${i == 0 ? 'star' : 'stars'}',
                                      child: Pressable(
                                        onTap: () => setDialogState(() => rating = i + 1),
                                        child: LiquidGlass(
                                          width: starSize,
                                          height: starSize,
                                          radius: starSize / 2,
                                          tone: LiquidGlassTone.light,
                                          elevated: false,
                                          child: Center(
                                            child: Icon(
                                              selected ? Icons.star_rounded : Icons.star_outline_rounded,
                                              color: AppColors.brand,
                                              size: starSize * 0.58,
                                            ),
                                          ),
                                        ),
                                      ),
                                    );
                                  }),
                                );
                              },
                            ),
                            const SizedBox(height: 8),
                            GlassTextField(label: 'Title (optional)', controller: titleCtrl),
                            const SizedBox(height: 10),
                            GlassTextField(
                              label: 'Your review',
                              hint: 'Tell others what you think (min. 5 characters)',
                              controller: bodyCtrl,
                              maxLines: 4,
                            ),
                            if (error.isNotEmpty) ...[
                              const SizedBox(height: 10),
                              Semantics(
                                liveRegion: true,
                                child: Text(error, style: AppText.caption(11, color: AppColors.danger)),
                              ),
                            ],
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
                        text: 'Submit',
                        height: 44,
                        onPressed: () {
                          if (bodyCtrl.text.trim().length < 5) {
                            setDialogState(() => error = 'Review must be at least 5 characters.');
                            return;
                          }
                          Navigator.of(dialogContext).pop(true);
                        },
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );

    if (submitted != true) return;
    final failure = await _reviewsRepo.submitReview(
      applicationId: app.id,
      rating: rating,
      title: titleCtrl.text.trim(),
      body: bodyCtrl.text.trim(),
    );
    if (!mounted) return;
    if (failure != null) {
      _toast(failure);
      return;
    }
    _toast('Thanks for your review!');
    await _reloadReviews(app.id);
  }

  Future<void> _openUrl(String? url) async {
    if (url == null || url.trim().isEmpty) return;
    final uri = Uri.tryParse(url.trim());
    if (uri == null) return;
    try {
      final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!launched) _toast('Could not open the link.');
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
    final app = _app;
    final headerHeight = ListingHeader.heightFor(context, app: app);
    final side = contentGutter(context);
    final screenWidth = MediaQuery.sizeOf(context).width;
    final edgeInset = math.max(side, (screenWidth - ListingHeader.maxWidth) / 2 + side);
    _stickyThreshold = headerHeight + 150;
    return Scaffold(
      backgroundColor: AppColors.surface,
      body: AmbientBackdrop(
        child: Stack(
          children: [
            CustomScrollView(
              controller: _scroll,
              physics: appScrollPhysics,
              slivers: [
                SliverAppBar(
                  pinned: true,
                  elevation: 0,
                  scrolledUnderElevation: 0,
                  backgroundColor: AppColors.surface,
                  surfaceTintColor: Colors.transparent,
                  expandedHeight: headerHeight,
                  toolbarHeight: kToolbarHeight,
                  automaticallyImplyLeading: false,
                  titleSpacing: 0,
                  title: SizedBox(
                    height: kToolbarHeight,
                    child: Padding(
                      padding: EdgeInsets.symmetric(horizontal: edgeInset),
                      child: Row(
                        children: [
                          GlassIconButton(
                            icon: AppIcons.back,
                            size: 40,
                            tooltip: 'Back',
                            onPressed: () => Navigator.of(context).maybePop(),
                          ),
                          const SizedBox(width: 10),
                          if (_headerCollapsed && app != null)
                            Expanded(
                              child: Text(
                                app.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.serif(screenWidth < 340 ? 15 : 17, weight: FontWeight.w600),
                              ),
                            )
                          else
                            const Spacer(),
                          if (app != null) ...[
                            GlassIconButton(
                              icon: _saved ? AppIcons.bookmarked : AppIcons.bookmark,
                              size: 40,
                              tooltip: 'Save',
                              onPressed: _toggleSaved,
                            ),
                            const SizedBox(width: 8),
                            GlassIconButton(
                              icon: AppIcons.share,
                              size: 40,
                              tooltip: 'Share',
                              onPressed: _share,
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  flexibleSpace: FlexibleSpaceBar(
                    collapseMode: CollapseMode.pin,
                    background: app == null
                        ? const ColoredBox(color: AppColors.glassTint)
                        : ListingHeader(app: app, heroTag: widget.heroTag),
                  ),
                ),
                if (_loading)
                  const SliverFillRemaining(
                    hasScrollBody: false,
                    child: Center(child: CircularProgressIndicator()),
                  )
                else if (_error != null)
                  SliverFillRemaining(
                    hasScrollBody: false,
                    child: ErrorState(message: _error!, retry: _load),
                  )
                else if (app != null) ..._buildBody(context, app),
                SliverToBoxAdapter(child: SizedBox(height: pageBottomInset(context, base: 96))),
              ],
            ),
            if (app != null) _buildStickyActionBar(context, app),
          ],
        ),
      ),
    );
  }

  Widget _buildStickyActionBar(BuildContext context, Application app) {
    final reduced = AppMotion.reduced(context);
    final show = _showStickyAction;
    final action = _stickyAction(app);
    final side = contentGutter(context);
    return Positioned(
      left: 0,
      right: 0,
      bottom: 0,
      child: IgnorePointer(
        ignoring: !show,
        child: ExcludeSemantics(
          excluding: !show,
          child: AnimatedSlide(
            duration: reduced ? Duration.zero : const Duration(milliseconds: 260),
            curve: AppMotion.ease,
            offset: show ? Offset.zero : const Offset(0, 1.15),
            child: AnimatedOpacity(
              duration: reduced ? Duration.zero : AppMotion.fast,
              opacity: show ? 1 : 0,
              child: SafeArea(
                top: false,
                child: Padding(
                  padding: EdgeInsets.fromLTRB(side, 0, side, 10),
                  child: LiquidGlass(
                    key: const ValueKey('sticky-action-bar'),
                    radius: 26,
                    tone: LiquidGlassTone.strong,
                    padding: const EdgeInsets.all(10),
                    child: Row(
                      children: [
                        AppIcon(url: app.displayIcon, name: app.name, size: 40, radiusRatio: 0.24),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                app.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.sans(13.5, weight: FontWeight.w700),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                action.subtitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.caption(11, color: AppColors.textMuted),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 10),
                        GlassButton(
                          text: action.label,
                          icon: action.icon,
                          width: 108,
                          height: 42,
                          onPressed: action.onPressed,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  ({String label, String subtitle, VoidCallback? onPressed, Widget? icon}) _stickyAction(Application app) {
    final record = _record;
    final installed = _installedVersionCode;
    final upToDate = installed != null && installed >= app.versionCode;
    final version = _latestVersion;
    if (upToDate) {
      return (
        label: 'Open',
        subtitle: 'Installed · v${app.versionName}',
        onPressed: _installOrOpen,
        icon: const Icon(AppIcons.openExternal),
      );
    }
    if (record != null && (record.status == DownloadRecord.running || record.status == DownloadRecord.queued)) {
      final percent = (record.progress * 100).clamp(0, 100).toStringAsFixed(0);
      return (
        label: 'Pause',
        subtitle: record.status == DownloadRecord.queued
            ? 'Queued for download…'
            : 'Downloading $percent% · ${formatSize(record.sizeBytes)}',
        onPressed: () => _downloads.pause(record.id),
        icon: const Icon(AppIcons.pause),
      );
    }
    if (record != null && record.status == DownloadRecord.paused) {
      final percent = (record.progress * 100).clamp(0, 100).toStringAsFixed(0);
      return (
        label: 'Resume',
        subtitle: 'Paused · $percent%',
        onPressed: _installOrOpen,
        icon: const Icon(AppIcons.play),
      );
    }
    if (record != null && record.status == DownloadRecord.failed) {
      return (
        label: 'Retry',
        subtitle: record.message ?? 'Download failed',
        onPressed: _installOrOpen,
        icon: const Icon(AppIcons.retry),
      );
    }
    if (record != null && record.status == DownloadRecord.completed) {
      return (
        label: 'Install APK',
        subtitle: 'Verified · ${formatSize(record.sizeBytes)}',
        onPressed: _installOrOpen,
        icon: const Icon(AppIcons.install),
      );
    }
    if (version == null) {
      return (
        label: 'Not available',
        subtitle: 'No verified APK release yet',
        onPressed: null,
        icon: null,
      );
    }
    final size = version.downloadSize > 0 ? version.downloadSize : app.downloadSize;
    return (
      label: _installing ? 'Preparing…' : (installed != null ? 'Update' : 'Install'),
      subtitle: 'v${version.versionName.isNotEmpty ? version.versionName : app.versionName} · ${formatSize(size)}',
      onPressed: _installing ? null : _installOrOpen,
      icon: const Icon(AppIcons.download),
    );
  }

  /// The developer's prose without the bullet list this page renders separately.
  String _aboutText(Application app) {
    final text = app.description;
    if (app.features.isEmpty) return text;
    final marker = text.toLowerCase().lastIndexOf('highlights:');
    if (marker > 60) return text.substring(0, marker).trim();
    return text;
  }

  List<String> _tagLabels(Application app) {
    if (app.tagNames.isNotEmpty) return app.tagNames;
    return app.tags.map((tag) => tag.replaceAll('-', ' ')).toList();
  }

  void _openTag(String label) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => CatalogListScreen(title: label, subtitle: 'Tagged listings', query: label)),
    );
  }

  Future<void> _copyChecksum(Application app) async {
    final checksum = _latestVersion?.sha256 ?? app.sha256 ?? '';
    if (checksum.isEmpty) return;
    await copyText(checksum);
    _toast('SHA-256 copied to the clipboard.');
  }

  Widget _constrained(Widget child) {
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 860),
        child: child,
      ),
    );
  }

  Widget _sliverBox(Widget child) {
    return SliverToBoxAdapter(child: _constrained(child));
  }

  Widget _sectionSliver(double side, String title, Widget child, {String? action, VoidCallback? onAction}) {
    return _sliverBox(
      Padding(
        padding: EdgeInsets.fromLTRB(side, AppSpacing.section, side, 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SectionHeader(title: title, action: action, onAction: onAction),
            child,
          ],
        ),
      ),
    );
  }

  List<Widget> _buildBody(BuildContext context, Application app) {
    final version = _latestVersion;
    final notes = (version?.releaseNotes ?? '').trim().isNotEmpty
        ? version!.releaseNotes!.trim()
        : (app.releaseNotes ?? '').trim();
    final tags = _tagLabels(app);
    final hasSampleReview = _reviews.any((review) => review.isDemo);
    final about = _aboutText(app);
    final screenshotWidth = decodeWidth(context, 280, max: 1080);
    final textScale = MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.0);
    final relatedHeight = 216 + 100 * (textScale - 1);
    final side = contentGutter(context);
    return [
      _sliverBox(
        Padding(
          padding: EdgeInsets.fromLTRB(side, 18, side, 0),
          // Only the install card follows download progress, so the rest of
          // the page is not rebuilt on every chunk.
          child: AnimatedBuilder(
            animation: _downloads,
            builder: (context, _) => _buildInstallCard(app),
          ),
        ),
      ),
      _sliverBox(
        Padding(
          padding: EdgeInsets.fromLTRB(side, 12, side, 0),
          child: ListingStats(app: app),
        ),
      ),
      _sectionSliver(
        side,
        'About this app',
        ListingDescription(text: about.isNotEmpty ? about : app.shortDescription),
      ),
      if (app.features.isNotEmpty) _sectionSliver(side, 'Features', FeatureList(features: app.features)),
      if (tags.isNotEmpty) _sectionSliver(side, 'Tags', TagRow(labels: tags, onTag: _openTag)),
      if (_screenshots.isNotEmpty) ...[
        _sliverBox(
          Padding(
            padding: EdgeInsets.fromLTRB(side, AppSpacing.section, side, 0),
            child: const SectionHeader(title: 'Screenshots'),
          ),
        ),
        _sliverBox(
          SizedBox(
            height: 196,
            child: ListView.separated(
              physics: appHorizontalScrollPhysics,
              padding: EdgeInsets.fromLTRB(side, AppSpacing.sm, side, 0),
              scrollDirection: Axis.horizontal,
              itemCount: _screenshots.length,
              separatorBuilder: (_, _) => const SizedBox(width: AppSpacing.sm),
              itemBuilder: (context, index) {
                final shot = _screenshots[index];
                return Semantics(
                  button: true,
                  label: 'Screenshot ${index + 1} of ${_screenshots.length}',
                  child: GestureDetector(
                    onTap: () => _showScreenshot(shot),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(AppRadius.lg),
                      child: SizedBox(
                        width: 280,
                        child: CachedNetworkImage(
                          imageUrl: shot.imageUrl,
                          fit: BoxFit.cover,
                          memCacheWidth: screenshotWidth,
                          fadeInDuration: const Duration(milliseconds: 220),
                          fadeInCurve: Curves.easeOut,
                          placeholder: (_, _) => const ColoredBox(color: AppColors.glassTint),
                          errorWidget: (_, _, _) => const ColoredBox(
                            color: AppColors.glassTint,
                            child: ExcludeSemantics(
                              child: Icon(AppIcons.brokenImage, color: AppColors.textFaint),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
      ],
      if (notes.isNotEmpty)
        _sectionSliver(
          side,
          "What's New",
          WhatsNewCard(
            versionName: (version?.versionName ?? '').isNotEmpty ? version!.versionName : app.versionName,
            notes: notes,
            date: version?.releaseDate ?? app.releaseDate ?? app.updatedDate,
            downloadSize: version?.downloadSize ?? app.downloadSize,
          ),
        ),
      _sectionSliver(side, 'Developer', DeveloperProfileCard(app: app, onOpenUrl: _openUrl)),
      _sectionSliver(
        side,
        'Compatibility',
        CompatibilityCard(
          app: app,
          currentVersion: version,
          onOpenUrl: _openUrl,
          onCopy: () => _copyChecksum(app),
        ),
      ),
      _sectionSliver(
        side,
        'Ratings & reviews',
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (app.hasRatings)
                  RatingSummary(average: app.displayRating, count: app.displayRatingCount)
                else
                  Text('No ratings yet', style: AppText.sans(13, color: AppColors.textMuted)),
                if (app.hasDemoStats) ...[
                  const SizedBox(width: 8),
                  const SampleBadge(dense: true),
                ],
              ],
            ),
            if (hasSampleReview) ...[
              const SizedBox(height: 8),
              Text(
                'Reviews marked “Sample review” are illustrative examples, not written by real users. They cannot be voted on.',
                style: AppText.sans(12, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.45),
              ),
            ],
            const SizedBox(height: 12),
            if (_reviews.isEmpty)
              Text(
                'No reviews yet. Be the first to share your thoughts.',
                style: AppText.sans(13, color: AppColors.textMuted),
              ),
          ],
        ),
        action: 'Write a review',
        onAction: _openReviewDialog,
      ),
      if (_reviews.isNotEmpty)
        SliverList.builder(
          itemCount: _reviews.length,
          itemBuilder: (context, index) {
            final review = _reviews[index];
            return _constrained(
              Padding(
                padding: EdgeInsets.fromLTRB(side, 0, side, 12),
                child: ReviewCard(
                  review: review,
                  onHelpful: () => _vote(review, true),
                  onNotHelpful: () => _vote(review, false),
                ),
              ),
            );
          },
        ),
      if (_related.isNotEmpty) ...[
        _sliverBox(
          Padding(
            padding: EdgeInsets.fromLTRB(side, AppSpacing.section, side, 0),
            child: const SectionHeader(title: 'You might also like'),
          ),
        ),
        _sliverBox(
          SizedBox(
            height: relatedHeight,
            child: ListView.separated(
              physics: appHorizontalScrollPhysics,
              padding: EdgeInsets.fromLTRB(side, AppSpacing.sm, side, 0),
              scrollDirection: Axis.horizontal,
              itemCount: _related.length,
              separatorBuilder: (_, _) => const SizedBox(width: AppSpacing.sm),
              itemBuilder: (context, index) {
                final related = _related[index];
                return SizedBox(
                  width: 168,
                  child: AppTile(
                    app: related,
                    onTap: () => Navigator.of(context).pushReplacement(
                      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: related.id, preview: related)),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
      ],
      if (_versions.isNotEmpty) ...[
        _sliverBox(
          Padding(
            padding: EdgeInsets.fromLTRB(side, AppSpacing.section, side, 0),
            child: const SectionHeader(title: 'Version history'),
          ),
        ),
        SliverList.separated(
          itemCount: _versions.length,
          separatorBuilder: (context, index) => _constrained(
            Padding(
              padding: EdgeInsets.symmetric(horizontal: side),
              child: const Divider(height: 1, color: AppColors.borderSubtle),
            ),
          ),
          itemBuilder: (context, index) => _constrained(
            Padding(
              padding: EdgeInsets.fromLTRB(side, index == 0 ? AppSpacing.sm : 0, side, 0),
              child: _VersionTile(version: _versions[index]),
            ),
          ),
        ),
      ],
    ];
  }

  Widget _buildInstallCard(Application app) {
    final record = _record;
    final installed = _installedVersionCode;
    final upToDate = installed != null && installed >= app.versionCode;
    final version = _latestVersion;
    final completed = record != null && record.status == DownloadRecord.completed;

    Widget mainButton;
    Widget? secondary;
    String? subtitle;
    List<Widget> meta = const [];
    double? progress;

    if (upToDate) {
      subtitle = 'Installed on this device · v${app.versionName}';
      mainButton = GlassButton(
        text: 'Open',
        icon: const Icon(AppIcons.openExternal),
        height: 50,
        onPressed: _installOrOpen,
      );
    } else if (record != null &&
        (record.status == DownloadRecord.running || record.status == DownloadRecord.queued)) {
      subtitle = record.status == DownloadRecord.queued
          ? 'Queued for download…'
          : 'Downloading ${formatSize(record.downloadedBytes)} of ${formatSize(record.sizeBytes)}';
      progress = record.progress;
      mainButton = GlassButton(
        text: record.status == DownloadRecord.queued
            ? 'Queued…'
            : 'Downloading… ${(record.progress * 100).clamp(0, 100).toStringAsFixed(0)}%',
        height: 50,
        onPressed: null,
      );
      secondary = GlassButton(
        text: 'Pause',
        style: GlassButtonStyle.secondary,
        height: 46,
        onPressed: () => _downloads.pause(record.id),
      );
    } else if (record != null && record.status == DownloadRecord.paused) {
      subtitle = 'Paused · ${formatSize(record.downloadedBytes)} of ${formatSize(record.sizeBytes)}';
      progress = record.progress;
      mainButton = GlassButton(
        text: 'Resume download',
        icon: const Icon(AppIcons.play),
        height: 50,
        onPressed: _installOrOpen,
      );
      secondary = GlassButton(
        text: 'Cancel',
        style: GlassButtonStyle.secondary,
        height: 46,
        onPressed: () => _downloads.cancel(record.id),
      );
    } else if (record != null && record.status == DownloadRecord.failed) {
      subtitle = record.message ?? 'Download failed. Please try again.';
      mainButton = GlassButton(
        text: 'Try again',
        icon: const Icon(AppIcons.retry),
        height: 50,
        onPressed: _installOrOpen,
      );
      secondary = GlassButton(
        text: 'Cancel',
        style: GlassButtonStyle.secondary,
        height: 46,
        onPressed: () => _downloads.cancel(record.id),
      );
    } else if (completed) {
      final message = (record.message ?? '').trim();
      subtitle = 'Verified · ${formatSize(record.sizeBytes)} · ${message.isNotEmpty ? message : 'Ready to install'}';
      mainButton = GlassButton(
        text: 'Install APK',
        icon: const Icon(AppIcons.install),
        height: 50,
        onPressed: _installOrOpen,
      );
    } else if (version == null) {
      subtitle = 'No verified APK release is available for this application yet.';
      mainButton = GlassButton(
        text: 'Not available yet',
        height: 50,
        onPressed: null,
      );
    } else {
      final size = version.downloadSize > 0 ? version.downloadSize : app.downloadSize;
      final versionName = version.versionName.isNotEmpty ? version.versionName : app.versionName;
      meta = [
        _MetaChip(icon: Icons.sell_outlined, label: 'v$versionName'),
        _MetaChip(icon: Icons.sd_storage_outlined, label: formatSize(size)),
        _MetaChip(icon: Icons.android_rounded, label: 'Android ${version.minSdk}+'),
      ];
      mainButton = GlassButton(
        text: _installing ? 'Preparing…' : (installed != null ? 'Update' : 'Install'),
        icon: const Icon(AppIcons.download),
        height: 50,
        onPressed: _installing ? null : _installOrOpen,
      );
    }

    return GlassCard(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  'Install ${app.name}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.serif(18, weight: FontWeight.w600, height: 1.2),
                ),
              ),
              if (completed) ...[
                const SizedBox(width: 8),
                const _VerifiedBadge(),
              ],
            ],
          ),
          if (meta.isNotEmpty) ...[
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: meta),
          ],
          if (subtitle != null) ...[
            const SizedBox(height: 8),
            Text(
              subtitle,
              style: AppText.sans(12.5, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.45),
            ),
          ],
          if (progress != null) ...[
            const SizedBox(height: 14),
            GlassProgressBar(value: progress > 0 ? progress.clamp(0.0, 1.0) : null),
          ],
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, constraints) {
              final wide = constraints.maxWidth >= 520;
              if (wide && secondary != null) {
                return Row(
                  children: [
                    Expanded(child: mainButton),
                    const SizedBox(width: 12),
                    Expanded(child: secondary),
                  ],
                );
              }
              if (wide) {
                return Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: SizedBox(width: math.min(300, constraints.maxWidth), child: mainButton),
                );
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  mainButton,
                  if (secondary != null) ...[
                    const SizedBox(height: 10),
                    secondary,
                  ],
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  Future<void> _showScreenshot(Screenshot shot) async {
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => Dialog(
        backgroundColor: AppColors.surface,
        insetPadding: const EdgeInsets.all(12),
        child: Stack(
          children: [
            InteractiveViewer(
              child: SizedBox(
                width: double.infinity,
                height: MediaQuery.of(context).size.height * 0.7,
                child: Builder(
                  builder: (context) => CachedNetworkImage(
                    imageUrl: shot.imageUrl,
                    fit: BoxFit.contain,
                    memCacheWidth: decodeWidth(context, MediaQuery.sizeOf(context).width, max: 1600),
                    placeholder: (_, _) => const Center(child: CircularProgressIndicator()),
                    errorWidget: (_, _, _) => const Center(
                      child: Icon(Icons.broken_image_outlined, color: AppColors.textFaint),
                    ),
                  ),
                ),
              ),
            ),
            PositionedDirectional(
              top: 8,
              end: 8,
              child: GlassIconButton(
                icon: AppIcons.close,
                size: 40,
                tooltip: 'Close',
                onPressed: () => Navigator.of(dialogContext).pop(),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MetaChip extends StatelessWidget {
  const _MetaChip({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.surfaceMuted,
        borderRadius: BorderRadius.circular(AppRadius.sm),
        border: Border.all(color: AppColors.lineSoft),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: AppColors.textMuted),
          const SizedBox(width: 5),
          Text(
            label,
            style: AppText.sans(11.5, weight: FontWeight.w600, color: AppColors.textSecondary, height: 1.2),
          ),
        ],
      ),
    );
  }
}

class _VerifiedBadge extends StatelessWidget {
  const _VerifiedBadge();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: AppColors.successSurface,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(AppIcons.installed, size: 12, color: AppColors.success),
          const SizedBox(width: 4),
          Text(
            'Verified',
            style: AppText.caption(10, color: AppColors.success).copyWith(fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}

class _VersionTile extends StatelessWidget {
  const _VersionTile({required this.version});

  final ApplicationVersion version;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Wrap(
                  spacing: AppSpacing.xs,
                  runSpacing: AppSpacing.xxs,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      version.versionName.isNotEmpty ? version.versionName : 'Version ${version.versionCode}',
                      style: AppText.sans(13, weight: FontWeight.w700),
                    ),
                    if (version.isCurrent)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: AppColors.successSurface,
                          borderRadius: BorderRadius.circular(AppRadius.sm),
                        ),
                        child: Text('Current', style: AppText.label(9, color: AppColors.success)),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.xs),
              Flexible(
                child: Text(
                  formatDate(version.releaseDate ?? version.createdAt),
                  textAlign: TextAlign.end,
                  style: AppText.caption(10, color: AppColors.textMuted),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xxs),
          Text(
            'Code ${version.versionCode} · ${formatSize(version.downloadSize)} · Android ${version.minSdk}+',
            style: AppText.caption(11, color: AppColors.textMuted),
          ),
          if ((version.releaseNotes ?? '').isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(version.releaseNotes!, style: AppText.sans(12, color: AppColors.textSecondary)),
          ],
        ],
      ),
    );
  }
}
