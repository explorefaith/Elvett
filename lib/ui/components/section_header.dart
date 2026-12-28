import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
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
                Text(title, style: AppText.serif(22, weight: FontWeight.w600, color: AppColors.ink)),
                if (subtitle != null) ...[
                  const SizedBox(height: 2),
                  Text(subtitle!, style: AppText.caption(12, color: AppColors.muted)),
                ],
              ],
            ),
          ),
          if (action != null) ...[
            const SizedBox(width: 10),
            Pressable(
              onTap: onAction,
              child: LiquidGlass(
                radius: 16,
                tone: LiquidGlassTone.light,
                elevated: false,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                child: Text(
                  action!,
                  maxLines: 1,
                  style: AppText.label(12, color: AppColors.ink).copyWith(fontWeight: FontWeight.w600),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
