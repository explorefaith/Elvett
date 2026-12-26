import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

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
    final theme = Theme.of(context);
    final color = theme.brightness == Brightness.light
        ? AppColors.faint
        : Color(0xFF4A4A4A);
    return AnimatedContainer(
      duration: const Duration(milliseconds: 800),
      curve: Curves.easeInOut,
      width: width,
      height: height ?? 12,
      decoration: BoxDecoration(
        color: color,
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
        Skeleton(width: 48, height: 48, radius: 24),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Skeleton(width: double.infinity, height: 16, radius: 6),
              const SizedBox(height: 6),
              if (titleLines > 1) ...[
                ...List.generate(titleLines, (_) => Skeleton(width: double.infinity, height: 12, radius: 6)),
              ] else ...[
                Skeleton(width: double.infinity, height: 16, radius: 6),
              ],
              if (subtitleLines > 1) ...[
                ...List.generate(subtitleLines, (_) => Skeleton(width: 160, height: 12, radius: 6)),
              ] else ...[
                Skeleton(width: 160, height: 12, radius: 6),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
