import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/responsive.dart';
import '../../data/models/models.dart';
import 'app_card_waves.dart';
import 'app_icon.dart';
import 'discovery_parts.dart';
import 'hover_lift.dart';
import 'pressable.dart';

/// Rating and download figures for a listing, using the values the model
/// exposes for the app.
class AppStats extends StatelessWidget {
  const AppStats({super.key, required this.app, this.fontSize = 12.5, this.showDownloads = true});

  final Application app;
  final double fontSize;
  final bool showDownloads;

  @override
  Widget build(BuildContext context) {
    final rating = app.displayRating;
    final textStyle = AppText.sans(fontSize, weight: FontWeight.w600, color: AppColors.neutral, height: 1.1);
    final iconSize = fontSize + 2.5;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.star_rounded, size: iconSize + 1, color: AppColors.star),
        const SizedBox(width: 3),
        Text(app.hasRatings ? rating.toStringAsFixed(1) : 'New', style: textStyle),
        if (showDownloads) ...[
          SizedBox(width: fontSize * 0.4),
          Container(
            width: 2.5,
            height: 2.5,
            decoration: BoxDecoration(shape: BoxShape.circle, color: AppColors.textFaint.withValues(alpha: 0.85)),
          ),
          SizedBox(width: fontSize * 0.4),
          Icon(AppIcons.downloadsSelected, size: iconSize, color: AppColors.textMuted),
          const SizedBox(width: 2.5),
          Text(formatCount(app.displayDownloads), style: textStyle),
        ],
      ],
    );
  }
}

/// A two-column discovery card matching the reference marketplace design.
///
/// Each card gets a soft app-tinted ambient surface, a rounded-square icon,
/// an App/Game pill, a two-line title, developer name, real rating/download
/// figures and a metadata-backed contextual badge. No figures or badges are
/// invented: everything comes from [app] or the [section] it is shown in.
class AppTile extends StatelessWidget {
  const AppTile({super.key, required this.app, required this.onTap, this.section, this.heroTag});

  final Application app;
  final VoidCallback onTap;

  /// Discover section the card is being shown in, when known. Used only to
  /// resolve a section-backed contextual badge.
  final String? section;

  /// Shared-element tag linking this card's icon to the listing page.
  final String? heroTag;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth.isFinite ? constraints.maxWidth : 170.0;
        final compact = width < 150;
        final wide = width >= 240;
        final padding = compact ? 12.0 : (wide ? 18.0 : 16.0);
        final iconSize = compact ? 50.0 : (wide ? 64.0 : 60.0);
        final titleSize = compact ? 16.0 : (wide ? 20.0 : 19.0);
        final devSize = compact ? 12.0 : (wide ? 14.5 : 14.0);
        final statsSize = compact ? 11.5 : (wide ? 13.5 : 13.0);
        final badgeSize = compact ? 11.0 : (wide ? 12.5 : 12.0);
        final categorySize = compact ? 11.0 : (wide ? 12.5 : 12.0);
        final badge = resolveAppBadge(app, section: section);

