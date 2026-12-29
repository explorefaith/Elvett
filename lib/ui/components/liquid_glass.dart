import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// The visual finish used for cards, buttons and controls across MeowPack.
///
/// On the pure white base the glass reads through a cool mist gradient, a
/// specular rim, a soft top-left highlight and a layered shadow instead of a
/// live backdrop blur, which keeps scrolling smooth while still giving every
/// surface depth.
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
    final palette = _paletteFor(tone, tint);
    final borderRadius = BorderRadius.circular(radius);

    Widget surface = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: borderRadius,
        boxShadow: elevated ? palette.shadow : null,
      ),
      child: ClipRRect(
        borderRadius: borderRadius,
        clipBehavior: clipBehavior,
        child: CustomPaint(
          foregroundPainter: _GlassRimPainter(radius: radius, colors: palette.rim, borderColor: palette.border),
          child: Stack(
            fit: StackFit.passthrough,
            children: [
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: palette.fill,
                      stops: const [0, 0.55, 1],
                    ),
                  ),
                ),
              ),
              // Cool liquid caustic gathering in the lower-right corner.
              Positioned.fill(
                child: IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: RadialGradient(
                        center: const Alignment(0.85, 0.95),
                        radius: 1.35,
                        colors: palette.caustic,
                        stops: const [0, 0.55, 1],
                      ),
                    ),
                  ),
                ),
              ),
              // Specular highlight falling across the top-left edge.
              Positioned.fill(
                child: IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: RadialGradient(
                        center: const Alignment(-0.8, -1.05),
                        radius: 1.1,
                        colors: palette.sheen,
                        stops: const [0, 0.45, 1],
                      ),
                    ),
                  ),
                ),
              ),
              Padding(padding: padding ?? EdgeInsets.zero, child: child),
            ],
          ),
        ),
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

  _GlassPalette _paletteFor(LiquidGlassTone tone, Color? tint) {
    switch (tone) {
      case LiquidGlassTone.strong:
        return const _GlassPalette(
          fill: [Color(0xFFFFFFFF), Color(0xFEFFFFFF), Color(0xF7F2F6FC)],
          sheen: [Color(0xD9FFFFFF), Color(0x4DFFFFFF), Color(0x00FFFFFF)],
          caustic: [Color(0x66DDE7F5), Color(0x1ADDE7F5), Color(0x00FFFFFF)],
          rim: [Color(0xFFFFFFFF), Color(0xB3FFFFFF), Color(0x33141414)],
          shadow: [
            BoxShadow(color: Color(0x14141414), blurRadius: 22, offset: Offset(0, 10), spreadRadius: -8),
            BoxShadow(color: Color(0x0A000000), blurRadius: 4, offset: Offset(0, 1)),
          ],
          border: Color(0x17141414),
        );
      case LiquidGlassTone.dark:
        return const _GlassPalette(
          fill: [Color(0xF23A3D45), Color(0xF225272D), Color(0xF2121315)],
          sheen: [Color(0x33FFFFFF), Color(0x0FFFFFFF), Color(0x00000000)],
          caustic: [Color(0x1AFFFFFF), Color(0x0AFFFFFF), Color(0x00FFFFFF)],
          rim: [Color(0xB3FFFFFF), Color(0x3DFFFFFF), Color(0x66000000)],
          shadow: [
            BoxShadow(color: Color(0x24000000), blurRadius: 18, offset: Offset(0, 8), spreadRadius: -2),
            BoxShadow(color: Color(0x14000000), blurRadius: 3, offset: Offset(0, 1)),
          ],
          border: Color(0x33FFFFFF),
        );
      case LiquidGlassTone.tinted:
        final base = tint ?? AppColors.ink;
        final top = Color.lerp(base, AppColors.white, 0.24)!;
        final bottom = Color.lerp(base, AppColors.ink, 0.28)!;
        return _GlassPalette(
          fill: [top.withValues(alpha: 0.94), base.withValues(alpha: 0.94), bottom.withValues(alpha: 0.96)],
          sheen: [Color.lerp(base, AppColors.white, 0.5)!.withValues(alpha: 0.28), const Color(0x0FFFFFFF), const Color(0x00000000)],
          caustic: const [Color(0x1AFFFFFF), Color(0x0AFFFFFF), Color(0x00FFFFFF)],
          rim: [Color(0xCCFFFFFF), Color(0x4DFFFFFF), Color(0x59000000)],
          shadow: const [
            BoxShadow(color: Color(0x24000000), blurRadius: 18, offset: Offset(0, 8), spreadRadius: -2),
            BoxShadow(color: Color(0x14000000), blurRadius: 3, offset: Offset(0, 1)),
          ],
          border: Color(0x33FFFFFF),
        );
      case LiquidGlassTone.light:
        return const _GlassPalette(
          fill: [Color(0xFCFFFFFF), Color(0xF2FFFFFF), Color(0xE6EEF3FA)],
          sheen: [Color(0xCCFFFFFF), Color(0x40FFFFFF), Color(0x00FFFFFF)],
          caustic: [Color(0x59DCE6F5), Color(0x14DCE6F5), Color(0x00FFFFFF)],
          rim: [Color(0xFFFFFFFF), Color(0x99FFFFFF), Color(0x2E141414)],
          shadow: [
            BoxShadow(color: Color(0x11141414), blurRadius: 18, offset: Offset(0, 8), spreadRadius: -8),
            BoxShadow(color: Color(0x0A000000), blurRadius: 4, offset: Offset(0, 1)),
          ],
          border: Color(0x17141414),
        );
    }
  }
}

class _GlassPalette {
  const _GlassPalette({
    required this.fill,
    required this.sheen,
    required this.caustic,
    required this.rim,
    required this.shadow,
    required this.border,
  });

  final List<Color> fill;
  final List<Color> sheen;
  final List<Color> caustic;
  final List<Color> rim;
  final List<BoxShadow> shadow;

  /// Hairline outline that keeps light glass surfaces legible on white.
  final Color border;
}

class _GlassRimPainter extends CustomPainter {
  const _GlassRimPainter({required this.radius, required this.colors, required this.borderColor});

  final double radius;
  final List<Color> colors;
  final Color borderColor;

  @override
  void paint(Canvas canvas, Size size) {
    const strokeWidth = 1.25;
    final rect = Offset.zero & size;
    final r = math.max(0.0, math.min(radius, math.min(size.width, size.height) / 2) - strokeWidth / 2);
    final rrect = RRect.fromRectAndRadius(rect.deflate(strokeWidth / 2), Radius.circular(r));
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..shader = LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: colors,
        stops: const [0, 0.42, 1],
      ).createShader(rect);
    canvas.drawRRect(rrect, paint);
    final borderPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..color = borderColor;
    canvas.drawRRect(
      RRect.fromRectAndRadius(rect.deflate(0.5), Radius.circular(math.max(0.0, r - 0.125))),
      borderPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _GlassRimPainter oldDelegate) =>
      oldDelegate.radius != radius ||
      oldDelegate.borderColor != borderColor ||
      !listEquals(oldDelegate.colors, colors);
}
