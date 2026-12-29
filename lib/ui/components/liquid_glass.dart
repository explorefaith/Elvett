import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// The surface finish used for cards, buttons and controls across MeowPack.
///
/// Deliberately light on the GPU: one solid fill, one hairline border and a
/// single soft shadow. No backdrop blur, shader or gradient stack means lists
/// full of these surfaces stay smooth on mid-range phones.
enum LiquidGlassTone { light, strong, dark, tinted }

class LiquidGlass extends StatelessWidget {
  const LiquidGlass({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.radius = 20,
    this.tone = LiquidGlassTone.light,
    this.tint,
    this.width,
    this.height,
    this.minHeight,
    this.maxHeight,
    this.minWidth,
    this.maxWidth,
    this.elevated = true,
    this.clipBehavior = Clip.antiAlias,
  });

  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final double radius;
  final LiquidGlassTone tone;
  final Color? tint;
  final double? width;
  final double? height;
  final double? minHeight;
  final double? maxHeight;
  final double? minWidth;
  final double? maxWidth;
  final bool elevated;
  final Clip clipBehavior;

  @override
  Widget build(BuildContext context) {
    final borderRadius = BorderRadius.circular(radius);
    final fill = switch (tone) {
      LiquidGlassTone.strong => AppColors.white,
      LiquidGlassTone.dark => const Color(0xFF2B2D33),
      LiquidGlassTone.tinted => (tint ?? AppColors.ink).withValues(alpha: 0.94),
      LiquidGlassTone.light => AppColors.white,
    };
    final borderColor = tone == LiquidGlassTone.dark || tone == LiquidGlassTone.tinted
        ? const Color(0x33FFFFFF)
        : AppColors.border;

    Widget surface = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: borderRadius,
        boxShadow: elevated
            ? const [
                BoxShadow(color: AppColors.shadowSoft, blurRadius: 10, offset: Offset(0, 3), spreadRadius: -4),
              ]
            : null,
      ),
      child: Material(
        color: fill,
        shape: RoundedRectangleBorder(
          borderRadius: borderRadius,
          side: BorderSide(color: borderColor, width: 1),
        ),
        clipBehavior: clipBehavior,
        child: Padding(padding: padding ?? EdgeInsets.zero, child: child),
      ),
    );

    if (minWidth != null || maxWidth != null || minHeight != null || maxHeight != null) {
      surface = ConstrainedBox(
        constraints: BoxConstraints(
          minWidth: minWidth ?? 0,
          maxWidth: maxWidth ?? double.infinity,
          minHeight: minHeight ?? 0,
          maxHeight: maxHeight ?? double.infinity,
        ),
        child: surface,
      );
    }
    if (width != null || height != null) {
      surface = SizedBox(width: width, height: height, child: surface);
    }
    if (margin != null) {
      surface = Padding(padding: margin!, child: surface);
    }
    return surface;
  }
}
