import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

class GlassPanel extends StatelessWidget {
  const GlassPanel({
    super.key,
    required this.child,
    this.color = AppColors.glassFill,
    this.borderColor = AppColors.glassRim,
    this.borderWidth = 1.0,
    this.blur = true,
    this.clipBehavior = Clip.antiAlias,
    this.padding,
    this.minHeight,
    this.maxHeight,
    this.minWidth,
    this.maxWidth,
    this.elevation = 0,
    this.radius = 20,
  });

  final Widget child;
  final Color color;
  final Color borderColor;
  final double borderWidth;
  final bool blur;
  final Clip clipBehavior;
  final EdgeInsets? padding;
  final double? minHeight;
  final double? maxHeight;
  final double? minWidth;
  final double? maxWidth;
  final double elevation;
  final double radius;

  @override
  Widget build(BuildContext context) {
    Widget content = Container(
      padding: padding ?? const EdgeInsets.all(16),
      constraints: BoxConstraints(
        minHeight: minHeight ?? 0,
        maxHeight: maxHeight ?? double.infinity,
        minWidth: minWidth ?? 0,
        maxWidth: maxWidth ?? double.infinity,
      ),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: borderColor, width: borderWidth),
        boxShadow: elevation > 0
            ? [
                BoxShadow(
                  color: AppColors.shadowStrong,
                  blurRadius: elevation * 6,
                  spreadRadius: elevation * 2,
                  offset: Offset(0, elevation * 2),
                ),
              ]
            : null,
      ),
      child: child,
    );

    if (blur) {
      content = BackdropFilter(
        filter: ui.ImageFilter.blur(sigmaX: 18, sigmaY: 18),
        child: content,
      );
    }

    return ClipRRect(
      clipBehavior: clipBehavior,
      borderRadius: BorderRadius.circular(radius),
      child: content,
    );
  }
}
