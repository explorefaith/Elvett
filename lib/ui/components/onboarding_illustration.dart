import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// The three first-run scenes, one per onboarding slide.
enum OnboardingScene { picks, verified, keep }

/// A line-art scene drawn in the mascot's palette (ink outlines, sky and pink
/// fills) so the onboarding slides can sit straight on the page without a
/// card behind them.
///
/// Every scene is authored in a 240x200 design space and scaled uniformly to
/// the box it is given.
class OnboardingIllustration extends StatelessWidget {
  const OnboardingIllustration({
    super.key,
    required this.scene,
    required this.height,
    this.maxWidth = double.infinity,
  });

  final OnboardingScene scene;

  /// Requested height; narrowed to [maxWidth] while keeping the aspect ratio.
  final double height;
  final double maxWidth;

  /// Design-space aspect ratio (width / height).
  static const double aspect = _w / _h;

  /// The height range that keeps the scenes legible on the smallest phones
  /// without crowding the text on the largest.
  static const double minHeight = 96;
  static const double maxHeight = 280;

  @override
  Widget build(BuildContext context) {
    final width = math.min(maxWidth, height * aspect);
    return ExcludeSemantics(
      child: SizedBox(
        width: width,
        height: width / aspect,
        child: CustomPaint(painter: _painterFor(scene)),
      ),
    );
  }

  static CustomPainter _painterFor(OnboardingScene scene) => switch (scene) {
    OnboardingScene.picks => const _PicksPainter(),
    OnboardingScene.verified => const _VerifiedPainter(),
    OnboardingScene.keep => const _KeepPainter(),
  };
}

const double _w = 240;
const double _h = 200;

const double _line = 2.4;

Paint _stroke([double width = _line]) => Paint()
  ..style = PaintingStyle.stroke
  ..strokeWidth = width
  ..strokeCap = StrokeCap.round
  ..strokeJoin = StrokeJoin.round
  ..color = AppColors.ink;

Paint _fill(Color color) => Paint()..color = color;

RRect _rrect(double left, double top, double width, double height, double radius) =>
    RRect.fromRectAndRadius(Rect.fromLTWH(left, top, width, height), Radius.circular(radius));

/// A four-point sparkle with concave sides.
Path _sparkle(Offset center, double radius) {
  final r = radius * 0.3;
  return Path()
    ..moveTo(center.dx, center.dy - radius)
    ..cubicTo(center.dx, center.dy - r, center.dx + r, center.dy, center.dx + radius, center.dy)
    ..cubicTo(center.dx + r, center.dy, center.dx, center.dy + r, center.dx, center.dy + radius)
    ..cubicTo(center.dx, center.dy + r, center.dx - r, center.dy, center.dx - radius, center.dy)
    ..cubicTo(center.dx - r, center.dy, center.dx, center.dy - r, center.dx, center.dy - radius)
    ..close();
}

Path _heart(Offset c, double size) {
  final s = size / 2;
  return Path()
    ..moveTo(c.dx, c.dy + s * 0.85)
    ..cubicTo(c.dx - s * 1.3, c.dy - s * 0.1, c.dx - s * 0.6, c.dy - s * 0.95, c.dx, c.dy - s * 0.35)
    ..cubicTo(c.dx + s * 0.6, c.dy - s * 0.95, c.dx + s * 1.3, c.dy - s * 0.1, c.dx, c.dy + s * 0.85)
    ..close();
}

void _rotated(Canvas canvas, Offset center, double angle, void Function() draw) {
  canvas.save();
  canvas.translate(center.dx, center.dy);
  canvas.rotate(angle);
  canvas.translate(-center.dx, -center.dy);
  draw();
  canvas.restore();
}

/// Scales the canvas from the design space to the painted box.
void _scale(Canvas canvas, Size size) {
  final scale = size.width / _w;
  canvas.scale(scale, scale);
}

/// Draws a card-like app tile centred at [center].
void _drawCard(Canvas canvas, Offset center, {required Color fill}) {
  const w = 92.0;
  const h = 124.0;
  final rect = Rect.fromCenter(center: center, width: w, height: h);
  final rrect = RRect.fromRectAndRadius(rect, const Radius.circular(18));
  canvas.drawRRect(rrect, _fill(fill));
  canvas.drawRRect(rrect, _stroke());
}

/// A fanned hand of app cards: the thoughtful picks.
class _PicksPainter extends CustomPainter {
  const _PicksPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    _scale(canvas, size);

    canvas.drawPath(_sparkle(const Offset(44, 46), 12), _fill(AppColors.ink));
    canvas.drawCircle(const Offset(38, 148), 4.5, _fill(AppColors.pink));

    _rotated(canvas, const Offset(88, 100), -16 * math.pi / 180, () => _drawCard(canvas, const Offset(88, 100), fill: AppColors.pink));
    _rotated(canvas, const Offset(152, 100), 16 * math.pi / 180, () => _drawCard(canvas, const Offset(152, 100), fill: AppColors.sky));
    _drawCard(canvas, const Offset(120, 106), fill: AppColors.white);

