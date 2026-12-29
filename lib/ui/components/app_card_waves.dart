import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// Quiet paper surface for a discovery card.
///
/// Every card shares the same warm neutral wash so the app icon and title stay
/// the focus; only a faint, barely-there wave varies with [seed] to keep the
/// grid from feeling mechanical. The painter stays cheap: a few bezier paths
/// and linear/radial gradients clipped by the card's rounded surface.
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

/// A discovery card surface with a warm paper background, a subtle hairline
/// border and a soft shadow. The artwork always sits behind [child].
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
    final surface = Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        borderRadius: borderRadius,
        boxShadow: const [
          BoxShadow(color: AppColors.shadowSoft, blurRadius: 4, offset: Offset(0, 1)),
          BoxShadow(color: AppColors.shadow, blurRadius: 16, offset: Offset(0, 6), spreadRadius: -6),
        ],
      ),
      foregroundDecoration: BoxDecoration(
        borderRadius: borderRadius,
        border: Border.all(color: AppColors.border, width: 1),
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
    );
    return surface;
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

const _paperBase = Color(0xFFFDFCFA);
const _paperWarm = Color(0xFFF3EEE5);
const _paperWave = Color(0xFFEDE6DA);

class _PaperPainter extends CustomPainter {
  const _PaperPainter({required this.variant, required this.intensity});

  final int variant;
  final double intensity;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty || intensity <= 0) return;
    final rect = Offset.zero & size;
    final shape = _variants[variant % _variants.length];
    final w = size.width;
    final h = size.height;

    // 1. Warm paper base, slightly lighter toward the centre so text stays crisp.
    final basePaint = Paint()
      ..shader = ui.Gradient.linear(
        Offset.zero,
        Offset(w, h),
        const [Color(0xFFFEFDFC), _paperBase, Color(0xFFFAF8F4)],
        const [0, 0.55, 1],
      );
    canvas.drawRect(rect, basePaint);

    // 2. Oversized curved region in the top-right, barely tinted warm.
    final topPath = Path()
      ..moveTo(w * shape.topStart, -2)
      ..cubicTo(w * shape.topC1, h * 0.20, w * shape.topC2, h * 0.34, w + 2, h * shape.topEnd)
      ..lineTo(w + 2, -2)
      ..close();
    final topPaint = Paint()
      ..shader = ui.Gradient.linear(
        Offset(w, 0),
        Offset(w * 0.30, h * 0.72),
        [
          _paperWarm.withValues(alpha: (0.55 * intensity).clamp(0.0, 1.0)),
          _paperWarm.withValues(alpha: (0.22 * intensity).clamp(0.0, 1.0)),
          _paperWarm.withValues(alpha: 0),
        ],
        const [0, 0.62, 1],
      );
    canvas.drawPath(topPath, topPaint);

    // 3. Main bottom-right wave.
    final bottomPath = Path()
      ..moveTo(w + 2, h * shape.bottomStart)
      ..cubicTo(w * shape.bottomC1, h * (shape.bottomStart + 0.08), w * shape.bottomC2, h * 0.74, w * shape.bottomEnd, h + 2)
      ..lineTo(w + 2, h + 2)
      ..close();
    final bottomPaint = Paint()
      ..shader = ui.Gradient.linear(
        Offset(w, h * shape.bottomStart),
        Offset(w * shape.bottomEnd, h + 2),
        [
          _paperWave.withValues(alpha: (0.42 * intensity).clamp(0.0, 1.0)),
          _paperWave.withValues(alpha: (0.16 * intensity).clamp(0.0, 1.0)),
          _paperWave.withValues(alpha: 0),
        ],
        const [0, 0.60, 1],
      );
    canvas.drawPath(bottomPath, bottomPaint);
  }

  @override
  bool shouldRepaint(covariant _PaperPainter oldDelegate) =>
      oldDelegate.variant != variant || oldDelegate.intensity != intensity;
}
