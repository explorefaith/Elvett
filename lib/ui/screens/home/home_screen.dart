import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/catalog_repository.dart';
import '../../components/app_icon.dart';
import '../../components/app_tile.dart';
import '../../components/empty_state.dart';
import '../../components/elvett_mark.dart';
import '../../components/glass_chip.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_sheet.dart';
import '../../components/section_header.dart';
import '../../components/skeleton.dart';
import '../../components/stars.dart';
import '../details/details_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final CatalogRepository _catalog = AppServices.instance.catalog;
  String? _type;
  bool _loading = true;
  List<Application> _featured = [];
  List<Application> _trending = [];
  List<Application> _all = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) setState(() => _loading = true);
    final featuredFuture = _catalog.fetchFeatured(type: _type, limit: 5);
    final trendingFuture = _catalog.fetchTrending(type: _type, limit: 12);
    final allFuture = _catalog.fetchAllApplications(type: _type, limit: 24);
    final featured = await featuredFuture;
    final trending = await trendingFuture;
    final all = await allFuture;
    if (!mounted) return;
    setState(() {
      _featured = featured;
      _trending = trending;
      _all = all;
      _loading = false;
    });
  }

  void _open(Application app) {
    Navigator.of(context).push(
      ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: app.id)),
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
    final crossAxisCount = _crossAxisCount(context);
    return RefreshIndicator(
      color: AppColors.ink,
      onRefresh: _load,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        slivers: [
          SliverToBoxAdapter(child: _buildHeader()),
          SliverToBoxAdapter(child: _buildTypeChips()),
          if (_loading)
            _buildSkeletonGrid(crossAxisCount)
          else if (_featured.isEmpty && _trending.isEmpty && _all.isEmpty)
            const SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                title: 'No apps published yet',
                subtitle: 'New releases will appear here as developers publish them.',
              ),
            )
          else ...[
            if (_featured.isNotEmpty) ...[
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20, 18, 20, 0),
                  child: SectionHeader(title: 'Featured', subtitle: 'Hand-picked releases this week'),
                ),
              ),
              SliverToBoxAdapter(child: _buildFeaturedRow()),
            ],
            if (_trending.isNotEmpty) ...[
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20, 22, 20, 0),
                  child: SectionHeader(title: 'Trending', subtitle: 'Most downloaded right now'),
                ),
              ),
              _buildGrid(_trending, crossAxisCount),
            ],
            if (_all.isNotEmpty) ...[
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20, 22, 20, 0),
                  child: SectionHeader(title: 'Recommended for you', subtitle: 'Quiet picks worth a look'),
                ),
              ),
              _buildGrid(_all, crossAxisCount),
            ],
          ],
          const SliverToBoxAdapter(child: SizedBox(height: 28)),
        ],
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

  Widget _buildTypeChips() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('A quiet marketplace for Android.', style: AppText.serif(26, weight: FontWeight.w500, height: 1.15)),
          const SizedBox(height: 12),
          Row(
            children: [
              GlassChip(label: 'All', selected: _type == null, onTap: () => _setType(null)),
              const SizedBox(width: 8),
              GlassChip(label: 'Apps', selected: _type == 'app', onTap: () => _setType('app')),
              const SizedBox(width: 8),
              GlassChip(label: 'Games', selected: _type == 'game', onTap: () => _setType('game')),
            ],
          ),
        ],
      ),
    );
  }

  void _setType(String? type) {
    if (_type == type) return;
    setState(() => _type = type);
    _load();
  }

  Widget _buildFeaturedRow() {
    return SizedBox(
      height: 204,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
        scrollDirection: Axis.horizontal,
        itemCount: _featured.length,
        separatorBuilder: (_, __) => const SizedBox(width: 14),
        itemBuilder: (context, index) => _FeaturedCard(app: _featured[index], onTap: () => _open(_featured[index])),
      ),
    );
  }

  Widget _buildGrid(List<Application> apps, int crossAxisCount) {
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
      sliver: SliverGrid(
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: crossAxisCount,
          crossAxisSpacing: 12,
          mainAxisSpacing: 12,
          childAspectRatio: 0.86,
        ),
        delegate: SliverChildBuilderDelegate(
          (context, index) => AppTile(app: apps[index], onTap: () => _open(apps[index])),
          childCount: apps.length,
        ),
      ),
    );
  }

  Widget _buildSkeletonGrid(int crossAxisCount) {
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
      sliver: SliverGrid(
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: crossAxisCount,
          crossAxisSpacing: 12,
          mainAxisSpacing: 12,
          childAspectRatio: 0.86,
        ),
        delegate: SliverChildBuilderDelegate(
          (context, index) => const Skeleton(height: 180, radius: 18),
          childCount: 6,
        ),
      ),
    );
  }

  int _crossAxisCount(BuildContext context) {
    final w = screenWidth(context);
    if (w < 560) return 2;
    if (w < 860) return 3;
    return 4;
  }
}

class _FeaturedCard extends StatelessWidget {
  const _FeaturedCard({required this.app, required this.onTap});

  final Application app;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 290,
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
                  colors: [Colors.transparent, Color(0xCCFFFFFF)],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Spacer(),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      AppIcon(url: app.displayIcon, name: app.name, size: 48),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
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
                            const SizedBox(height: 4),
                            Row(
                              children: [
                                Stars(rating: app.ratingAverage, size: 12),
                                const SizedBox(width: 4),
                                Text(
                                  app.ratingCount > 0 ? app.ratingAverage.toStringAsFixed(1) : 'New',
                                  style: AppText.caption(10, color: AppColors.muted),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