        return HoverLift(
          builder: (context, hovered) {
            final animate = !AppMotion.reduced(context);
            final badgeWidget = badge == null
                ? null
                : AnimatedSwitcher(
                    duration: animate ? AppMotion.fast : Duration.zero,
                    switchInCurve: AppMotion.ease,
                    switchOutCurve: AppMotion.ease,
                    transitionBuilder: (child, animation) => FadeTransition(
                      opacity: animation,
                      child: ScaleTransition(
                        scale: Tween<double>(begin: 0.94, end: 1).animate(animation),
                        child: child,
                      ),
                    ),
                    child: ContextBadge(
                      key: ValueKey('${badge.kind.name}-${badge.label}'),
                      info: badge,
                      fontSize: badgeSize,
                    ),
                  );
            return Pressable(
              onTap: onTap,
              hoverScale: 1.0,
              scaleDown: 0.975,
              child: AppCardSurface(
                seed: app.id,
                hint: '${app.name} ${app.categoryName} ${app.appType}',
                radius: AppRadius.xl,
                padding: EdgeInsets.all(padding),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        AnimatedScale(
                          scale: hovered && animate ? 1.05 : 1,
                          duration: animate ? const Duration(milliseconds: 220) : Duration.zero,
                          curve: AppMotion.ease,
                          child: AppIcon(
                            url: app.displayIcon,
                            name: app.name,
                            size: iconSize,
                            radiusRatio: 0.27,
                            heroTag: heroTag,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Align(
                            alignment: AlignmentDirectional.topEnd,
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: AlignmentDirectional.topEnd,
                              child: AppTypeBadge(isGame: app.isGame, fontSize: categorySize),
                            ),
                          ),
                        ),
                      ],
                    ),
                    SizedBox(height: compact ? 10 : 12),
                    Text(
                      app.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.sans(
                        titleSize,
                        weight: FontWeight.w600,
                        height: 1.22,
                        letterSpacing: -0.3,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      app.developerName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.sans(devSize, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.25),
                    ),
                    const Spacer(),
                    LayoutBuilder(
                      builder: (context, rowConstraints) {
                        return Row(
                          children: [
                            Expanded(
                              child: Align(
                                alignment: AlignmentDirectional.centerStart,
                                child: FittedBox(
                                  fit: BoxFit.scaleDown,
                                  alignment: AlignmentDirectional.centerStart,
                                  child: AppStats(app: app, fontSize: statsSize),
                                ),
                              ),
                            ),
                            if (badgeWidget != null) ...[
                              const SizedBox(width: 4),
                              ConstrainedBox(
                                constraints: BoxConstraints(maxWidth: rowConstraints.maxWidth * 0.52),
                                child: Align(
                                  alignment: AlignmentDirectional.centerEnd,
                                  child: FittedBox(
                                    fit: BoxFit.scaleDown,
                                    alignment: AlignmentDirectional.centerEnd,
                                    child: badgeWidget,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        );
                      },
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }
}

/// A wide card for horizontal discovery rows: icon on the left, name, figures
/// and the contextual badge on the right, on the same ambient surface.
class WideAppTile extends StatelessWidget {
  const WideAppTile({super.key, required this.app, required this.onTap, this.width = 272, this.section, this.heroTag});

  final Application app;
  final VoidCallback onTap;
  final double width;
  final String? section;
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
          scaleDown: 0.975,
          child: AppCardSurface(
            width: width,
            seed: app.id,
            hint: '${app.name} ${app.categoryName} ${app.appType}',
            radius: AppRadius.xl,
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                AnimatedScale(
                  scale: hovered && animate ? 1.05 : 1,
                  duration: animate ? const Duration(milliseconds: 220) : Duration.zero,
                  curve: AppMotion.ease,
                  child: AppIcon(url: app.displayIcon, name: app.name, size: 58, radiusRatio: 0.27, heroTag: heroTag),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              app.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppText.sans(15.5, weight: FontWeight.w600, height: 1.22, letterSpacing: -0.2),
                            ),
                          ),
                          const SizedBox(width: 6),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: AppTypeBadge(isGame: app.isGame, fontSize: 10.5),
                          ),
                        ],
                      ),
                      const SizedBox(height: 2),
                      Text(
                        app.developerName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.sans(12, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.25),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: Align(
                              alignment: AlignmentDirectional.centerStart,
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                alignment: AlignmentDirectional.centerStart,
                                child: AppStats(app: app, fontSize: 11.5),
                              ),
                            ),
                          ),
                          if (badge != null) ...[
                            const SizedBox(width: 4),
                            ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 92),
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                alignment: AlignmentDirectional.centerEnd,
                                child: ContextBadge(info: badge, fontSize: 10.5, dense: true),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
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

/// A ranked row for lists where the position itself is the point.
class RankedAppTile extends StatelessWidget {
  const RankedAppTile({
    super.key,
    required this.app,
    required this.rank,
    required this.onTap,
    required this.metric,
    this.section,
    this.heroTag,
  });

  final Application app;
  final int rank;
  final VoidCallback onTap;

  /// The figure the list is ranked by, already formatted ("1.2k downloads").
  final String Function(Application app) metric;

  final String? section;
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
            seed: app.id,
            hint: '${app.name} ${app.categoryName} ${app.appType}',
            radius: AppRadius.xl,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            child: Row(
              children: [
                SizedBox(
                  width: 24,
                  child: Text(
                    '$rank',
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    style: AppText.serif(20, weight: FontWeight.w600, color: AppColors.brand),
                  ),
                ),
                const SizedBox(width: 8),
                AnimatedScale(
                  scale: hovered && animate ? 1.05 : 1,
                  duration: animate ? const Duration(milliseconds: 220) : Duration.zero,
                  curve: AppMotion.ease,
                  child: AppIcon(url: app.displayIcon, name: app.name, size: 46, radiusRatio: 0.27, heroTag: heroTag),
                ),
                const SizedBox(width: 10),
                Expanded(
                  flex: 3,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        app.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.sans(14.5, weight: FontWeight.w600, height: 1.22),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        app.developerName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.sans(11.5, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.25),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Flexible(
                  flex: 2,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 150),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          metric(app),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.sans(12.5, weight: FontWeight.w700),
                        ),
                        const SizedBox(height: 2),
                        AppStats(app: app, fontSize: 11, showDownloads: false),
                        if (badge != null) ...[
                          const SizedBox(height: 4),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: AlignmentDirectional.centerEnd,
                            child: ContextBadge(info: badge, fontSize: 10, dense: true),
                          ),
                        ],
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

/// Grid metrics for [AppTile] at any screen width.
///
/// Phones and tablets show two columns, very small screens fall back to one,
/// and desktop widths grow to three or four columns. Card height adapts to the
/// cell width on phones and caps out on wider cards so proportions stay
/// balanced instead of turning into giant squares.
SliverGridDelegateWithFixedCrossAxisCount appGridDelegate(BuildContext context) {
  final width = screenWidth(context);
  final scale = textScale(context).clamp(1.0, 2.0);
  final columns = width < 300
      ? 1
      : width < 1024
          ? 2
          : width < 1360
              ? 3
              : 4;
  const gap = AppSpacing.md;
  final side = pageSideInset(context);
  final usable = width - side * 2 - gap * (columns - 1);
  final cell = math.max(80.0, usable / columns);
  final compact = cell < 150;
  final base = compact ? 184.0 : 204.0;
  final minHeight = base + 100.0 * (scale - 1.0);
  final cap = (compact ? 210.0 : 252.0) + 100.0 * (scale - 1.0);
  final height = math.max(minHeight, math.min(cell * 1.1, cap));
  return SliverGridDelegateWithFixedCrossAxisCount(
    crossAxisCount: columns,
    crossAxisSpacing: gap,
    mainAxisSpacing: gap,
    childAspectRatio: cell / height,
  );
}