    // The front card carries a tiny listing: icon tile, two text lines and a
    // favourite.
    canvas.drawRRect(_rrect(86, 58, 30, 30, 9), _fill(AppColors.sky));
    canvas.drawRRect(_rrect(86, 100, 52, 7, 3.5), _fill(AppColors.skeletonBase));
    canvas.drawRRect(_rrect(86, 113, 38, 7, 3.5), _fill(AppColors.skeletonBase));
    canvas.drawPath(_heart(const Offset(144, 140), 20), _fill(AppColors.pink));
    canvas.drawPath(_heart(const Offset(144, 140), 20), _stroke(2));

    canvas.drawCircle(const Offset(214, 122), 3.5, _fill(AppColors.sky));
    final small = _sparkle(const Offset(206, 36), 9);
    canvas.drawPath(small, _fill(AppColors.sky));
    canvas.drawPath(small, _stroke(2));

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _PicksPainter oldDelegate) => false;
}

/// A shield with a check and a download badge: verified releases.
class _VerifiedPainter extends CustomPainter {
  const _VerifiedPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    _scale(canvas, size);

    final sparkle = _sparkle(const Offset(42, 64), 12);
    canvas.drawPath(sparkle, _fill(AppColors.pink));
    canvas.drawPath(sparkle, _stroke(2));
    canvas.drawCircle(const Offset(44, 150), 4, _fill(AppColors.ink));
    canvas.drawCircle(const Offset(208, 112), 3.5, _fill(AppColors.pink));
    final small = _sparkle(const Offset(206, 150), 9);
    canvas.drawPath(small, _fill(AppColors.sky));
    canvas.drawPath(small, _stroke(2));

    final shield = Path()
      ..moveTo(118, 34)
      ..cubicTo(140, 46, 162, 50, 180, 50)
      ..lineTo(180, 108)
      ..cubicTo(180, 146, 152, 168, 118, 178)
      ..cubicTo(84, 168, 56, 146, 56, 108)
      ..lineTo(56, 50)
      ..cubicTo(74, 50, 96, 46, 118, 34)
      ..close();
    canvas.drawPath(shield, _fill(AppColors.sky));
    canvas.drawPath(shield, _stroke());

    canvas.drawPath(
      Path()
        ..moveTo(92, 108)
        ..lineTo(112, 128)
        ..lineTo(150, 86),
      _stroke(10),
    );

    // Download badge over the shield's shoulder.
    canvas.drawCircle(const Offset(186, 50), 25, _fill(AppColors.white));
    canvas.drawCircle(const Offset(186, 50), 25, _stroke());
    canvas.drawPath(
      Path()
        ..moveTo(186, 40)
        ..lineTo(186, 59)
        ..moveTo(178, 52)
        ..lineTo(186, 60)
        ..lineTo(194, 52)
        ..moveTo(176, 67)
        ..lineTo(196, 67),
      _stroke(2.6),
    );

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _VerifiedPainter oldDelegate) => false;
}

/// A phone running a download queue, with a bookmark tucked on its corner:
/// yours to keep.
class _KeepPainter extends CustomPainter {
  const _KeepPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    _scale(canvas, size);

    final sparkle = _sparkle(const Offset(40, 50), 12);
    canvas.drawPath(sparkle, _fill(AppColors.sky));
    canvas.drawPath(sparkle, _stroke(2));
    canvas.drawCircle(const Offset(42, 150), 4.5, _fill(AppColors.pink));
    canvas.drawCircle(const Offset(210, 84), 3.5, _fill(AppColors.sky));
    canvas.drawPath(_sparkle(const Offset(206, 120), 9), _fill(AppColors.ink));

    final phone = _rrect(56, 16, 112, 172, 24);
    canvas.drawRRect(phone, _fill(AppColors.white));
    canvas.drawRRect(phone, _stroke());
    canvas.drawLine(const Offset(102, 29), const Offset(122, 29), _stroke(3));

    // Download in progress.
    final ring = Rect.fromCircle(center: const Offset(112, 86), radius: 26);
    canvas.drawArc(ring, 0, 2 * math.pi, false, Paint()..style = PaintingStyle.stroke..strokeWidth = 6..color = AppColors.skeletonBase);
    canvas.drawArc(
      ring,
      -math.pi / 2,
      2 * math.pi * 0.72,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 6
        ..strokeCap = StrokeCap.round
        ..color = AppColors.ink,
    );
    canvas.drawPath(
      Path()
        ..moveTo(112, 76)
        ..lineTo(112, 96)
        ..moveTo(104, 89)
        ..lineTo(112, 97)
        ..lineTo(120, 89),
      _stroke(3),
    );

    // The queue below it.
    canvas.drawRRect(_rrect(82, 130, 60, 8, 4), _fill(AppColors.skeletonBase));
    canvas.drawRRect(_rrect(82, 146, 44, 8, 4), _fill(AppColors.skeletonBase));
    canvas.drawRRect(_rrect(82, 162, 52, 8, 4), _fill(AppColors.skeletonBase));

    final bookmark = Path()
      ..moveTo(152, 22)
      ..quadraticBezierTo(152, 14, 160, 14)
      ..lineTo(178, 14)
      ..quadraticBezierTo(186, 14, 186, 22)
      ..lineTo(186, 62)
      ..lineTo(169, 47)
      ..lineTo(152, 62)
      ..close();
    canvas.drawPath(bookmark, _fill(AppColors.pink));
    canvas.drawPath(bookmark, _stroke());

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _KeepPainter oldDelegate) => false;
}
