import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';

/// The MeowPack cat-panda mascot, used for the app icon, splash and headers.
class MeowPackMark extends StatelessWidget {
  const MeowPackMark({super.key, this.size = 32, this.color, this.accent});

  final double size;
  final Color? color;
  final Color? accent;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'MeowPack',
      image: true,
      child: Image.asset(
        'assets/brand/meowpack-mark.png',
        width: size,
        height: size,
        fit: BoxFit.contain,
      ),
    );
  }
}

class MeowPackWordmark extends StatelessWidget {
  const MeowPackWordmark({super.key, this.size = 16, this.color});
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        MeowPackMark(size: size * 1.85),
        SizedBox(width: size * 0.42),
        Flexible(
          child: Text(
            'MeowPack',
            maxLines: 1,
            softWrap: false,
            overflow: TextOverflow.fade,
            style: AppText.serif(size, weight: FontWeight.w600, color: color ?? AppColors.textPrimary, letterSpacing: -0.4),
          ),
        ),
      ],
    );
  }
}
