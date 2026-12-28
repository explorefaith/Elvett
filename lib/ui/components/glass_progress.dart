import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';

/// Progress bar that eases to new values instead of jumping.
class GlassProgressBar extends StatelessWidget {
  const GlassProgressBar({super.key, this.value, this.height = 6});

  /// Progress from 0 to 1, or null for an indeterminate bar.
  final double? value;
  final double height;

  @override
  Widget build(BuildContext context) {
    final reduced = AppMotion.reduced(context);
    final borderRadius = BorderRadius.circular(height / 2);
    if (value == null) {
      return ClipRRect(
        borderRadius: borderRadius,
        child: LinearProgressIndicator(
          minHeight: height,
          backgroundColor: AppColors.border,
          color: AppColors.textPrimary,
        ),
      );
    }
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: value!.clamp(0.0, 1.0)),
      duration: reduced ? Duration.zero : const Duration(milliseconds: 280),
      curve: AppMotion.easeSoft,
      builder: (context, animated, _) => ClipRRect(
        borderRadius: borderRadius,
        child: LinearProgressIndicator(
          value: animated,
          minHeight: height,
          backgroundColor: AppColors.border,
          color: AppColors.textPrimary,
        ),
      ),
    );
  }
}
