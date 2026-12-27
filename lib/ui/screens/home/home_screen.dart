import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../components/app_icon.dart';
import '../../components/app_tile.dart';
import '../../components/empty_state.dart';
import '../../components/elvett_mark.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_panel.dart';
import '../../components/glass_sheet.dart';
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
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final request = ++_request;
    setState(() => _loading = true);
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
  }

  List<Application> _claim(List<Application> rows, int count) =>
      rows.where((app) => _shown.add(app.id)).take(count).toList();

  void _setType(String? type) {
    if (_type == type) return;
    setState(() => _type = type);
    _load();
  }

  void _open(Application app) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: app.id)),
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
      builder: (_) => GlassSheet(
        maxHeight: 0.7,
        child: SizedBox(
          height: MediaQuery.of(context).size.height * 0.5,
          child: AnimatedBuilder(
            animation: notifications,
            builder: (context, _) {
              if (!AppServices.instance.auth.isSignedIn) {
                return const Center(
                  child: Text('Sign in to see notifications.', style: TextStyle(color: AppColors.muted)),
                );
              }
              final items = notifications.notifications;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('Notifications', style: AppText.serif(20, weight: FontWeight.w600)),
                      const Spacer(),
                      if (notifications.unreadCount > 0)
                        TextButton(
                          onPressed: notifications.markAllRead,
                          child: const Text('Mark all read'),
                        ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Expanded(
                    child: items.isEmpty
                        ? const Center(
                            child: Text('Nothing new right now.', style: TextStyle(color: AppColors.muted)),
                          )
                        : ListView.separated(
                            itemCount: items.length,
                            separatorBuilder: (_, __) => const Divider(height: 1, color: AppColors.line),
                            itemBuilder: (context, index) {
                              final item = items[index];
                              return ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                  item.title,
                                  style: AppText.sans(13, weight: item.isRead ? FontWeight.w500 : FontWeight.w700),
                                ),
                                subtitle: Text(item.body, style: AppText.caption(12, color: AppColors.muted)),
                                trailing: item.isRead
                                    ? null
                                    : GestureDetector(
                                        onTap: () => notifications.markRead(item.id),
                                        child: const Icon(Icons.done_rounded, size: 18),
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
    return RefreshIndicator(
      color: AppColors.ink,
      onRefresh: _load,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        slivers: [
          SliverToBoxAdapter(child: _buildHeader()),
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
            if (_has('featured')) ..._row('featured', 'Featured Apps', 'Hand-picked releases worth a home screen', side, scale, featured: true),
            if (_categories.isNotEmpty) ...[
              _heading('Browse by Category', '${_categories.length} categories, ${_categories.fold(0, (sum, item) => sum + item.appCount)} apps and games', side),
              _categoriesRow(side, scale),
            ],
            if (_has('trending')) ..._row('trending', 'Trending Apps', 'Recently updated and already picking up steam', side, scale),
            if (_has('editors_pick')) ..._row('editors_pick', "Editor's Picks", 'Standouts for craft and care', side, scale, grid: true),
            if (_has('popular')) ..._row('popular', 'Popular Apps', 'The most rated listings', side, scale, grid: true),
            if (_has('recommended')) ..._row('recommended', 'Recommended for You', 'Picked from across the catalogue', side, scale, grid: true),
            if (_has('new')) ..._row('new', 'Recently Published', 'New on Elvett', side, scale),
            if (_has('most_downloaded')) ...[
              _heading('Most Downloaded', 'Ranked by downloads', side),
              _rankedRow(side, scale),
            ],
            if (_has('recently_updated')) ..._row('recently_updated', 'Recently Updated', 'Fresh releases from active developers', side, scale),
          ],
          SliverToBoxAdapter(child: _buildFootnote(side)),
        ],
      ),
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
      SliverToBoxAdapter(
        child: Padding(
          padding: EdgeInsets.fromLTRB(side, 28, side, 0),
          child: SectionHeader(title: title, subtitle: subtitle, action: 'See all', onAction: () => _openList(title, key, subtitle: subtitle)),
        ),
      ),
      if (grid)
        SliverPadding(
          padding: EdgeInsets.fromLTRB(side, 14, side, 0),
          sliver: SliverGrid(
            gridDelegate: appGridDelegate(context),
            delegate: SliverChildBuilderDelegate(
              (context, index) => AppTile(app: apps[index], onTap: () => _open(apps[index])),
              childCount: apps.length,
            ),
          ),
        )
      else
        _scrollingRow(
          side,
          featured ? 222 * scale : 104 * scale,
          itemBuilder: (context, index) => featured
              ? _FeaturedCard(app: apps[index], height: 222 * scale, onTap: () => _open(apps[index]))
              : WideAppTile(app: apps[index], onTap: () => _open(apps[index])),
          count: apps.length,
        ),
    ];
  }

  Widget _heading(String title, String subtitle, double side) {
    return SliverToBoxAdapter(
      child: Padding(
        padding: EdgeInsets.fromLTRB(side, 28, side, 0),
        child: SectionHeader(title: title, subtitle: subtitle),
      ),
    );
  }

  Widget _scrollingRow(double side, double height, {required NullableIndexedWidgetBuilder itemBuilder, required int count}) {
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.only(top: 12),
        child: SizedBox(
          height: height,
          child: ListView.separated(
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
    return _scrollingRow(
      side,
      74 * scale,
      count: _categories.length,
      itemBuilder: (context, index) {
        final category = _categories[index];
        return _CategoryCard(
          name: category.name,
          count: category.appCount,
          isGame: category.appType == 'game',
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
          return SizedBox(
            height: 76 * scale,
            child: RankedAppTile(
              app: app,
              rank: _rank[app.id] ?? index + 1,
              metric: (app) => '${formatCount(app.displayDownloads)} downloads',
              onTap: () => _open(app),
            ),
          );
        },
      ),
    );
  }

  Widget _buildHeader() {
    return SafeArea(
      bottom: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 16, 0),
        child: Row(
          children: [
            const ElvettWordmark(size: 22),
            const Spacer(),
            AnimatedBuilder(
              animation: AppServices.instance.notifications,
              builder: (context, _) {
                return GlassIconButton(
                  icon: Icons.notifications_none_rounded,
                  badge: AppServices.instance.notifications.unreadCount,
                  onPressed: _showNotifications,
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildIntro(double side) {
    return Padding(
      padding: EdgeInsets.fromLTRB(side, 20, side, 2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('A quiet marketplace for Android.', style: AppText.serif(28, weight: FontWeight.w500, height: 1.14)),
          const SizedBox(height: 12),
          Row(
            children: [
              _typeChip('All', null),
              const SizedBox(width: 8),
              _typeChip('Apps', 'app'),
              const SizedBox(width: 8),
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
            (_, __) => const Skeleton(height: double.infinity, radius: 18),
            childCount: 4,
          ),
        ),
      ),
    ];
  }

  Widget _buildFootnote(double side) {
    return Padding(
      padding: EdgeInsets.fromLTRB(side, 30, side, 28),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.info_outline_rounded, size: 15, color: AppColors.muted),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'Figures marked “Sample” are illustrative preview data, not real user activity.',
              style: AppText.sans(11.5, weight: FontWeight.w500, color: AppColors.muted, height: 1.45),
            ),
          ),
        ],
      ),
    );
  }

  static double _sideInset(BuildContext context) {
    final width = screenWidth(context);
    return width > 1260 ? (width - 1180) / 2 : 20;
  }

  static double _textScale(BuildContext context) => textScale(context).clamp(1.0, 1.35);
}

class _CategoryCard extends StatelessWidget {
  const _CategoryCard({required this.name, required this.count, required this.isGame, required this.onTap});

  final String name;
  final int count;
  final bool isGame;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: Container(
        width: 138,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: AppColors.cream,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppColors.line, width: 1),
        ),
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
              style: AppText.caption(11, color: AppColors.muted),
            ),
          ],
        ),
      ),
    );
  }

  static String _plural(int count, String noun) => '$count ${count == 1 ? noun : '${noun}s'}';
}

