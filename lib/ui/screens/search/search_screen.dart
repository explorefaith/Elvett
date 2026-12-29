import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_scroll.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../components/app_tile.dart';
import '../../components/elvett_mark.dart';
import '../../components/empty_state.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_field.dart';
import '../../components/glass_icon_button.dart';
import '../../components/notifications_button.dart';
import '../../components/skeleton.dart';
import '../../components/sticky_header.dart';
import '../details/details_screen.dart';

class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  final CatalogRepository _catalog = AppServices.instance.catalog;
  final TextEditingController _controller = TextEditingController();
  final FocusNode _focusNode = FocusNode();
  Timer? _debounce;
  int _requestId = 0;

  String _query = '';
  SearchFilters _filters = const SearchFilters();
  List<AppCategory> _categories = [];
  List<Application> _results = [];
  bool _loading = true;
  bool _searching = false;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final categoriesFuture = _catalog.fetchCategories();
    final resultsFuture = _catalog.searchApplications('', limit: 30);
    final categories = await categoriesFuture;
    final results = await resultsFuture;
    if (!mounted) return;
    setState(() {
      _categories = categories;
      _results = results;
      _loading = false;
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  void _onChanged(String value) {
    setState(() => _query = value);
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _search(value));
  }

  Future<void> _search(String value) async {
    final requestId = ++_requestId;
    if (mounted && !_loading) setState(() => _searching = true);
    // Keep the previous results on screen while the next query resolves, so
    // typing never flashes back to skeletons.
    final results = await _catalog.searchApplications(
      value,
      filters: _filters.copyWith(type: _filters.type),
      limit: 30,
    );
    if (!mounted || requestId != _requestId) return;
    setState(() {
      _results = results;
      _loading = false;
      _searching = false;
    });
  }

  Future<void> _submit(String value) async {
    _debounce?.cancel();
    await AppServices.instance.preferences.addSearchTerm(value);
    await _search(value);
  }

  void _clear() {
    _debounce?.cancel();
    _controller.clear();
    setState(() => _query = '');
    _search('');
  }

  void _updateFilters(SearchFilters filters) {
    setState(() => _filters = filters);
    _search(_query);
  }

  void _open(Application app, {String? heroTag}) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: app.id, heroTag: heroTag, preview: app)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final side = pageSideInset(context);
    final width = screenWidth(context);
    final top = stickyHeaderTop(context);
    final scale = textScale(context).clamp(1.0, 2.0);
    final narrow = width < 340;
    final titleLarge = narrow ? 23.0 : 26.0;
    const wordmarkHeight = 22 * 1.85;
    final titleHeight = titleLarge * 1.2 * scale;
    final fieldHeight = 30 + 20 * scale;
    final collapsedHeader = top + 10 + fieldHeight + 10;
    final expandedHeader = top + 14 + wordmarkHeight + 16 + titleHeight + 14 + fieldHeight + 10;
    final visibleCategories = _categories
        .where((c) => _filters.type == null || c.appType == _filters.type)
        .toList();
    final trimmedQuery = _query.trim();
    final searchField = GlassTextField(
      hint: 'App name, developer or category',
      controller: _controller,
      focusNode: _focusNode,
      isSearchField: true,
      textInputAction: TextInputAction.search,
      onChanged: _onChanged,
      onSubmitted: _submit,
      prefixIcon: const Icon(AppIcons.searchSelected),
      suffixIcon: _query.isEmpty
          ? null
          : GlassIconButton(
              icon: AppIcons.searchClear,
              size: 30,
              tooltip: 'Clear search',
              onPressed: _clear,
            ),
    );

    return CustomScrollView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      physics: appScrollPhysics,
      slivers: [
        SliverPersistentHeader(
          pinned: true,
          delegate: StickyCollapsingHeaderDelegate(
            expandedExtent: expandedHeader,
            collapsedExtent: collapsedHeader,
            builder: (context, collapse, overlaps) {
              final factor = (1 - collapse).clamp(0.0, 1.0);
              return Stack(
                fit: StackFit.expand,
                children: [
                  Positioned(
                    left: side,
                    right: side,
                    bottom: 10,
                    child: SizedBox(
                      height: fieldHeight,
                      child: Center(child: searchField),
                    ),
                  ),
                  Positioned(
                    left: side,
                    right: side,
                    bottom: 10 + fieldHeight + 14,
                    child: IgnorePointer(
                      ignoring: collapse > 0.4,
                      child: Opacity(
                        opacity: factor,
                        child: Transform.translate(
                          offset: Offset(0, -14 * collapse),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Row(
                                children: [
                                  Expanded(child: ElvettWordmark(size: 22)),
                                  NotificationsButton(size: 40),
                                ],
                              ),
                              const SizedBox(height: 16),
                              Text(
                                'Find your next app.',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.serif(titleLarge, weight: FontWeight.w500, height: 1.2),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.fromLTRB(side, 14, side, 0),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                GlassChip(
                  label: 'All',
                  selected: _filters.type == null,
                  onTap: () => _updateFilters(_filters.copyWith(clearType: true)),
                ),
                GlassChip(
                  label: 'Apps',
                  selected: _filters.type == 'app',
                  onTap: () => _updateFilters(_filters.copyWith(type: 'app', clearCategory: true)),
                ),
                GlassChip(
                  label: 'Games',
                  selected: _filters.type == 'game',
                  onTap: () => _updateFilters(_filters.copyWith(type: 'game', clearCategory: true)),
                ),
                const SizedBox(width: 2),
                GlassChip(
                  label: 'Free only',
                  icon: _filters.freeOnly ? Icons.check_rounded : null,
                  selected: _filters.freeOnly,
                  onTap: () => _updateFilters(_filters.copyWith(freeOnly: !_filters.freeOnly)),
                ),
              ],
            ),
          ),
        ),
        if (visibleCategories.isNotEmpty)
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.only(top: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: side),
                    child: Text(
                      'Categories',
                      style: AppText.sans(12, weight: FontWeight.w700, color: AppColors.textMuted),
                    ),
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    height: 42,
                    child: Stack(
                      children: [
                        SingleChildScrollView(
                          physics: appHorizontalScrollPhysics,
                          padding: EdgeInsets.fromLTRB(side, 0, side + 28, 0),
                          scrollDirection: Axis.horizontal,
                          child: Row(
                            children: [
                              for (final category in visibleCategories) ...[
                                GlassChip(
                                  label: category.name,
                                  selected: _filters.categorySlug == category.slug,
                                  onTap: () => _updateFilters(
                                    _filters.categorySlug == category.slug
                                        ? _filters.copyWith(clearCategory: true)
                                        : _filters.copyWith(categorySlug: category.slug),
                                  ),
                                ),
                                const SizedBox(width: 8),
                              ],
                            ],
                          ),
                        ),
                        Positioned(
                          top: 0,
                          bottom: 0,
                          right: 0,
                          width: side + 12,
                          child: IgnorePointer(
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                gradient: LinearGradient(
                                  begin: Alignment.centerLeft,
                                  end: Alignment.centerRight,
                                  colors: [AppColors.surface.withValues(alpha: 0), AppColors.surface],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.fromLTRB(side, 10, side, 0),
            child: SizedBox(
              height: 2,
              child: _searching
                  ? ClipRRect(
                      borderRadius: BorderRadius.circular(1),
                      child: const LinearProgressIndicator(
                        minHeight: 2,
                        backgroundColor: Colors.transparent,
                        color: AppColors.brand,
                      ),
                    )
                  : null,
            ),
          ),
        ),
        if (_loading)
          SliverPadding(
            padding: EdgeInsets.fromLTRB(side, 20, side, 0),
            sliver: SliverList.separated(
              itemCount: 6,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (_, __) => const Skeleton(height: 78, radius: 16),
            ),
          )
        else if (_results.isEmpty)
          SliverFillRemaining(
            hasScrollBody: false,
            child: EmptyState(
              title: trimmedQuery.isEmpty ? 'No apps to show yet' : 'No matches found',
              subtitle: trimmedQuery.isEmpty
                  ? 'Published releases will appear here.'
                  : 'Try a different name or clear a filter.',
              actionLabel: trimmedQuery.isEmpty ? null : 'Clear search',
              onAction: trimmedQuery.isEmpty ? null : _clear,
            ),
          )
        else ...[
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(side, 14, side, 0),
              child: Row(
                children: [
                  Text(
                    trimmedQuery.isEmpty ? 'All apps' : 'Results',
                    style: AppText.sans(13, weight: FontWeight.w700, color: AppColors.textPrimary),
                  ),
                  const Spacer(),
                  Text(
                    '${_results.length} ${_results.length == 1 ? 'item' : 'items'}',
                    style: AppText.caption(12, color: AppColors.textMuted),
                  ),
                ],
              ),
            ),
          ),
          SliverPadding(
            padding: EdgeInsets.fromLTRB(side, 12, side, 0),
            sliver: SliverGrid(
              gridDelegate: appGridDelegate(context),
              delegate: SliverChildBuilderDelegate(
                (context, index) {
                  final app = _results[index];
                  final heroTag = 'search-${app.id}';
                  return AppTile(
                    app: app,
                    heroTag: heroTag,
                    showCategory: true,
                    onTap: () => _open(app, heroTag: heroTag),
                  );
                },
                childCount: _results.length,
              ),
            ),
          ),
        ],
        SliverToBoxAdapter(child: SizedBox(height: pageBottomInset(context, base: 28))),
      ],
    );
  }
}
