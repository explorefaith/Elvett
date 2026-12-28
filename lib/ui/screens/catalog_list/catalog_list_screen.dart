import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../components/app_tile.dart';
import '../../components/empty_state.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_icon_button.dart';
import '../../components/skeleton.dart';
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

  Future<void> _load() async {
    final request = ++_request;
    setState(() {
      _loading = true;
      _items = [];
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
    _load();
  }

  void _open(Application app) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: app.id)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final side = _sideInset(context);
    return Scaffold(
      backgroundColor: AppColors.white,
      body: NotificationListener<ScrollNotification>(
        onNotification: (notification) {
          if (notification.metrics.pixels >= notification.metrics.maxScrollExtent - 600) _loadMore();
          return false;
        },
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.fromLTRB(side + 4, 0, side, 0),
                child: _buildHeading(),
              ),
            ),
            if (widget.sortable)
              SliverToBoxAdapter(
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(side, 16, side, 0),
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (final (label, section) in _sorts) ...[
                        GlassChip(label: label, selected: _section == section, onTap: () => _sort(section)),
                        const SizedBox(width: 8),
                      ],
                    ],
                  ),
                ),
              ),
            if (_loading)
              SliverPadding(
                padding: EdgeInsets.fromLTRB(side, 24, side, 0),
                sliver: SliverGrid(
                  gridDelegate: appGridDelegate(context),
                  delegate: SliverChildBuilderDelegate(
                    (_, __) => const Skeleton(height: double.infinity, radius: 18),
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
                    (context, index) => AppTile(app: _items[index], onTap: () => _open(_items[index])),
                    childCount: _items.length,
                  ),
                ),
              ),
              if (_loadingMore)
                const SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 20),
                    child: Center(child: CircularProgressIndicator(color: AppColors.ink)),
                  ),
                ),
            ],
            const SliverToBoxAdapter(child: SizedBox(height: 32)),
          ],
        ),
      ),
    );
  }

  Widget _buildHeading() {
    final subtitle = widget.subtitle;
    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Row(
              children: [
                GlassIconButton(
                  icon: Icons.arrow_back_rounded,
                  size: 42,
                  tooltip: 'Back',
                  onPressed: () => Navigator.of(context).maybePop(),
                ),
              ],
            ),
          ),
          if (subtitle != null && subtitle.isNotEmpty) ...[
            Text(subtitle, style: AppText.caption(13, color: AppColors.muted)),
            const SizedBox(height: 4),
          ],
          Text(widget.title, style: AppText.serif(28, weight: FontWeight.w600, height: 1.1)),
        ],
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
  static double _sideInset(BuildContext context) {
    final width = screenWidth(context);
    return width > 1260 ? (width - 1180) / 2 : 20;
  }
}
