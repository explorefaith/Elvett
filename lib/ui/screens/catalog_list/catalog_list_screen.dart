import 'dart:ui' show lerpDouble;

import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_scroll.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../components/app_tile.dart';
import '../../components/empty_state.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_icon_button.dart';
import '../../components/skeleton.dart';
import '../../components/sticky_header.dart';
import '../details/details_screen.dart';

/// The full list behind a home section, a category or a tag.
///
/// Without [query] the list pages through one discovery section; with it, the
/// list is the result of a search (a tag name, for instance).
class CatalogListScreen extends StatefulWidget {
  const CatalogListScreen({
    super.key,
    required this.title,
    this.subtitle,
    this.section = 'recommended',
    this.categorySlug,
    this.type,
    this.query,
    this.sortable = false,
  });

  final String title;
  final String? subtitle;
  final String section;
  final String? categorySlug;
  final String? type;
  final String? query;

  /// Offers the ordering chips (on for categories).
  final bool sortable;

  @override
  State<CatalogListScreen> createState() => _CatalogListScreenState();
}

const _pageSize = 24;

class _CatalogListScreenState extends State<CatalogListScreen> {
  final CatalogRepository _catalog = AppServices.instance.catalog;
  final ScrollController _scroll = ScrollController();
  List<Application> _items = [];
  bool _loading = true;
  bool _loadingMore = false;
  bool _end = false;
  late String _section = widget.section;
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load({bool showSkeleton = true}) async {
    final request = ++_request;
    setState(() {
      if (showSkeleton) {
        _loading = true;
        _items = [];
      }
      _end = false;
    });
    final rows = await _fetch(0);
    if (!mounted || request != _request) return;
    setState(() {
      _items = rows;
      _end = rows.length < _pageSize;
      _loading = false;
    });
  }

  Future<List<Application>> _fetch(int offset) {
    final type = widget.type;
    if (widget.query != null) {
      return _catalog.searchApplications(
        widget.query!,
        filters: SearchFilters(type: type),
        limit: 100,
      );
    }
    return _catalog.discover(
      type: type,
      section: _section,
      category: widget.categorySlug,
      limit: _pageSize,
      offset: offset,
    );
  }

  Future<void> _loadMore() async {
    if (_loadingMore || _end || widget.query != null) return;
    setState(() => _loadingMore = true);
    final rows = await _fetch(_items.length);
    if (!mounted) return;
    setState(() {
      _items = [..._items, ...rows.where((app) => !_items.any((item) => item.id == app.id))];
      _end = rows.length < _pageSize;
      _loadingMore = false;
    });
  }

  void _sort(String section) {
    if (section == _section) return;
    _section = section;
    smoothScrollToTop(_scroll);
    _load(showSkeleton: false);
  }

