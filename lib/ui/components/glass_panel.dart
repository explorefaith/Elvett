import 'package:flutter/material.dart';

import '../../core/theme/app_spacing.dart';
import 'liquid_glass.dart';

/// A liquid-glass surface in the app's style.
class GlassPanel extends StatelessWidget {
  const GlassPanel({
    super.key,
    required this.child,
    this.padding,
    this.radius = AppRadius.lg,
    this.tone = LiquidGlassTone.light,
    this.elevated = true,
    this.width,
    this.height,
    this.minHeight,
    this.maxHeight,
    this.minWidth,
    this.maxWidth,
  });

  final Widget child;
  final EdgeInsetsGeometry? padding;
  final double radius;
  final LiquidGlassTone tone;
  final bool elevated;
  final double? width;
  final double? height;
  final double? minHeight;
  final double? maxHeight;
  final double? minWidth;
  final double? maxWidth;

  @override
  Widget build(BuildContext context) {
    return LiquidGlass(
      padding: padding ?? AppSpacing.cardPadding,
      radius: radius,
      tone: tone,
      elevated: elevated,
      width: width,
      height: height,
      minHeight: minHeight,
      maxHeight: maxHeight,
      minWidth: minWidth,
      maxWidth: maxWidth,
      child: child,
    );
  }
}
