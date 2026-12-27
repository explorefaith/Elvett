import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/responsive.dart';
import '../../data/models/models.dart';
import 'app_icon.dart';
import 'pressable.dart';
import 'sample_badge.dart';
import 'stars.dart';

/// Rating and download figures for a listing.
///
/// The numbers combine real activity with the listing's sample statistics; the
/// badge in the tiles says so whenever sample data is part of what is shown.
class AppStats extends StatelessWidget {
  const AppStats({super.key, required this.app, this.starSize = 12, this.showDownloads = true});

  final Application app;
  final double starSize;
  final bool showDownloads;

  @override
  Widget build(BuildContext context) {
    final rating = app.displayRating;
    return FittedBox(
      fit: BoxFit.scaleDown,
      alignment: Alignment.centerLeft,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Stars(rating: rating, size: starSize),
          const SizedBox(width: 4),
          Text(
            app.hasRatings ? rating.toStringAsFixed(1) : 'New',
            style: AppText.caption(10.5, color: AppColors.muted),
          ),
          if (showDownloads) ...[
            const SizedBox(width: 8),
            const Icon(Icons.download_rounded, size: 12, color: AppColors.muted),
            const SizedBox(width: 2),
            Text(formatCount(app.displayDownloads), style: AppText.caption(10.5, color: AppColors.muted)),
          ],
        ],
      ),
    );
  }
}

/// A square card for grids.
class AppTile extends StatelessWidget {
  const AppTile({super.key, required this.app, required this.onTap});

  final Application app;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.cream,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppColors.line, width: 1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                AppIcon(url: app.displayIcon, name: app.name, size: 52, radiusRatio: 0.26),
                const Spacer(),
                _TypePill(isGame: app.isGame),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              app.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.sans(14, weight: FontWeight.w700),
            ),
            const SizedBox(height: 2),
            Text(
              app.developerName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.caption(11, color: AppColors.muted),
            ),
            const Spacer(),
            AppStats(app: app),
            if (app.hasDemoStats) ...[
              const SizedBox(height: 5),
              const Align(
                alignment: Alignment.centerRight,
                child: SampleBadge(label: 'Sample figures', dense: true),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// A wide card for horizontal rows: icon on the left, name and figures on the right.
class WideAppTile extends StatelessWidget {
  const WideAppTile({super.key, required this.app, required this.onTap, this.width = 252});

  final Application app;
  final VoidCallback onTap;
  final double width;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: Container(
        width: width,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.cream,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppColors.line, width: 1),
        ),
        child: Row(
          children: [
            AppIcon(url: app.displayIcon, name: app.name, size: 56, radiusRatio: 0.26),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    app.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.sans(14, weight: FontWeight.w700),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    app.developerName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.caption(11, color: AppColors.muted),
                  ),
                  const SizedBox(height: 6),
                  AppStats(app: app),
                  if (app.hasDemoStats) ...[
                    const SizedBox(height: 5),
                    const SampleBadge(label: 'Sample figures', dense: true),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A ranked row, for lists where the position itself is the point.
class RankedAppTile extends StatelessWidget {
  const RankedAppTile({
    super.key,
    required this.app,
    required this.rank,
    required this.onTap,
    required this.metric,
  });

  final Application app;
  final int rank;
  final VoidCallback onTap;

  /// The figure the list is ranked by, already formatted ("1.2k downloads").
  final String Function(Application app) metric;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: AppColors.cream,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.line, width: 1),
        ),
        child: Row(
          children: [
            SizedBox(
              width: 26,
              child: Text(
                '$rank',
                textAlign: TextAlign.center,
                style: AppText.serif(20, weight: FontWeight.w600, color: AppColors.bronze),
              ),
            ),
            const SizedBox(width: 10),
            AppIcon(url: app.displayIcon, name: app.name, size: 46, radiusRatio: 0.26),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                app.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.sans(14, weight: FontWeight.w700),
              ),
            ),
            const SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(metric(app), style: AppText.sans(12.5, weight: FontWeight.w700)),
                const SizedBox(height: 2),
                AppStats(app: app, starSize: 11, showDownloads: false),
                if (app.hasDemoStats) ...[
                  const SizedBox(height: 4),
                  const SampleBadge(dense: true),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _TypePill extends StatelessWidget {
  const _TypePill({required this.isGame});

  final bool isGame;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: isGame ? AppColors.bronze.withValues(alpha: 0.12) : AppColors.ink.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        isGame ? 'Game' : 'App',
        style: AppText.label(9, color: isGame ? AppColors.bronze : AppColors.inkSoft),
      ),
    );
  }
}

/// Grid metrics for [AppTile] at any screen width: two columns on a phone, more
/// on wider screens, and a tile height that always fits the card's content.
SliverGridDelegateWithFixedCrossAxisCount appGridDelegate(BuildContext context) {
  final width = screenWidth(context);
  final scale = textScale(context).clamp(1.0, 1.4);
  final columns = width < 480 ? 2 : width < 700 ? 3 : width < 1000 ? 4 : 5;
  final page = math.min(width, 1180.0);
  final cell = (page - 40 - 12.0 * (columns - 1)) / columns;
  final height = (cell * 1.1).clamp(176.0 * scale, 236.0 * scale);
  return SliverGridDelegateWithFixedCrossAxisCount(
    crossAxisCount: columns,
    crossAxisSpacing: 12,
    mainAxisSpacing: 12,
    childAspectRatio: cell / height,
  );
}
