import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import 'liquid_glass.dart';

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
    return LiquidGlass(
      radius: 10,
      tone: LiquidGlassTone.light,
      elevated: false,
      padding: EdgeInsets.symmetric(horizontal: dense ? 6 : 8, vertical: dense ? 2 : 3),
      child: Text(
        label,
        style: AppText.label(dense ? 8.5 : 9.5, color: AppColors.textMuted).copyWith(letterSpacing: 0.3),
      ),
    );
  }
}
