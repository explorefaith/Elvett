import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import 'liquid_glass.dart';
import 'pressable.dart';

class SectionHeader extends StatelessWidget {
  const SectionHeader({super.key, required this.title, this.subtitle, this.action, this.onAction});
  final String title;
  final String? subtitle;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.serif(22, weight: FontWeight.w600, color: AppColors.textPrimary),
                ),
                if (subtitle != null) ...[
                  const SizedBox(height: 2),
                  Text(
                    subtitle!,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.caption(12, color: AppColors.textMuted),
                  ),
                ],
              ],
            ),
          ),
          if (action != null) ...[
            const SizedBox(width: AppSpacing.xs),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 132),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerEnd,
                child: Pressable(
                  onTap: onAction,
                  child: LiquidGlass(
                    radius: 16,
                    tone: LiquidGlassTone.light,
                    elevated: false,
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                    child: Text(
                      action!,
                      maxLines: 1,
                      style: AppText.label(12, color: AppColors.textPrimary).copyWith(fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}


/// Height of a [SectionHeader] at the current text scale, used by pinned
/// section headers so the sticky area never clips or overlaps content.
double stickySectionHeaderExtent(BuildContext context, {bool hasSubtitle = true}) {
  final scale = MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.0);
  final titleHeight = 22 * scale * 1.08;
  final subtitleHeight = hasSubtitle ? 2 + 12 * scale * 1.3 : 0.0;
  final actionHeight = 12 * scale * 1.2 + 14;
  return math.max(titleHeight + subtitleHeight, actionHeight) + 12;
}

/// A pinned section heading that stays under the status bar while its
/// section scrolls past, picking up a soft shadow once it sticks.
class StickySectionHeaderDelegate extends SliverPersistentHeaderDelegate {
  const StickySectionHeaderDelegate({
    required this.title,
    this.subtitle,
    this.action,
    this.onAction,
    required this.side,
    required this.extent,
  });

  final String title;
  final String? subtitle;
  final String? action;
  final VoidCallback? onAction;
  final double side;
  final double extent;

  @override
  double get minExtent => extent;

  @override
  double get maxExtent => extent;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    final pinned = shrinkOffset > 0.5 || overlapsContent;
    final reduced = AppMotion.reduced(context);
    return AnimatedContainer(
      duration: reduced ? Duration.zero : const Duration(milliseconds: 180),
      curve: AppMotion.ease,
      decoration: BoxDecoration(
        color: AppColors.surface,
        boxShadow: pinned
            ? const [
                BoxShadow(color: AppColors.stickyShadow, blurRadius: 16, offset: Offset(0, 6), spreadRadius: -6),
              ]
            : const <BoxShadow>[],
      ),
      child: Padding(
        padding: EdgeInsets.fromLTRB(side, 0, side, 0),
        child: Align(
          alignment: AlignmentDirectional.bottomStart,
          child: AnimatedScale(
            scale: pinned && !reduced ? 0.985 : 1,
            alignment: Alignment.centerLeft,
            duration: reduced ? Duration.zero : const Duration(milliseconds: 220),
            curve: AppMotion.ease,
            child: SectionHeader(title: title, subtitle: subtitle, action: action, onAction: onAction),
          ),
        ),
      ),
    );
  }

  @override
  bool shouldRebuild(covariant StickySectionHeaderDelegate oldDelegate) =>
      oldDelegate.title != title ||
      oldDelegate.subtitle != subtitle ||
      oldDelegate.action != action ||
      oldDelegate.onAction != onAction ||
      oldDelegate.side != side ||
      oldDelegate.extent != extent;
}
