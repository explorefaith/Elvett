import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

class Stars extends StatelessWidget {
  const Stars({
    super.key,
    required this.rating,
    this.size = 20,
    this.count = 5,
    this.half = true,
  });

  final double rating;
  final double size;
  final int count;
  final bool half;

  @override
  Widget build(BuildContext context) {
    final filled = rating.floor();
    final showHalf = half && rating - filled > 0.05 && filled < count;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: List.generate(count, (i) {
        if (i < filled) {
          return Icon(Icons.star_rounded, size: size, color: AppColors.bronze);
        }
        if (showHalf && i == filled) {
          return Icon(Icons.star_half_rounded, size: size, color: AppColors.bronze);
        }
        return Icon(Icons.star_outline_rounded, size: size, color: const Color(0xFFE1D8D4));
      }),
    );
  }
}
