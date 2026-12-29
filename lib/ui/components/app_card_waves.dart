import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// Quiet white surface for a discovery card with a faint neutral wave.
///
/// The painter uses plain solid fills (no shaders) and is cheap enough to sit
/// inside scrolling grids; cards are isolated in their own repaint layer.
class AppCardWaves extends StatelessWidget {
  const AppCardWaves({super.key, required this.seed, this.hint = '', this.intensity = 1});

  final String seed;
  final String hint;
  final double intensity;

  @override
  Widget build(BuildContext context) {
    final hash = _stableHash(seed);
    final variant = (hash ~/ 7) % _variants.length;
    return ExcludeSemantics(
      child: CustomPaint(
        painter: _PaperPainter(variant: variant, intensity: intensity),
        child: const SizedBox.expand(),
      ),
    );
  }
}

/// A discovery card surface with a white background, a subtle wave, a
/// hairline border and one soft shadow. The artwork always sits behind [child].
class AppCardSurface extends StatelessWidget {
  const AppCardSurface({
    super.key,
    required this.seed,
    required this.child,
    this.hint = '',
    this.radius = 24,
    this.padding = EdgeInsets.zero,
    this.width,
    this.height,
    this.intensity = 1,
  });

  final String seed;
  final String hint;
  final double radius;
  final EdgeInsetsGeometry padding;
  final double? width;
  final double? height;
  final double intensity;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final borderRadius = BorderRadius.circular(radius);
    return RepaintBoundary(
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          color: AppColors.white,
          borderRadius: borderRadius,
          border: Border.all(color: AppColors.border, width: 1),
          boxShadow: const [
            BoxShadow(color: AppColors.shadowSoft, blurRadius: 8, offset: Offset(0, 3), spreadRadius: -4),
          ],
        ),
        child: ClipRRect(
          borderRadius: borderRadius,
          child: Stack(
            fit: StackFit.passthrough,
            children: [
              Positioned.fill(
                child: IgnorePointer(
                  child: AppCardWaves(seed: seed, hint: hint, intensity: intensity),
                ),
              ),
              Padding(padding: padding, child: child),
            ],
          ),
        ),
      ),
    );
  }
}

int _stableHash(String value) {
  var hash = 2166136261;
  for (final unit in value.codeUnits) {
    hash ^= unit;
    hash = (hash * 16777619) & 0x7fffffff;
  }
  return hash;
}

class _WaveShape {
  const _WaveShape({
    required this.topStart,
    required this.topC1,
    required this.topC2,
    required this.topEnd,
    required this.bottomStart,
    required this.bottomC1,
    required this.bottomC2,
    required this.bottomEnd,
  });

  final double topStart;
  final double topC1;
  final double topC2;
  final double topEnd;
  final double bottomStart;
  final double bottomC1;
  final double bottomC2;
  final double bottomEnd;
}

const _variants = [
  _WaveShape(topStart: 0.34, topC1: 0.58, topC2: 0.80, topEnd: 0.42, bottomStart: 0.44, bottomC1: 0.54, bottomC2: 0.74, bottomEnd: 0.30),
  _WaveShape(topStart: 0.24, topC1: 0.50, topC2: 0.74, topEnd: 0.50, bottomStart: 0.50, bottomC1: 0.60, bottomC2: 0.80, bottomEnd: 0.24),
  _WaveShape(topStart: 0.42, topC1: 0.66, topC2: 0.86, topEnd: 0.36, bottomStart: 0.38, bottomC1: 0.48, bottomC2: 0.68, bottomEnd: 0.36),
  _WaveShape(topStart: 0.28, topC1: 0.54, topC2: 0.70, topEnd: 0.46, bottomStart: 0.46, bottomC1: 0.58, bottomC2: 0.78, bottomEnd: 0.26),
];

class _PaperPainter extends CustomPainter {
  const _PaperPainter({required this.variant, required this.intensity});

  final int variant;
  final double intensity;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty || intensity <= 0) return;
    final shape = _variants[variant % _variants.length];
    final w = size.width;
    final h = size.height;

    final paint = Paint()..style = PaintingStyle.fill;

    // Top-right swell.
    paint.color = const Color(0xFFF7F8FA);
    final topPath = Path()
      ..moveTo(w * shape.topStart, -2)
      ..cubicTo(w * shape.topC1, h * 0.20, w * shape.topC2, h * 0.34, w + 2, h * shape.topEnd)
      ..lineTo(w + 2, -2)
      ..close();
    canvas.drawPath(topPath, paint);

    // Bottom-right swell.
    paint.color = const Color(0xFFF1F3F6);
    final bottomPath = Path()
      ..moveTo(w + 2, h * shape.bottomStart)
      ..cubicTo(w * shape.bottomC1, h * (shape.bottomStart + 0.08), w * shape.bottomC2, h * 0.74, w * shape.bottomEnd, h + 2)
      ..lineTo(w + 2, h + 2)
      ..close();
    canvas.drawPath(bottomPath, paint);
  }

  @override
  bool shouldRepaint(covariant _PaperPainter oldDelegate) =>
      oldDelegate.variant != variant || oldDelegate.intensity != intensity;
}
