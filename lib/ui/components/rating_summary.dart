import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import 'stars.dart';

class RatingSummary extends StatelessWidget {
  const RatingSummary({
    super.key,
    required this.average,
    required this.count,
  });

  final double average;
  final int count;

  @override
  Widget build(BuildContext context) {
    return FittedBox(
      fit: BoxFit.scaleDown,
      alignment: AlignmentDirectional.centerStart,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Stars(rating: average, size: 16, count: 5),
          const SizedBox(width: 6),
          Text('${average.toStringAsFixed(1)} ($count)', style: AppText.sans(12, color: AppColors.textPrimary)),
        ],
      ),
    );
  }
}
