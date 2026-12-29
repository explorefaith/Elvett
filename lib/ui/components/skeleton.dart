import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// A lightweight static shimmer placeholder. No animation controller is
/// created, so the loading grid never competes with image downloads for
/// frames on low-end devices.
class Skeleton extends StatelessWidget {
  const Skeleton({
    super.key,
    this.width,
    this.height,
    this.radius = 12,
    this.lineCount = 1,
  });

  final double? width;
  final double? height;
  final double radius;
  final int lineCount;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height ?? 12,
      decoration: BoxDecoration(
        color: AppColors.skeletonBase,
        borderRadius: BorderRadius.circular(radius),
      ),
    );
  }
}

class SkeletonListItem extends StatelessWidget {
  const SkeletonListItem({
    super.key,
    this.height = 72,
    this.hasAvatar = false,
    this.titleLines = 1,
    this.subtitleLines = 1,
  });

  final double height;
  final bool hasAvatar;
  final int titleLines;
  final int subtitleLines;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const Skeleton(width: 48, height: 48, radius: 24),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Skeleton(width: double.infinity, height: 16, radius: 6),
              const SizedBox(height: 6),
              if (titleLines > 1) ...[
                for (var i = 0; i < titleLines; i++) const Skeleton(width: double.infinity, height: 12, radius: 6),
              ] else ...[
                const Skeleton(width: double.infinity, height: 16, radius: 6),
              ],
              if (subtitleLines > 1) ...[
                for (var i = 0; i < subtitleLines; i++) const Skeleton(width: 160, height: 12, radius: 6),
              ] else ...[
                const Skeleton(width: 160, height: 12, radius: 6),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
