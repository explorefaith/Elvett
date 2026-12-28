import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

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
import '../../components/app_artwork.dart';
import '../../components/app_card_waves.dart';
import '../../components/app_icon.dart';
import '../../components/app_tile.dart';
import '../../components/empty_state.dart';
import '../../components/elvett_mark.dart';
import '../../components/glass_button.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_panel.dart';
import '../../components/glass_sheet.dart';
import '../../components/discovery_parts.dart';
import '../../components/hover_lift.dart';
import '../../components/liquid_glass.dart';
import '../../components/pressable.dart';
import '../../components/section_header.dart';
import '../../components/skeleton.dart';
import '../catalog_list/catalog_list_screen.dart';
import '../details/details_screen.dart';

/// The storefront: curated rows that each mean something different.
///
/// Rows are ordered by what they say about an app (chosen, current, liked,
/// new, big) and a listing is only shown in the first row it fits, so the page
/// does not repeat itself on the way down.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final CatalogRepository _catalog = AppServices.instance.catalog;

  /// Listings already placed in an earlier row during the current layout.
  final _shown = <String>{};
  String? _type;
  bool _loading = true;
  Map<String, List<Application>> _sections = {};
  Map<String, int> _rank = {};
  List<AppCategory> _categories = [];
  final ValueNotifier<bool> _scrolled = ValueNotifier(false);
  final ValueNotifier<_HomeSection?> _activeSection = ValueNotifier(null);
  final Map<String, GlobalKey> _headingKeys = {};
  final Map<String, double> _headingOffsets = {};
  final Map<String, _HomeSection> _sectionInfo = {};
  String _layoutSignature = '';
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _scrolled.dispose();
    _activeSection.dispose();
    super.dispose();
  }

  bool _onScroll(ScrollNotification notification) {
    if (notification.metrics.axis != Axis.vertical) return false;
    final pixels = notification.metrics.pixels;
    final scrolled = pixels > 4;
    if (scrolled != _scrolled.value) _scrolled.value = scrolled;
    if (notification is ScrollUpdateNotification ||
        notification is ScrollEndNotification ||
        notification is ScrollMetricsNotification) {
      _syncActiveSection(pixels);
    }
    return false;
  }

  /// Picks the section whose heading has reached the top of the feed and
  /// eases that title into the sticky bar below the header.
  void _syncActiveSection(double pixels) {
    String? activeId;
    double? bestOffset;
    for (final entry in _headingKeys.entries) {
      var offset = _headingOffsets[entry.key];
      if (offset == null) {
        final ctx = entry.value.currentContext;
        final box = ctx?.findRenderObject();
        if (box is RenderBox && box.attached && box.hasSize) {
          final viewport = RenderAbstractViewport.maybeOf(box);
          if (viewport != null) {
            offset = viewport.getOffsetToReveal(box, 0.0).offset;
            _headingOffsets[entry.key] = offset;
          }
        }
      }
      if (offset != null && pixels >= offset - 0.5 && (bestOffset == null || offset > bestOffset)) {
        bestOffset = offset;
        activeId = entry.key;
      }
    }
    final next = activeId == null ? null : _sectionInfo[activeId];
    if (_activeSection.value?.id != next?.id) _activeSection.value = next;
  }

  Future<void> _load({bool showSkeleton = true}) async {
    final request = ++_request;
    if (showSkeleton) setState(() => _loading = true);
    final type = _type;
    final categoriesFuture = _catalog.fetchCategories(appType: type);
    final rows = await Future.wait([
      _catalog.discover(type: type, section: 'featured', limit: 10),
      _catalog.discover(type: type, section: 'trending', limit: 36),
      _catalog.discover(type: type, section: 'editors_pick', limit: 36),
      _catalog.discover(type: type, section: 'popular', limit: 36),
      _catalog.discover(type: type, section: 'recommended', limit: 40),
      _catalog.discover(type: type, section: 'new', limit: 36),
      _catalog.discover(type: type, section: 'most_downloaded', limit: 12),
      _catalog.discover(type: type, section: 'recently_updated', limit: 36),
    ]);
    final categories = await categoriesFuture;
    if (!mounted || request != _request) return;

    final sections = <String, List<Application>>{};
    _shown.clear();
    final rank = <String, int>{};
    // Rows claim listings in the order the page shows them. The ranked row
    // keeps its true position even when a higher one is already shown above.
    sections['featured'] = _claim(rows[0], 8);
    sections['most_downloaded'] = _claim(rows[6], 5);
    for (var index = 0; index < rows[6].length; index += 1) {
      rank[rows[6][index].id] = index + 1;
    }
    sections['trending'] = _claim(rows[1], 10);
    sections['editors_pick'] = _claim(rows[2], 8);
    sections['popular'] = _claim(rows[3], 8);
    sections['recommended'] = _claim(rows[4], 8);
    sections['new'] = _claim(rows[5], 10);
    sections['recently_updated'] = _claim(rows[7], 10);

    setState(() {
      _sections = sections;
      _rank = rank;
      _categories = categories;
      _loading = false;
    });
    _headingOffsets.clear();
    _activeSection.value = null;
  }

  List<Application> _claim(List<Application> rows, int count) =>
      rows.where((app) => _shown.add(app.id)).take(count).toList();

  void _setType(String? type) {
    if (_type == type) return;
    setState(() => _type = type);
    _load();
  }

  void _open(Application app, {String? heroTag}) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: app.id, heroTag: heroTag, preview: app)),
    );
  }

  void _openList(String title, String section, {String subtitle = ''}) {
    Navigator.of(context).push(
      ElvettPageRoute(
        builder: (_) => CatalogListScreen(title: title, subtitle: subtitle, section: section, type: _type),
      ),
    );
  }

  void _openCategory(AppCategory category) {
    Navigator.of(context).push(
      ElvettPageRoute(
        builder: (_) => CatalogListScreen(
          title: category.name,
          subtitle: category.description,
          section: 'popular',
          categorySlug: category.slug,
          type: category.appType,
          sortable: true,
        ),
      ),
    );
  }

  void _showNotifications() {
    final notifications = AppServices.instance.notifications;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      sheetAnimationStyle: const AnimationStyle(
        duration: AppMotion.normal,
        reverseDuration: AppMotion.fast,
      ),
      builder: (_) => GlassSheet(
        maxHeight: 0.7,
        child: SizedBox(
          height: MediaQuery.of(context).size.height * 0.5,
          child: AnimatedBuilder(
            animation: notifications,
            builder: (context, _) {
              if (!AppServices.instance.auth.isSignedIn) {
                return Center(
                  child: Text('Sign in to see notifications.', style: AppText.sans(13, color: AppColors.textMuted)),
                );
              }
              final items = notifications.notifications;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Notifications',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.serif(20, weight: FontWeight.w600),
                        ),
                      ),
                      if (notifications.unreadCount > 0) ...[
                        const SizedBox(width: 8),
                        GlassButton(
                          text: 'Mark all read',
                          style: GlassButtonStyle.glass,
                          width: 118,
                          height: 36,
                          onPressed: notifications.markAllRead,
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 8),
                  Expanded(
                    child: items.isEmpty
                        ? Center(
                            child: Text('Nothing new right now.', style: AppText.sans(13, color: AppColors.textMuted)),
                          )
                        : ListView.separated(
                            itemCount: items.length,
                            separatorBuilder: (_, _) => const Divider(height: 1, color: AppColors.border),
                            itemBuilder: (context, index) {
                              final item = items[index];
                              return ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                  item.title,
                                  style: AppText.sans(13, weight: item.isRead ? FontWeight.w500 : FontWeight.w700),
                                ),
                                subtitle: Text(item.body, style: AppText.caption(12, color: AppColors.textMuted)),
                                trailing: item.isRead
                                    ? null
                                    : GlassIconButton(
                                        icon: AppIcons.done,
                                        size: 34,
                                        tooltip: 'Mark read',
                                        onPressed: () => notifications.markRead(item.id),
                                      ),
                              );
                            },
                          ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final side = _sideInset(context);
    final scale = _textScale(context);
    final hasContent = _sections.values.any((list) => list.isNotEmpty);
    final signature = '${screenWidth(context).toStringAsFixed(1)}:${scale.toStringAsFixed(3)}';
    if (signature != _layoutSignature) {
      _layoutSignature = signature;
      _headingOffsets.clear();
    }
    return Column(
      children: [
        _buildHeader(side),
        Expanded(
          child: Stack(
            children: [
              NotificationListener<ScrollNotification>(
                onNotification: _onScroll,
                child: RefreshIndicator(
                  color: AppColors.ink,
                  onRefresh: () => _load(showSkeleton: false),
                  child: CustomScrollView(
                    physics: appScrollPhysics,
                    slivers: [
                      SliverToBoxAdapter(child: _buildIntro(side)),
                      if (_loading)
                        ..._buildSkeleton(side)
                      else if (!hasContent)
                        const SliverFillRemaining(
                          hasScrollBody: false,
                          child: EmptyState(
                            title: 'No apps published yet',
                            subtitle: 'New releases will appear here as developers publish them.',
                          ),
                        )
                      else ...[
                        if (_has('featured')) ..._row('featured', 'Featured Apps', 'Hand-picked releases', side, scale, featured: true),
                        if (_categories.isNotEmpty) ...[
                          _headingSliver(
                            'categories',
                            'Browse by Category',
                            '${_categories.length} categories, ${_categories.fold(0, (sum, item) => sum + item.appCount)} apps and games',
                            side,
                          ),
                          _categoriesRow(side, scale),
                        ],
                        if (_has('trending')) ..._row('trending', 'Trending Apps', 'Updated recently', side, scale),
                        if (_has('editors_pick')) ..._row('editors_pick', "Editor's Picks", 'Craft and care picks', side, scale, grid: true),
                        if (_has('popular')) ..._row('popular', 'Popular Apps', 'Most rated', side, scale, grid: true),
                        if (_has('recommended')) ..._row('recommended', 'Recommended for You', 'From across the catalogue', side, scale, grid: true),
                        if (_has('new')) ..._row('new', 'Recently Published', 'New on Elvett', side, scale),
                        if (_has('most_downloaded')) ...[
                          _headingSliver('most_downloaded', 'Most Downloaded', 'Ranked by downloads', side),
                          _rankedRow(side, scale),
                        ],
                        if (_has('recently_updated')) ..._row('recently_updated', 'Recently Updated', 'Fresh from active developers', side, scale),
                      ],
                      SliverToBoxAdapter(child: SizedBox(height: pageBottomInset(context, base: 28))),
                    ],
                  ),
                ),
              ),
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: _buildStickySectionBar(side),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildStickySectionBar(double side) {
    final extent = stickySectionHeaderExtent(context);
    return ValueListenableBuilder<_HomeSection?>(
      valueListenable: _activeSection,
      builder: (context, active, _) {
        // When no heading has reached the top, the bar stays hidden so the
        // feed reads as one continuous page.
        if (active == null) return const SizedBox.shrink();
        return IgnorePointer(
          ignoring: false,
          child: Container(
            height: extent,
            decoration: const BoxDecoration(
              color: AppColors.surface,
              boxShadow: [
                BoxShadow(color: AppColors.stickyShadow, blurRadius: 16, offset: Offset(0, 6), spreadRadius: -6),
              ],
            ),
            padding: EdgeInsets.symmetric(horizontal: side),
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 200),
              switchInCurve: AppMotion.ease,
              switchOutCurve: AppMotion.ease,
              layoutBuilder: (current, previous) => Stack(
                alignment: AlignmentDirectional.bottomStart,
                children: [...previous, if (current != null) current],
              ),
              transitionBuilder: (child, animation) => FadeTransition(
                opacity: animation,
                child: SlideTransition(
                  position: Tween<Offset>(begin: const Offset(0, 0.18), end: Offset.zero).animate(animation),
                  child: child,
                ),
              ),
              child: SizedBox(
                key: ValueKey(active.id),
                height: extent,
                width: double.infinity,
                child: SectionHeader(
                  title: active.title,
                  subtitle: active.subtitle,
                  action: active.onAction == null ? null : 'See all',
                  onAction: active.onAction,
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  bool _has(String key) => (_sections[key] ?? const []).isNotEmpty;

  List<Widget> _row(
    String key,
    String title,
    String subtitle,
    double side,
    double scale, {
    bool grid = false,
    bool featured = false,
  }) {
    final apps = _sections[key] ?? const <Application>[];
    return [
      _headingSliver(
        key,
        title,
        subtitle,
        side,
        onAction: () => _openList(title, key, subtitle: subtitle),
      ),
      if (grid)
        SliverPadding(
          padding: EdgeInsets.fromLTRB(side, 14, side, 0),
          sliver: SliverGrid(
            gridDelegate: appGridDelegate(context),
            delegate: SliverChildBuilderDelegate(
              (context, index) {
                final app = apps[index];
                final heroTag = 'home-$key-${app.id}';
                return AppTile(
                  app: app,
                  section: key,
                  heroTag: heroTag,
                  onTap: () => _open(app, heroTag: heroTag),
                );
              },
              childCount: apps.length,
            ),
          ),
        )
      else
        _scrollingRow(
          side,
          _cardHeight(context, side, scale, featured: featured),
          storageKey: '$key-row',
          itemBuilder: (context, index) {
            final available = math.max(200.0, screenWidth(context) - side * 2);
            final app = apps[index];
            final heroTag = 'home-$key-${app.id}';
            if (featured) {
              final width = math.min(300.0, available);
              return _FeaturedCard(
                app: app,
                section: key,
                width: width,
                coverHeight: _featuredCover(context, side, width),
                height: _cardHeight(context, side, scale, featured: true),
                heroTag: heroTag,
                onTap: () => _open(app, heroTag: heroTag),
              );
            }
            return WideAppTile(
              app: app,
              section: key,
              width: math.min(272.0, available),
              heroTag: heroTag,
              onTap: () => _open(app, heroTag: heroTag),
            );
          },
          count: apps.length,
        ),
    ];
  }

  double _featuredCover(BuildContext context, double side, double width) {
    final available = math.max(200.0, screenWidth(context) - side * 2);
    final cardWidth = math.min(300.0, math.min(width, available));
    return (cardWidth * 0.5).clamp(104.0, 150.0);
  }

  double _cardHeight(BuildContext context, double side, double scale, {required bool featured}) {
    if (!featured) return 122 * scale;
    final available = math.max(200.0, screenWidth(context) - side * 2);
    final width = math.min(300.0, available);
    return _featuredCover(context, side, width) + 86 * scale;
  }

  Widget _headingSliver(
    String id,
    String title,
    String subtitle,
    double side, {
    VoidCallback? onAction,
  }) {
    final key = _headingKeys.putIfAbsent(id, () => GlobalKey());
    final extent = stickySectionHeaderExtent(context);
    _sectionInfo[id] = _HomeSection(id: id, title: title, subtitle: subtitle, onAction: onAction);
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.only(top: 28),
        child: KeyedSubtree(
          key: key,
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: side),
            child: ValueListenableBuilder<_HomeSection?>(
              valueListenable: _activeSection,
              child: SizedBox(
                height: extent,
                child: SectionHeader(
                  title: title,
                  subtitle: subtitle,
                  action: onAction == null ? null : 'See all',
                  onAction: onAction,
                ),
              ),
              builder: (context, active, child) {
                // The sticky bar takes over this heading once it pins, so the
                // in-flow copy is hidden (while keeping its space) to avoid a
                // doubled heading behind the bar.
                return SizedBox(
                  width: double.infinity,
                  height: extent,
                  child: Offstage(offstage: active?.id == id, child: child),
                );
              },
            ),
          ),
        ),
      ),
    );
  }

  Widget _scrollingRow(
    double side,
    double height, {
    required NullableIndexedWidgetBuilder itemBuilder,
    required int count,
    String? storageKey,
  }) {
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.only(top: 12),
        child: SizedBox(
          height: height,
          child: ListView.separated(
            key: storageKey == null ? null : PageStorageKey(storageKey),
            physics: appHorizontalScrollPhysics,
            padding: EdgeInsets.symmetric(horizontal: side),
            scrollDirection: Axis.horizontal,
            itemCount: count,
            separatorBuilder: (_, __) => const SizedBox(width: 12),
            itemBuilder: itemBuilder,
          ),
        ),
      ),
    );
  }

  Widget _categoriesRow(double side, double scale) {
    final cardWidth = 138.0 + (scale - 1.0) * 20.0;
    return _scrollingRow(
      side,
      math.max(74.0, 66.0 * scale),
      storageKey: 'categories-row',
      count: _categories.length,
      itemBuilder: (context, index) {
        final category = _categories[index];
        return _CategoryCard(
          name: category.name,
          count: category.appCount,
          isGame: category.appType == 'game',
          width: cardWidth,
          onTap: () => _openCategory(category),
        );
      },
    );
  }

  Widget _rankedRow(double side, double scale) {
    final apps = _sections['most_downloaded'] ?? const <Application>[];
    return SliverPadding(
      padding: EdgeInsets.fromLTRB(side, 12, side, 0),
      sliver: SliverList.separated(
        itemCount: apps.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (context, index) {
          final app = apps[index];
          final heroTag = 'home-most_downloaded-${app.id}';
          return SizedBox(
            height: 86 * scale,
            child: RankedAppTile(
              app: app,
              section: 'most_downloaded',
              rank: _rank[app.id] ?? index + 1,
              metric: (app) => '${formatCount(app.displayDownloads)} downloads',
              heroTag: heroTag,
              onTap: () => _open(app, heroTag: heroTag),
            ),
          );
        },
      ),
    );
  }

  Widget _buildHeader(double side) {
    final reduced = AppMotion.reduced(context);
    return ValueListenableBuilder<bool>(
      valueListenable: _scrolled,
      builder: (context, scrolled, _) {
        return AnimatedContainer(
          duration: reduced ? Duration.zero : const Duration(milliseconds: 200),
          curve: AppMotion.ease,
          decoration: BoxDecoration(
            color: AppColors.surface,
            boxShadow: scrolled
                ? const [
                    BoxShadow(color: AppColors.stickyShadow, blurRadius: 18, offset: Offset(0, 6), spreadRadius: -8),
                  ]
                : const <BoxShadow>[],
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(side, AppSpacing.xs, side, AppSpacing.xs),
              child: Row(
                children: [
                  const Expanded(
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: ElvettWordmark(size: 22),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  AnimatedBuilder(
                    animation: AppServices.instance.notifications,
                    builder: (context, _) {
                      return GlassIconButton(
                        icon: AppIcons.notifications,
                        tooltip: 'Notifications',
                        badge: AppServices.instance.notifications.unreadCount,
                        onPressed: _showNotifications,
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildIntro(double side) {
    return Padding(
      padding: EdgeInsets.fromLTRB(side, 20, side, 2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Discover apps and games',
            style: AppText.serif(
              screenWidth(context) < 340 ? 24 : (screenWidth(context) < 600 ? 27 : 30),
              weight: FontWeight.w500,
              height: 1.14,
            ),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _typeChip('All', null),
              _typeChip('Apps', 'app'),
              _typeChip('Games', 'game'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _typeChip(String label, String? type) {
    return GlassChip(label: label, selected: _type == type, onTap: () => _setType(type));
  }

  List<Widget> _buildSkeleton(double side) {
    return [
      SliverToBoxAdapter(
        child: Padding(
          padding: EdgeInsets.fromLTRB(side, 22, side, 0),
          child: const Skeleton(height: 222, radius: 22),
        ),
      ),
      SliverToBoxAdapter(
        child: Padding(
          padding: EdgeInsets.fromLTRB(side, 28, side, 0),
          child: const Skeleton(width: 220, height: 22, radius: 8),
        ),
      ),
      SliverPadding(
        padding: EdgeInsets.fromLTRB(side, 16, side, 0),
        sliver: SliverGrid(
          gridDelegate: appGridDelegate(context),
          delegate: SliverChildBuilderDelegate(
            (_, __) => const Skeleton(height: double.infinity, radius: 24),
            childCount: 4,
          ),
        ),
      ),
    ];
  }

  static double _sideInset(BuildContext context) => pageSideInset(context);

  static double _textScale(BuildContext context) => textScale(context).clamp(1.0, 2.0);
}

class _CategoryCard extends StatelessWidget {
  const _CategoryCard({
    required this.name,
    required this.count,
    required this.isGame,
    required this.onTap,
    this.width = 138,
  });

  final String name;
  final int count;
  final bool isGame;
  final VoidCallback onTap;
  final double width;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: LiquidGlass(
        width: width,
        radius: AppRadius.lg,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: AppSpacing.sm),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.sans(13.5, weight: FontWeight.w700),
            ),
            const SizedBox(height: 4),
            Text(
              isGame ? _plural(count, 'game') : _plural(count, 'app'),
              style: AppText.caption(11, color: AppColors.textMuted),
            ),
          ],
        ),
      ),
    );
  }

  static String _plural(int count, String noun) => '$count ${count == 1 ? noun : '${noun}s'}';
}

class _FeaturedCard extends StatelessWidget {
  const _FeaturedCard({
    required this.app,
    required this.height,
    required this.onTap,
    this.section,
    this.width = 300,
    this.coverHeight = 150,
    this.heroTag,
  });

  final Application app;
  final double height;
  final VoidCallback onTap;
  final String? section;
  final double width;
  final double coverHeight;
  final String? heroTag;

  @override
  Widget build(BuildContext context) {
    final badge = resolveAppBadge(app, section: section);
    return HoverLift(
      builder: (context, hovered) {
        final animate = !AppMotion.reduced(context);
        return Pressable(
          onTap: onTap,
          hoverScale: 1.0,
          scaleDown: 0.98,
          child: AppCardSurface(
            width: width,
            height: height,
            seed: app.id,
            hint: '${app.name} ${app.categoryName} ${app.appType}',
            radius: AppRadius.xxl,
            child: Stack(
              fit: StackFit.expand,
              children: [
                // The cover keeps its own aspect ratio at the top of the card, so
                // the whole GitHub image stays visible above the label row.
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  height: coverHeight,
                  child: AppArtwork(app: app),
                ),
                PositionedDirectional(
                  top: 10,
                  start: 10,
                  child: GlassPanel(
                    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                    radius: 10,
                    elevated: false,
                    child: Text('Featured', style: AppText.label(9.5, color: AppColors.textPrimary)),
                  ),
                ),
                if (badge != null)
                  PositionedDirectional(
                    top: 10,
                    end: 10,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: ContextBadge(info: badge, fontSize: 10.5, dense: true),
                    ),
                  ),
                Align(
                  alignment: AlignmentDirectional.bottomStart,
                  child: Padding(
                    padding: const EdgeInsets.all(AppSpacing.sm),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        AnimatedScale(
                          scale: hovered && animate ? 1.05 : 1,
                          duration: animate ? const Duration(milliseconds: 220) : Duration.zero,
                          curve: AppMotion.ease,
                          child: AppIcon(url: app.displayIcon, name: app.name, size: 52, radiusRatio: 0.27, heroTag: heroTag),
                        ),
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
                                style: AppText.sans(17, weight: FontWeight.w600, height: 1.22),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                app.developerName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.sans(12, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.25),
                              ),
                              const SizedBox(height: 5),
                              FittedBox(
                                fit: BoxFit.scaleDown,
                                alignment: AlignmentDirectional.centerStart,
                                child: AppStats(app: app, fontSize: 11.5),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}


class _HomeSection {
  const _HomeSection({
    required this.id,
    required this.title,
    required this.subtitle,
    this.onAction,
  });

  final String id;
  final String title;
  final String subtitle;
  final VoidCallback? onAction;
}
