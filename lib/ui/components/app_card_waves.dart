import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// Soft, app-tinted ambient artwork for a discovery card.
///
/// The palette is chosen deterministically from [seed] (the application id)
/// and an optional [hint] (name, category, type), so every app keeps the same
/// subtle color identity everywhere it appears while different cards still
/// receive different pastel palettes. The painter stays cheap: a handful of
/// bezier paths and linear/radial gradients, clipped by the card's rounded
/// surface.
class AppCardWaves extends StatelessWidget {
  const AppCardWaves({super.key, required this.seed, this.hint = '', this.intensity = 1});

  final String seed;
  final String hint;
  final double intensity;

  @override
  Widget build(BuildContext context) {
    final hash = _stableHash(seed);
    final paletteIndex = _paletteFor(hint, hash);
    final palette = _palettes[paletteIndex];
    final variant = (hash ~/ _palettes.length) % _variants.length;
    return ExcludeSemantics(
      child: CustomPaint(
        painter: _AmbientPainter(palette: palette, variant: variant, intensity: intensity),
        child: const SizedBox.expand(),
      ),
    );
  }
}

/// A discovery card surface with the ambient background, a soft natural
/// shadow and a subtle specular rim. The artwork always sits behind [child].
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
    Widget surface = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: borderRadius,
        boxShadow: const [
          BoxShadow(color: AppColors.shadow, blurRadius: 24, offset: Offset(0, 10), spreadRadius: -6),
          BoxShadow(color: AppColors.shadowSoft, blurRadius: 5, offset: Offset(0, 2)),
        ],
      ),
      child: ClipRRect(
        borderRadius: borderRadius,
        child: CustomPaint(
          foregroundPainter: _CardRimPainter(radius: radius),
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
    if (width != null || height != null) {
      surface = SizedBox(width: width, height: height, child: surface);
    }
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

class _AmbientPalette {
  const _AmbientPalette({
    required this.base,
    required this.blob,
    required this.wave,
    required this.accent,
  });

  final Color base;
  final Color blob;
  final Color wave;
  final Color accent;
}

const _palettes = [
  // Ice blue
  _AmbientPalette(base: Color(0xFFF3F9FF), blob: Color(0xFFD6EBFF), wave: Color(0xFFB9DCFF), accent: Color(0xFFE7F3FF)),
  // Lavender
  _AmbientPalette(base: Color(0xFFF8F6FF), blob: Color(0xFFE2D8FF), wave: Color(0xFFCCBAFF), accent: Color(0xFFEEE8FF)),
  // Butter / ivory
  _AmbientPalette(base: Color(0xFFFFFDF4), blob: Color(0xFFFFEFC0), wave: Color(0xFFFFE095), accent: Color(0xFFFFF7DC)),
  // Mint
  _AmbientPalette(base: Color(0xFFF5FBF8), blob: Color(0xFFD1F1E0), wave: Color(0xFFB1E7CB), accent: Color(0xFFE6F8EE)),
  // Peach
  _AmbientPalette(base: Color(0xFFFFF9F4), blob: Color(0xFFFFE0C7), wave: Color(0xFFFFC9A3), accent: Color(0xFFFFEFE3)),
  // Rose
  _AmbientPalette(base: Color(0xFFFFF7F9), blob: Color(0xFFFFD7E4), wave: Color(0xFFFFBDD3), accent: Color(0xFFFFEAF0)),
  // Sky
  _AmbientPalette(base: Color(0xFFF3FAFF), blob: Color(0xFFCDEEFF), wave: Color(0xFFAAE2FF), accent: Color(0xFFE2F6FF)),
  // Sand / warm neutral
  _AmbientPalette(base: Color(0xFFFAF8F4), blob: Color(0xFFECE3D5), wave: Color(0xFFDDD0BC), accent: Color(0xFFF4EFE6)),
  // Periwinkle
  _AmbientPalette(base: Color(0xFFF6F7FF), blob: Color(0xFFDADFFF), wave: Color(0xFFC2CAFF), accent: Color(0xFFE9ECFF)),
];

/// Picks a palette that feels related to the app's name/category when there is
/// a clear cue, then falls back to the stable id hash for variety.
int _paletteFor(String hint, int hash) {
  final text = hint.toLowerCase();
  if (text.contains('chess') || text.contains('lichess') || text.contains('game') || text.contains('puzzle')) {
    return 7; // warm sand for games
  }
  if (text.contains('voice') || text.contains('audio') || text.contains('music') || text.contains('podcast') || text.contains('sound')) {
    return 1; // lavender
  }
  if (text.contains('brain') || text.contains('ai') || text.contains('weather') || text.contains('sky') || text.contains('cloud')) {
    return 0; // ice blue
  }
  if (text.contains('read') || text.contains('book') || text.contains('news') || text.contains('note')) {
    return 2; // butter
  }
  if (text.contains('photo') || text.contains('camera') || text.contains('video') || text.contains('art')) {
    return 5; // rose
  }
  if (text.contains('code') || text.contains('git') || text.contains('dev') || text.contains('open source')) {
    return 8; // periwinkle
  }
  if (text.contains('health') || text.contains('fit') || text.contains('green') || text.contains('plant')) {
    return 3; // mint
  }
  return hash % _palettes.length;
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

  /// Top-right curved region: from the top edge at [topStart] of the width,
  /// curving to the right edge at [topEnd] of the height.
  final double topStart;
  final double topC1;
  final double topC2;
  final double topEnd;

  /// Bottom-right wave: from the right edge at [bottomStart] of the height,
  /// curving to the bottom edge at [bottomEnd] of the width.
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

class _AmbientPainter extends CustomPainter {
  const _AmbientPainter({required this.palette, required this.variant, required this.intensity});

  final _AmbientPalette palette;
  final int variant;
  final double intensity;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty || intensity <= 0) return;
    final rect = Offset.zero & size;
    final shape = _variants[variant % _variants.length];
    final w = size.width;
    final h = size.height;

    // 1. Very light base tint, white toward the middle so text stays crisp.
    final basePaint = Paint()
      ..shader = ui.Gradient.linear(
        Offset.zero,
        Offset(w, h),
        [
          Color.lerp(palette.base, AppColors.white, 0.35)!,
          palette.base,
          Color.lerp(palette.base, AppColors.white, 0.20)!,
        ],
        const [0, 0.55, 1],
      );
    canvas.drawRect(rect, basePaint);

    // 2. Oversized curved region in the top-right, tinted from the app color.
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
          palette.blob.withValues(alpha: (0.44 * intensity).clamp(0.0, 1.0)),
          palette.blob.withValues(alpha: (0.18 * intensity).clamp(0.0, 1.0)),
          palette.blob.withValues(alpha: 0),
        ],
        const [0, 0.62, 1],
      );
    canvas.drawPath(topPath, topPaint);

    // 3. A second softer wave behind the bottom-right corner.
    final backWave = Path()
      ..moveTo(w + 2, h * (shape.bottomStart - 0.06))
      ..cubicTo(w * 0.72, h * (shape.bottomC1 - 0.04), w * 0.44, h * 0.76, w * 0.18, h + 2)
      ..lineTo(w + 2, h + 2)
      ..close();
    final backPaint = Paint()
      ..shader = ui.Gradient.linear(
        Offset(w, h * 0.62),
        Offset(w * 0.10, h * 1.04),
        [
          palette.accent.withValues(alpha: (0.30 * intensity).clamp(0.0, 1.0)),
          palette.accent.withValues(alpha: (0.10 * intensity).clamp(0.0, 1.0)),
          palette.accent.withValues(alpha: 0),
        ],
        const [0, 0.58, 1],
      );
    canvas.drawPath(backWave, backPaint);

    // 4. Main bottom-right wave.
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
          palette.wave.withValues(alpha: (0.36 * intensity).clamp(0.0, 1.0)),
          palette.wave.withValues(alpha: (0.14 * intensity).clamp(0.0, 1.0)),
          palette.wave.withValues(alpha: 0),
        ],
        const [0, 0.60, 1],
      );
    canvas.drawPath(bottomPath, bottomPaint);

    // 5. Faint top-left wash for depth.
    final washPaint = Paint()
      ..shader = ui.Gradient.radial(
        Offset(w * 0.08, h * 0.06),
        w * 0.72,
        [
          palette.accent.withValues(alpha: (0.18 * intensity).clamp(0.0, 1.0)),
          palette.accent.withValues(alpha: 0),
        ],
        const [0, 1],
      );
    canvas.drawRect(rect, washPaint);
  }

  @override
  bool shouldRepaint(covariant _AmbientPainter oldDelegate) =>
      oldDelegate.palette != palette || oldDelegate.variant != variant || oldDelegate.intensity != intensity;
}

class _CardRimPainter extends CustomPainter {
  const _CardRimPainter({required this.radius});

  final double radius;

  @override
  void paint(Canvas canvas, Size size) {
    const strokeWidth = 1.1;
    final rect = Offset.zero & size;
    final r = radius.clamp(0.0, size.shortestSide / 2) - strokeWidth / 2;
    final rrect = RRect.fromRectAndRadius(rect.deflate(strokeWidth / 2), Radius.circular(r));
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..shader = LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: const [Color(0xFFFFFFFF), Color(0xB3FFFFFF), Color(0x14141414)],
        stops: const [0, 0.45, 1],
      ).createShader(rect);
    canvas.drawRRect(rrect, paint);
  }

  @override
  bool shouldRepaint(covariant _CardRimPainter oldDelegate) => oldDelegate.radius != radius;
}
