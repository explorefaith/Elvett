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
      padding: EdgeInsets.symmetric(horizontal: dense ? 7 : 9, vertical: dense ? 3 : 4),
      decoration: BoxDecoration(
        color: AppColors.brandSurface,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.brand.withValues(alpha: 0.16)),
      ),
      child: Text(
        label,
        style: AppText.label(dense ? 9 : 10, color: AppColors.brand).copyWith(letterSpacing: 0.25),
      ),
    );
  }
}
