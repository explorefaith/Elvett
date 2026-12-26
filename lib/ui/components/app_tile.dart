import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/formatters.dart';
import '../../data/models/models.dart';
import 'app_icon.dart';
import 'pressable.dart';
import 'stars.dart';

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
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                  decoration: BoxDecoration(
                    color: app.isGame
                        ? AppColors.bronze.withValues(alpha: 0.12)
                        : AppColors.ink.withValues(alpha: 0.06),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    app.isGame ? 'Game' : 'App',
                    style: AppText.label(9, color: app.isGame ? AppColors.bronze : AppColors.inkSoft),
                  ),
                ),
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
            Row(
              children: [
                Stars(rating: app.ratingAverage, size: 12),
                const SizedBox(width: 4),
                Text(
                  app.ratingCount > 0 ? app.ratingAverage.toStringAsFixed(1) : 'New',
                  style: AppText.caption(10, color: AppColors.muted),
                ),
                const Spacer(),
                const Icon(Icons.download_rounded, size: 12, color: AppColors.muted),
                const SizedBox(width: 2),
                Text(formatCount(app.downloadCount), style: AppText.caption(10, color: AppColors.muted)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
