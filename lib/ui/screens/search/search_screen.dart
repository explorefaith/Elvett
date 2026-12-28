import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_text.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../components/app_tile.dart';
import '../../components/elvett_mark.dart';
import '../../components/empty_state.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_field.dart';
import '../../components/glass_icon_button.dart';
import '../../components/skeleton.dart';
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
    if (mounted) setState(() => _loading = true);
    final results = await _catalog.searchApplications(
      value,
      filters: _filters.copyWith(type: _filters.type),
      limit: 30,
    );
    if (!mounted || requestId != _requestId) return;
    setState(() {
      _results = results;
      _loading = false;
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

  void _open(Application app) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: app.id)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final visibleCategories = _categories
        .where((c) => _filters.type == null || c.appType == _filters.type)
        .toList();
    final chipHeight = 16 + MediaQuery.textScalerOf(context).scale(30);

    return CustomScrollView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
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
                  Text('Find your next app.', style: AppText.serif(26, weight: FontWeight.w500)),
                  const SizedBox(height: 14),
                  GlassTextField(
                    label: 'Search apps and games',
                    hint: 'App name, developer or category',
                    controller: _controller,
                    focusNode: _focusNode,
                    isSearchField: true,
                    textInputAction: TextInputAction.search,
                    onChanged: _onChanged,
                    onSubmitted: _submit,
                    prefixIcon: const Icon(Icons.search_rounded),
                    suffixIcon: _query.isEmpty
                        ? null
                        : GlassIconButton(
                            icon: Icons.close_rounded,
                            size: 30,
                            tooltip: 'Clear search',
                            onPressed: _clear,
                          ),
                  ),
                ],
              ),
            ),
          ),
        ),
        SliverToBoxAdapter(
          child: SizedBox(
            height: chipHeight,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
              scrollDirection: Axis.horizontal,
              itemCount: visibleCategories.length + 4,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (context, index) {
                switch (index) {
                  case 0:
                    return GlassChip(
                      label: 'All',
                      selected: _filters.type == null,
                      onTap: () => _updateFilters(_filters.copyWith(clearType: true)),
                    );
                  case 1:
                    return GlassChip(
                      label: 'Apps',
                      selected: _filters.type == 'app',
                      onTap: () => _updateFilters(_filters.copyWith(type: 'app', clearCategory: true)),
                    );
                  case 2:
                    return GlassChip(
                      label: 'Games',
                      selected: _filters.type == 'game',
                      onTap: () => _updateFilters(_filters.copyWith(type: 'game', clearCategory: true)),
                    );
                  case 3:
                    return GlassChip(
                      label: 'Free only',
                      selected: _filters.freeOnly,
                      onTap: () => _updateFilters(_filters.copyWith(freeOnly: !_filters.freeOnly)),
                    );
                  default:
                    final category = visibleCategories[index - 4];
                    return GlassChip(
                      label: category.appCount > 0 ? '${category.name} · ${category.appCount}' : category.name,
                      selected: _filters.categorySlug == category.slug,
                      onTap: () => _updateFilters(
                        _filters.categorySlug == category.slug
                            ? _filters.copyWith(clearCategory: true)
                            : _filters.copyWith(categorySlug: category.slug),
                      ),
                    );
                }
              },
            ),
          ),
        ),
        if (_loading)
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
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
              title: _query.trim().isEmpty ? 'No apps to show yet' : 'No matches found',
              subtitle: _query.trim().isEmpty
                  ? 'Published releases will appear here.'
                  : 'Try a different name or clear a filter.',
              actionLabel: _query.trim().isEmpty ? null : 'Clear search',
              onAction: _query.trim().isEmpty ? null : _clear,
            ),
          )
        else
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
            sliver: SliverGrid(
              gridDelegate: appGridDelegate(context),
              delegate: SliverChildBuilderDelegate(
                (context, index) => AppTile(
                  app: _results[index],
                  onTap: () => _open(_results[index]),
                ),
                childCount: _results.length,
              ),
            ),
          ),
        const SliverToBoxAdapter(child: SizedBox(height: 28)),
      ],
    );
  }

}
