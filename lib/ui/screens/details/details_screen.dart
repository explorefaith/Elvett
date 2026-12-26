import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../../data/repositories/download_controller.dart';
import '../../../data/repositories/review_repository.dart';
import '../../components/app_icon.dart';
import '../../components/app_tile.dart';
import '../../components/error_state.dart';
import '../../components/glass_button.dart';
import '../../components/glass_field.dart';
import '../../components/glass_panel.dart';
import '../../components/rating_summary.dart';
import '../../components/review_card.dart';
import '../../components/section_header.dart';
import '../auth/auth_screen.dart';

class DetailsScreen extends StatefulWidget {
  const DetailsScreen({super.key, required this.applicationId});

  final String applicationId;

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
  String? _error;
  int? _installedVersionCode;

  @override
  void initState() {
    super.initState();
    _downloads.addListener(_onServicesChanged);
    AppServices.instance.wishlistStore.addListener(_onServicesChanged);
    _load();
  }

  @override
  void dispose() {
    _downloads.removeListener(_onServicesChanged);
    AppServices.instance.wishlistStore.removeListener(_onServicesChanged);
    _scroll.dispose();
    super.dispose();
  }

  void _onServicesChanged() {
    if (!mounted) return;
    final app = _app;
    setState(() {
      _saved = app != null && AppServices.instance.wishlistStore.contains('saved', app.id);
    });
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
    _toast(error ?? 'Download queued. Elvett verifies the file before installation.');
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
        builder: (dialogContext, setDialogState) => AlertDialog(
          backgroundColor: AppColors.white,
          surfaceTintColor: Colors.transparent,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
          title: Text('Review ${app.name}', style: AppText.serif(20, weight: FontWeight.w600)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Your rating', style: AppText.caption(11, color: AppColors.muted)),
                const SizedBox(height: 4),
                Row(
                  children: List.generate(5, (i) {
                    final selected = i < rating;
                    return IconButton(
                      visualDensity: VisualDensity.compact,
                      onPressed: () => setDialogState(() => rating = i + 1),
                      icon: Icon(
                        selected ? Icons.star_rounded : Icons.star_outline_rounded,
                        color: AppColors.bronze,
                        size: 28,
                      ),
                    );
                  }),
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
                  Text(error, style: AppText.caption(11, color: AppColors.danger)),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () {
                if (bodyCtrl.text.trim().length < 5) {
                  setDialogState(() => error = 'Review must be at least 5 characters.');
                  return;
                }
                Navigator.of(dialogContext).pop(true);
              },
              child: const Text('Submit'),
            ),
          ],
        ),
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
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(text),
          behavior: SnackBarBehavior.floating,
          backgroundColor: AppColors.ink,
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final app = _app;
    return Scaffold(
      backgroundColor: AppColors.white,
      body: CustomScrollView(
        controller: _scroll,
        physics: const BouncingScrollPhysics(),
        slivers: [
          SliverAppBar(
            pinned: true,
            elevation: 0,
            scrolledUnderElevation: 0,
            backgroundColor: AppColors.white,
            surfaceTintColor: Colors.transparent,
            expandedHeight: 264,
            leading: IconButton(
              icon: const Icon(Icons.arrow_back_rounded, color: AppColors.ink),
              onPressed: () => Navigator.of(context).maybePop(),
            ),
            title: Text(
              app?.name ?? 'Details',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.serif(17, weight: FontWeight.w600),
            ),
            actions: app == null
                ? null
                : [
                    IconButton(
                      icon: Icon(_saved ? Icons.bookmark_rounded : Icons.bookmark_border_rounded),
                      tooltip: 'Save',
                      onPressed: _toggleSaved,
                    ),
                    IconButton(
                      icon: const Icon(Icons.share_outlined),
                      tooltip: 'Share',
                      onPressed: _share,
                    ),
                    const SizedBox(width: 4),
                  ],
            flexibleSpace: FlexibleSpaceBar(
              collapseMode: CollapseMode.parallax,
              background: app == null ? const ColoredBox(color: AppColors.cream) : _Header(app: app),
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
          else if (app != null)
            SliverToBoxAdapter(child: _buildBody(app)),
          const SliverToBoxAdapter(child: SizedBox(height: 36)),
        ],
      ),
    );
  }

  Widget _buildBody(Application app) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
          child: _buildInstallCard(app),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SectionHeader(title: 'About this app'),
              Text(
                app.description.isNotEmpty ? app.description : app.shortDescription,
                style: AppText.sans(14, color: AppColors.inkSoft, height: 1.5),
              ),
            ],
          ),
        ),
        if (_screenshots.isNotEmpty) ...[
          const Padding(
            padding: EdgeInsets.fromLTRB(20, 24, 20, 0),
            child: SectionHeader(title: 'Screenshots'),
          ),
          SizedBox(
            height: 196,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              scrollDirection: Axis.horizontal,
              itemCount: _screenshots.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (context, index) {
                final shot = _screenshots[index];
                return GestureDetector(
                  onTap: () => _showScreenshot(shot),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(16),
                    child: SizedBox(
                      width: 280,
                      child: CachedNetworkImage(
                        imageUrl: shot.imageUrl,
                        fit: BoxFit.cover,
                        placeholder: (_, __) => const ColoredBox(color: AppColors.cream),
                        errorWidget: (_, __, ___) => const ColoredBox(
                          color: AppColors.cream,
                          child: Icon(Icons.broken_image_outlined, color: AppColors.faint),
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
          child: _buildInfoCard(app),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SectionHeader(title: 'Reviews', action: 'Write a review', onAction: _openReviewDialog),
              if (_reviews.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'No reviews yet. Be the first to share your thoughts.',
                    style: AppText.sans(13, color: AppColors.muted),
                  ),
                )
              else
                ..._reviews.map(
                  (review) => Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: ReviewCard(
                      review: review,
                      onHelpful: () => _vote(review, true),
                      onNotHelpful: () => _vote(review, false),
                    ),
                  ),
                ),
            ],
          ),
        ),
        if (_related.isNotEmpty) ...[
          const Padding(
            padding: EdgeInsets.fromLTRB(20, 12, 20, 0),
            child: SectionHeader(title: 'You might also like'),
          ),
          SizedBox(
            height: 188,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              scrollDirection: Axis.horizontal,
              itemCount: _related.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (context, index) {
                final related = _related[index];
                return SizedBox(
                  width: 168,
                  child: AppTile(
                    app: related,
                    onTap: () => Navigator.of(context).pushReplacement(
                      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: related.id)),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
        if (_versions.isNotEmpty) ...[
          const Padding(
            padding: EdgeInsets.fromLTRB(20, 24, 20, 0),
            child: SectionHeader(title: 'Version history'),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
            child: Column(
              children: _versions
                  .map((version) => Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _VersionTile(version: version),
                      ))
                  .toList(),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildInstallCard(Application app) {
    final record = _record;
    final installed = _installedVersionCode;
    final upToDate = installed != null && installed >= app.versionCode;
    final version = _latestVersion;

    Widget mainButton;
    Widget? secondary;
    String subtitle;
    double? progress;

    if (upToDate) {
      subtitle = 'Installed on this device · v${app.versionName}';
      mainButton = GlassButton(
        text: 'Open',
        icon: const Icon(Icons.open_in_new_rounded),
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
        onPressed: null,
      );
      secondary = GlassButton(
        text: 'Pause',
        style: GlassButtonStyle.secondary,
        height: 44,
        onPressed: () => _downloads.pause(record.id),
      );
    } else if (record != null && record.status == DownloadRecord.paused) {
      subtitle = 'Paused · ${formatSize(record.downloadedBytes)} of ${formatSize(record.sizeBytes)}';
      progress = record.progress;
      mainButton = GlassButton(
        text: 'Resume download',
        icon: const Icon(Icons.play_arrow_rounded),
        onPressed: _installOrOpen,
      );
      secondary = GlassButton(
        text: 'Cancel',
        style: GlassButtonStyle.secondary,
        height: 44,
        onPressed: () => _downloads.cancel(record.id),
      );
    } else if (record != null && record.status == DownloadRecord.failed) {
      subtitle = record.message ?? 'Download failed. Please try again.';
      mainButton = GlassButton(
        text: 'Try again',
        icon: const Icon(Icons.refresh_rounded),
        onPressed: _installOrOpen,
      );
      secondary = GlassButton(
        text: 'Cancel',
        style: GlassButtonStyle.secondary,
        height: 44,
        onPressed: () => _downloads.cancel(record.id),
      );
    } else if (record != null && record.status == DownloadRecord.completed) {
      subtitle = 'Verified · ${formatSize(record.sizeBytes)} · Ready to install';
      mainButton = GlassButton(
        text: 'Install APK',
        icon: const Icon(Icons.install_mobile_rounded),
        onPressed: _installOrOpen,
      );
    } else if (version == null) {
      subtitle = 'No verified APK release is available for this application yet.';
      mainButton = GlassButton(
        text: 'Not available yet',
        onPressed: null,
      );
    } else {
      final size = version.downloadSize > 0 ? version.downloadSize : app.downloadSize;
      subtitle =
          'Version ${version.versionName.isNotEmpty ? version.versionName : app.versionName} · ${formatSize(size)} · Android ${version.minSdk}+';
      mainButton = GlassButton(
        text: _installing ? 'Preparing…' : (installed != null ? 'Update' : 'Install'),
        icon: const Icon(Icons.download_rounded),
        onPressed: _installing ? null : _installOrOpen,
      );
    }

    return GlassPanel(
      padding: const EdgeInsets.all(16),
      color: AppColors.cream.withValues(alpha: 0.9),
      blur: false,
      borderColor: AppColors.line,
      radius: 20,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text('Get ${app.name}', style: AppText.serif(18, weight: FontWeight.w600)),
              ),
              if (record != null && record.status == DownloadRecord.completed)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.success.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    'Verified',
                    style: AppText.caption(10, color: AppColors.success).copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Text(subtitle, style: AppText.caption(12, color: AppColors.muted)),
          if (progress != null) ...[
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: progress > 0 ? progress.clamp(0.0, 1.0) : null,
                minHeight: 6,
                backgroundColor: AppColors.line,
                color: AppColors.ink,
              ),
            ),
          ],
          const SizedBox(height: 14),
          mainButton,
          if (secondary != null) ...[
            const SizedBox(height: 8),
            secondary,
          ],
        ],
      ),
    );
  }

  Widget _buildInfoCard(Application app) {
    return GlassPanel(
      padding: const EdgeInsets.all(16),
      color: AppColors.white,
      blur: false,
      borderColor: AppColors.line,
      radius: 20,
      child: Column(
        children: [
          _InfoRow(label: 'Version', value: app.versionName.isNotEmpty ? app.versionName : '—'),
          _InfoRow(
            label: 'Updated',
            value: formatDate(app.updatedDate),
          ),
          _InfoRow(
            label: 'Size',
            value: formatSize(app.downloadSize),
          ),
          _InfoRow(label: 'Category', value: app.categoryName),
          _InfoRow(label: 'Developer', value: app.developerName),
          _InfoRow(label: 'Requires', value: 'Android ${app.minSdk}+'),
          if (app.ratingCount > 0)
            _InfoRow(
              label: 'Rating',
              value: '${app.ratingAverage.toStringAsFixed(1)} · ${app.ratingCount} reviews',
            ),
          _InfoRow(label: 'Package', value: app.packageName),
          if (app.abiList.isNotEmpty) _InfoRow(label: 'Architectures', value: app.abiList.join(', ')),
          if ((app.websiteUrl ?? '').isNotEmpty || (app.privacyPolicyUrl ?? '').isNotEmpty) ...[
            const SizedBox(height: 6),
            Row(
              children: [
                if ((app.websiteUrl ?? '').isNotEmpty)
                  Expanded(
                    child: TextButton.icon(
                      onPressed: () => _openUrl(app.websiteUrl),
                      icon: const Icon(Icons.language_rounded, size: 16),
                      label: const Text('Website'),
                    ),
                  ),
                if ((app.privacyPolicyUrl ?? '').isNotEmpty)
                  Expanded(
                    child: TextButton.icon(
                      onPressed: () => _openUrl(app.privacyPolicyUrl),
                      icon: const Icon(Icons.privacy_tip_outlined, size: 16),
                      label: const Text('Privacy'),
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _showScreenshot(Screenshot shot) async {
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => Dialog(
        backgroundColor: Colors.black,
        insetPadding: const EdgeInsets.all(12),
        child: Stack(
          children: [
            InteractiveViewer(
              child: SizedBox(
                width: double.infinity,
                height: MediaQuery.of(context).size.height * 0.7,
                child: CachedNetworkImage(
                  imageUrl: shot.imageUrl,
                  fit: BoxFit.contain,
                  placeholder: (_, __) => const Center(child: CircularProgressIndicator()),
                  errorWidget: (_, __, ___) => const Center(
                    child: Icon(Icons.broken_image_outlined, color: Colors.white54),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                icon: const Icon(Icons.close_rounded, color: Colors.white),
                onPressed: () => Navigator.of(dialogContext).pop(),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.app});

  final Application app;

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        if ((app.featureGraphicUrl ?? '').isNotEmpty)
          CachedNetworkImage(
            imageUrl: app.featureGraphicUrl!,
            fit: BoxFit.cover,
            placeholder: (_, __) => const ColoredBox(color: AppColors.bronzeSoft),
            errorWidget: (_, __, ___) => const ColoredBox(color: AppColors.bronzeSoft),
          )
        else
          const DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [AppColors.bronzeSoft, AppColors.cream],
              ),
            ),
          ),
        const DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Colors.transparent, Color(0xE6FFFFFF), AppColors.white],
              stops: [0.15, 1, 1],
            ),
          ),
        ),
        Align(
          alignment: Alignment.bottomLeft,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                AppIcon(url: app.displayIcon, name: app.name, size: 76),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        app.name,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.serif(22, weight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        app.developerName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.caption(12, color: AppColors.muted),
                      ),
                      const SizedBox(height: 6),
                      RatingSummary(average: app.ratingAverage, count: app.ratingCount),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 112,
            child: Text(label, style: AppText.caption(12, color: AppColors.muted)),
          ),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: AppText.sans(12, weight: FontWeight.w600, color: AppColors.ink),
            ),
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
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.cream,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.line, width: 1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                version.versionName.isNotEmpty ? version.versionName : 'Version ${version.versionCode}',
                style: AppText.sans(13, weight: FontWeight.w700),
              ),
              if (version.isCurrent) ...[
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(
                    color: AppColors.success.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    'Current',
                    style: AppText.label(9, color: AppColors.success),
                  ),
                ),
              ],
              const Spacer(),
              Text(formatDate(version.releaseDate ?? version.createdAt), style: AppText.caption(10, color: AppColors.muted)),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            'Code ${version.versionCode} · ${formatSize(version.downloadSize)} · Android ${version.minSdk}+',
            style: AppText.caption(11, color: AppColors.muted),
          ),
          if ((version.releaseNotes ?? '').isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(version.releaseNotes!, style: AppText.sans(12, color: AppColors.inkSoft)),
          ],
        ],
      ),
    );
  }
}
