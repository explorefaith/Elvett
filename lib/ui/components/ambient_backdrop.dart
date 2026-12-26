import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

class AmbientBackdrop extends StatelessWidget {
  const AmbientBackdrop({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        const ColoredBox(color: AppColors.white),
        Positioned(
          top: -120,
          left: -80,
          child: _Orb(size: 260, color: AppColors.bronze.withValues(alpha: 0.05)),
        ),
        Positioned(
          top: 120,
          right: -100,
          child: _Orb(size: 240, color: AppColors.ink.withValues(alpha: 0.035)),
        ),
        Positioned(
          bottom: -140,
          left: 40,
          child: _Orb(size: 300, color: AppColors.bronze.withValues(alpha: 0.04)),
        ),
        child,
      ],
    );
  }
}

class _Orb extends StatelessWidget {
  const _Orb({required this.size, required this.color});
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return ImageFiltered(
      imageFilter: ui.ImageFilter.blur(sigmaX: 46, sigmaY: 46),
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: RadialGradient(colors: [color, color.withValues(alpha: 0)]),
        ),
      ),
    );
  }
}