class _FeaturedCard extends StatelessWidget {
  const _FeaturedCard({required this.app, required this.height, required this.onTap});

  final Application app;
  final double height;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: Container(
        width: 300,
        height: height,
        decoration: BoxDecoration(
          color: AppColors.cream,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: AppColors.line, width: 1),
          boxShadow: const [
            BoxShadow(color: AppColors.shadow, blurRadius: 18, offset: Offset(0, 8)),
          ],
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if ((app.featureGraphicUrl ?? '').isNotEmpty)
              CachedNetworkImage(
                imageUrl: app.featureGraphicUrl!,
                fit: BoxFit.cover,
                alignment: Alignment.topCenter,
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
                  colors: [Color(0x33FFFFFF), Color(0xE6FFFFFF)],
                  stops: [0.25, 1],
                ),
              ),
            ),
            // Real glass: the label blurs the artwork passing beneath it.
            Positioned(
              top: 10,
              left: 10,
              child: GlassPanel(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                radius: 10,
                child: Text('Featured', style: AppText.label(9.5, color: AppColors.ink)),
              ),
            ),
            if (app.hasDemoStats)
              Positioned(
                top: 10,
                right: 10,
                child: GlassPanel(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  radius: 10,
                  child: const Text(
                    'Sample figures',
                    style: TextStyle(color: AppColors.muted, fontSize: 9.5, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            Align(
              alignment: Alignment.bottomLeft,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    AppIcon(url: app.displayIcon, name: app.name, size: 52, radiusRatio: 0.26),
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
                            style: AppText.serif(18, weight: FontWeight.w600),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            app.developerName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppText.caption(11, color: AppColors.muted),
                          ),
                          const SizedBox(height: 5),
                          AppStats(app: app),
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
  }
}