  void _open(Application app, {String? heroTag}) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: app.id, heroTag: heroTag, preview: app)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final side = _sideInset(context);
    final top = stickyHeaderTop(context);
    final scale = textScale(context).clamp(1.0, 2.0);
    final narrow = screenWidth(context) < 340;
    final titleLarge = narrow ? 24.0 : 28.0;
    const titleSmall = 17.0;
    final subtitle = widget.subtitle;
    final hasSubtitle = subtitle != null && subtitle.isNotEmpty;
    final subtitleHeight = 13 * 1.25 * scale;
    final subtitleBlock = hasSubtitle ? 4 + subtitleHeight : 0.0;
    final expandedHeader = top + 10 + 42 + subtitleBlock + 2 + titleLarge * 1.12 * scale + 14;
    final collapsedHeader = top + 10 + 42 + 10;
    final sortExtent = 54 + 16 * scale;

    return Scaffold(
      backgroundColor: AppColors.surface,
      body: NotificationListener<ScrollNotification>(
        onNotification: (notification) {
          if (notification.metrics.pixels >= notification.metrics.maxScrollExtent - 600) _loadMore();
          return false;
        },
        child: CustomScrollView(
          controller: _scroll,
          physics: appScrollPhysics,
          slivers: [
            SliverPersistentHeader(
              pinned: true,
              delegate: StickyCollapsingHeaderDelegate(
                expandedExtent: expandedHeader,
                collapsedExtent: collapsedHeader,
                builder: (context, collapse, overlaps) {
                  final titleSize = lerpDouble(titleLarge, titleSmall, collapse)!;
                  return Stack(
                    fit: StackFit.expand,
                    children: [
                      Positioned(
                        left: side,
                        top: top + 10,
                        child: GlassIconButton(
                          icon: AppIcons.back,
                          size: 42,
                          tooltip: 'Back',
                          onPressed: () => Navigator.of(context).maybePop(),
                        ),
                      ),
                      if (hasSubtitle)
                        Positioned(
                          left: side,
                          right: side + 56,
                          top: top + 10 + 42 + 2,
                          child: IgnorePointer(
                            ignoring: collapse > 0.5,
                            child: Opacity(
                              opacity: (1 - collapse).clamp(0.0, 1.0),
                              child: Transform.translate(
                                offset: Offset(0, -10 * collapse),
                                child: Text(
                                  subtitle,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppText.caption(13, color: AppColors.textMuted),
                                ),
                              ),
                            ),
                          ),
                        ),
                      Positioned(
                        left: lerpDouble(side, side + 52, collapse)!,
                        right: side,
                        top: lerpDouble(
                          top + 10 + 42 + subtitleBlock + 2,
                          top + 10 + (42 - titleSmall * 1.12 * scale) / 2,
                          collapse,
                        )!,
                        child: Text(
                          widget.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.serif(
                            titleSize,
                            weight: FontWeight.w600,
                            height: 1.12,
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
            if (widget.sortable)
              SliverPersistentHeader(
                pinned: true,
                delegate: _SortBarDelegate(
                  side: side,
                  extent: sortExtent,
                  selected: _section,
                  onSelected: _sort,
                ),
              ),
            if (_loading)
              SliverPadding(
                padding: EdgeInsets.fromLTRB(side, 24, side, 0),
                sliver: SliverGrid(
                  gridDelegate: appGridDelegate(context),
                  delegate: SliverChildBuilderDelegate(
                    (_, _) => const Skeleton(height: double.infinity, radius: 24),
                    childCount: 8,
                  ),
                ),
              )
            else if (_items.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(
                  title: 'Nothing here yet',
                  subtitle: 'Try another ordering, or come back later.',
                  actionLabel: 'Refresh',
                  onAction: _load,
                ),
              )
            else ...[
              SliverPadding(
                padding: EdgeInsets.fromLTRB(side, 22, side, 0),
                sliver: SliverGrid(
                  gridDelegate: appGridDelegate(context),
                  delegate: SliverChildBuilderDelegate(
                    (context, index) {
                      final app = _items[index];
                      final heroTag = 'catalog-${widget.title}-${app.id}';
                      return AppTile(
                        app: app,
                        section: _section,
                        heroTag: heroTag,
                        onTap: () => _open(app, heroTag: heroTag),
                      );
                    },
                    childCount: _items.length,
                  ),
                ),
              ),
              if (_loadingMore)
                const SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 20),
                    child: Center(child: CircularProgressIndicator(color: AppColors.textPrimary)),
                  ),
                ),
            ],
            SliverToBoxAdapter(child: SizedBox(height: pageBottomInset(context, base: 32))),
          ],
        ),
      ),
    );
  }

  static const _sorts = [
    ('Popular', 'popular'),
    ('Newest', 'new'),
    ('Top rated', 'top_rated'),
    ('Most downloaded', 'most_downloaded'),
    ('Recently updated', 'recently_updated'),
  ];

  /// Keeps the list centred with a readable line on very wide screens.
  static double _sideInset(BuildContext context) => pageSideInset(context);
}

/// Pinned ordering chips for sortable category lists.
class _SortBarDelegate extends SliverPersistentHeaderDelegate {
  const _SortBarDelegate({
    required this.side,
    required this.extent,
    required this.selected,
    required this.onSelected,
  });

  final double side;
  final double extent;
  final String selected;
  final ValueChanged<String> onSelected;

  @override
  double get minExtent => extent;

  @override
  double get maxExtent => extent;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    return StickyHeaderSurface(
      elevated: overlapsContent,
      child: SizedBox(
        height: extent,
        child: Align(
          alignment: AlignmentDirectional.centerStart,
          child: SingleChildScrollView(
            physics: appHorizontalScrollPhysics,
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: side),
            child: Row(
              children: [
                for (final (label, section) in _CatalogListScreenState._sorts) ...[
                  GlassChip(
                    label: label,
                    selected: selected == section,
                    onTap: () => onSelected(section),
                  ),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  bool shouldRebuild(covariant _SortBarDelegate oldDelegate) =>
      oldDelegate.side != side || oldDelegate.extent != extent || oldDelegate.selected != selected;
}
