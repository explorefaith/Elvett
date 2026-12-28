import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../data/models/models.dart';

/// Contextual badge shown on a discovery card. Every kind maps to a real
/// signal (editorial designation, section membership or listing metadata).
enum AppBadgeKind { trending, popular, newRelease, editorsPick, openSource, topRated, recentlyUpdated, version }

class AppBadgeInfo {
  const AppBadgeInfo({required this.kind, required this.label, required this.icon});

  final AppBadgeKind kind;
  final String label;
  final IconData icon;

  Color get foreground => switch (kind) {
        AppBadgeKind.trending || AppBadgeKind.newRelease => const Color(0xFF1B6FE8),
        AppBadgeKind.popular || AppBadgeKind.openSource => const Color(0xFF6A45E8),
        AppBadgeKind.editorsPick || AppBadgeKind.topRated => const Color(0xFF1F8A4C),
        AppBadgeKind.recentlyUpdated => const Color(0xFF0E7490),
        AppBadgeKind.version => const Color(0xFF5B6472),
      };

  Color get background => switch (kind) {
        AppBadgeKind.trending || AppBadgeKind.newRelease => const Color(0xFFE4F1FF),
        AppBadgeKind.popular || AppBadgeKind.openSource => const Color(0xFFEFE8FF),
        AppBadgeKind.editorsPick || AppBadgeKind.topRated => const Color(0xFFE1F6E8),
        AppBadgeKind.recentlyUpdated => const Color(0xFFE2F5F8),
        AppBadgeKind.version => const Color(0xFFEEF1F5),
      };
}

const _trending = AppBadgeInfo(kind: AppBadgeKind.trending, label: 'Trending', icon: Icons.trending_up_rounded);
const _popular = AppBadgeInfo(kind: AppBadgeKind.popular, label: 'Popular', icon: Icons.diamond_rounded);
const _newRelease = AppBadgeInfo(kind: AppBadgeKind.newRelease, label: 'New', icon: Icons.bolt_rounded);
const _editorsPick = AppBadgeInfo(kind: AppBadgeKind.editorsPick, label: "Editor's Pick", icon: Icons.verified_rounded);
const _openSource = AppBadgeInfo(kind: AppBadgeKind.openSource, label: 'Open Source', icon: Icons.code_rounded);
const _topRated = AppBadgeInfo(kind: AppBadgeKind.topRated, label: 'Top Rated', icon: Icons.workspace_premium_rounded);
const _recentlyUpdated = AppBadgeInfo(kind: AppBadgeKind.recentlyUpdated, label: 'Updated', icon: Icons.update_rounded);

/// Resolves the one contextual badge a listing actually qualifies for.
///
/// Section membership is an editorial designation from the Discover feed, so
/// it is only used when the caller supplies the section the card is shown in.
/// Otherwise the badge comes from listing metadata; when none applies, the
/// version number is shown, and if that is missing too the card has no badge.
AppBadgeInfo? resolveAppBadge(Application app, {String? section, DateTime? now}) {
  final reference = now ?? DateTime.now();
  bool within(DateTime? date, int days) {
    if (date == null) return false;
    return reference.difference(date.toLocal()).inDays <= days;
  }

  switch (section) {
    case 'editors_pick':
      return _editorsPick;
    case 'trending':
      return _trending;
    case 'popular':
    case 'most_downloaded':
      return _popular;
    case 'new':
      return _newRelease;
    case 'recently_updated':
      return _recentlyUpdated;
  }

  if (app.isEditorPick) return _editorsPick;
  if (_isOpenSource(app)) return _openSource;
  if (app.hasRatings && app.displayRating >= 4.5 && app.displayRatingCount >= 5) return _topRated;
  if (within(app.publishedAt ?? app.createdAt, 45)) return _newRelease;
  if (within(app.updatedDate, 45)) return _recentlyUpdated;

  final version = app.versionName.trim();
  if (version.isNotEmpty) {
    final label = version.toLowerCase().startsWith('v') ? version : 'v$version';
    return AppBadgeInfo(kind: AppBadgeKind.version, label: label, icon: Icons.sell_outlined);
  }
  return null;
}

bool _isOpenSource(Application app) {
  if ((app.githubRepoFullName ?? '').trim().isNotEmpty) return true;
  final haystack = [...app.tags, ...app.tagNames, ...app.features].join(' ').toLowerCase();
  return haystack.contains('open source') ||
      haystack.contains('open-source') ||
      haystack.contains('open_source') ||
      haystack.contains('foss');
}

/// Pastel pill for a resolved contextual badge.
class ContextBadge extends StatelessWidget {
  const ContextBadge({super.key, required this.info, this.fontSize = 11.5, this.dense = false});

  final AppBadgeInfo info;
  final double fontSize;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    final foreground = info.foreground;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: dense ? 6.5 : 8, vertical: dense ? 3 : 4),
      decoration: BoxDecoration(
        color: info.background,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: Colors.white.withValues(alpha: 0.7), width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(info.icon, size: fontSize + 1.5, color: foreground),
          const SizedBox(width: 3.5),
          Text(
            info.label,
            maxLines: 1,
            style: AppText.sans(fontSize, weight: FontWeight.w700, color: foreground, height: 1.15, letterSpacing: -0.1),
          ),
        ],
      ),
    );
  }
}

/// Soft translucent App/Game label aligned to the top-right of a card.
class AppTypeBadge extends StatelessWidget {
  const AppTypeBadge({super.key, required this.isGame, this.fontSize = 11.5});

  final bool isGame;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final foreground = isGame ? const Color(0xFFB25E2A) : AppColors.inkSoft;
    final background = isGame ? const Color(0xFFFFF1DF) : Colors.white.withValues(alpha: 0.72);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: fontSize * 0.85, vertical: fontSize * 0.42),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: Colors.white.withValues(alpha: 0.9), width: 1),
        boxShadow: const [
          BoxShadow(color: Color(0x0D000000), blurRadius: 6, offset: Offset(0, 2)),
        ],
      ),
      child: Text(
        isGame ? 'Game' : 'App',
        maxLines: 1,
        style: AppText.sans(fontSize, weight: FontWeight.w600, color: foreground, height: 1.15, letterSpacing: 0),
      ),
    );
  }
}
