import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import 'glass_button.dart';
import 'liquid_glass.dart';

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.title, this.subtitle, this.actionLabel, this.onAction});
  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          LiquidGlass(
            width: 72,
            height: 72,
            radius: AppRadius.xl,
            elevated: false,
            child: const Center(child: Icon(AppIcons.empty, size: 34, color: AppColors.textMuted)),
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(title, style: AppText.serif(18, weight: FontWeight.w600), textAlign: TextAlign.center),
          if (subtitle != null) ...[
            const SizedBox(height: AppSpacing.xs),
            Text(subtitle!, style: AppText.caption(13, color: AppColors.textMuted), textAlign: TextAlign.center),
          ],
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: AppSpacing.md),
            GlassButton(
              text: actionLabel!,
              style: GlassButtonStyle.secondary,
              width: 180,
              height: 44,
              onPressed: onAction,
            ),
          ],
        ],
      ),
    );
  }
}
