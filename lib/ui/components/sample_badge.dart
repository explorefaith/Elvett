import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';

/// Marks figures and reviews that are sample data.
///
/// Seeded statistics and sample reviews exist so a listing looks complete while
/// the marketplace is young. They are kept apart from real activity in the
/// database, and this label keeps them apart on screen as well.
class SampleBadge extends StatelessWidget {
  const SampleBadge({super.key, this.label = 'Sample', this.dense = false});

  final String label;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: dense ? 6 : 8, vertical: dense ? 2 : 3),
      decoration: BoxDecoration(
        color: AppColors.cream.withValues(alpha: 0.72),
        borderRadius: BorderRadius.circular(9),
        border: Border.all(color: AppColors.faint.withValues(alpha: 0.55)),
      ),
      child: Text(
        label,
        style: AppText.label(dense ? 8.5 : 9.5, color: AppColors.muted).copyWith(letterSpacing: 0.3),
      ),
    );
  }
}
