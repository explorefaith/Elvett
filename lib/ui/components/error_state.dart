import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import 'glass_button.dart';
import 'liquid_glass.dart';

class ErrorState extends StatelessWidget {
  const ErrorState({
    super.key,
    required this.message,
    this.retry,
    this.title = 'Something went wrong',
  });

  final String title;
  final String message;
  final VoidCallback? retry;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const LiquidGlass(
            width: 72,
            height: 72,
            radius: AppRadius.xl,
            elevated: false,
            child: Center(child: Icon(AppIcons.error, size: 34, color: AppColors.danger)),
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(title, style: AppText.serif(18, weight: FontWeight.w600), textAlign: TextAlign.center),
          const SizedBox(height: AppSpacing.xs),
          Text(message, style: AppText.caption(13, color: AppColors.textMuted), textAlign: TextAlign.center),
          if (retry != null) ...[
            const SizedBox(height: AppSpacing.md),
            GlassButton(
              text: 'Retry',
              style: GlassButtonStyle.secondary,
              width: 160,
              height: 44,
              onPressed: retry,
            ),
          ],
        ],
      ),
    );
  }
}
