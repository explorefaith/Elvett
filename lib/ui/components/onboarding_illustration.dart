import 'dart:math' as math;

import 'package:flutter/material.dart';

/// The three first-run scenes, one per onboarding slide.
enum OnboardingScene { picks, verified, keep }

/// Hand-drawn marker-style scenes, drawn entirely in code (no icon fonts or
/// bitmaps). Thick ink strokes with white paper fills and one accent colour
/// per scene, sitting inside the pastel onboarding cards.
class OnboardingIllustration extends StatelessWidget {
  const OnboardingIllustration({
    super.key,
    required this.scene,
  });

  final OnboardingScene scene;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: CustomPaint(
        painter: _painterFor(scene),
        size: Size.infinite,
      ),
    );
  }

  static CustomPainter _painterFor(OnboardingScene scene) => switch (scene) {
        OnboardingScene.picks => const _PicksPainter(),
        OnboardingScene.verified => const _VerifiedPainter(),
        OnboardingScene.keep => const _KeepPainter(),
      };
}

// Design space is 300 x 250; painters scale uniformly and centre inside the
// box they are given, so the artwork keeps its proportions everywhere.
const double _w = 300;
const double _h = 250;

const Color _ink = Color(0xFF141414);
const Color _paper = Color(0xFFFFFCF7);
const Color _pinkAccent = Color(0xFFEBA7AE);
const Color _limeAccent = Color(0xFFC9DD8B);
const Color _peachAccent = Color(0xFFF1B58B);

Paint _stroke([double width = 7, Color color = _ink]) => Paint()
  ..style = PaintingStyle.stroke
  ..strokeWidth = width
  ..strokeCap = StrokeCap.round
  ..strokeJoin = StrokeJoin.round
  ..color = color;

Paint _fill([Color color = _ink]) => Paint()..color = color;

void _fit(Canvas canvas, Size size) {
  final scale = math.min(size.width / _w, size.height / _h);
  final dx = (size.width - _w * scale) / 2;
  final dy = (size.height - _h * scale) / 2;
  canvas.translate(dx, dy);
  canvas.scale(scale);
}

void _rotated(Canvas canvas, Offset center, double angle, void Function() draw) {
  canvas.save();
  canvas.translate(center.dx, center.dy);
  canvas.rotate(angle);
  canvas.translate(-center.dx, -center.dy);
  draw();
  canvas.restore();
}

void _ticks(Canvas canvas, Offset origin, double startAngle, double endAngle, int count, double inner, double outer, [double width = 5]) {
  for (var i = 0; i < count; i++) {
    final t = count == 1 ? 0.5 : i / (count - 1);
    final angle = startAngle + (endAngle - startAngle) * t;
    final dir = Offset(math.cos(angle), math.sin(angle));
    canvas.drawLine(origin + dir * inner, origin + dir * outer, _stroke(width));
  }
}

Path _star(Offset center, double outer, double inner, {int points = 4}) {
  final path = Path();
  final step = math.pi / points;
  final r = outer * inner;
  path.moveTo(center.dx + outer, center.dy);
  for (var i = 1; i <= points * 2; i++) {
    final angle = step * i;
    final radius = i.isEven ? outer : r;
    path.lineTo(center.dx + math.cos(angle) * radius, center.dy + math.sin(angle) * radius);
  }
  path.close();
  return path;
}

void _dot(Canvas canvas, Offset center, double radius, {Color color = _ink}) {
  canvas.drawCircle(center, radius, _fill(color));
}

void _squiggle(Canvas canvas, List<Offset> points, [double width = 5]) {
  if (points.length < 2) return;
  final path = Path()..moveTo(points.first.dx, points.first.dy);
  for (var i = 0; i < points.length - 1; i++) {
    final a = points[i];
    final b = points[i + 1];
    final mid = Offset((a.dx + b.dx) / 2, (a.dy + b.dy) / 2);
    path.quadraticBezierTo(a.dx, a.dy, mid.dx, mid.dy);
  }
  final last = points.last;
  path.lineTo(last.dx, last.dy);
  canvas.drawPath(path, _stroke(width));
}

/// Slide one — two fanned app cards, a sweeping pick arrow and a striped
/// marker capsule. "Pick Brave".
class _PicksPainter extends CustomPainter {
  const _PicksPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    _fit(canvas, size);

    // Burst ticks above the cards.
    _ticks(canvas, const Offset(146, 44), -2.55, -0.6, 5, 14, 27, 5.5);
    _dot(canvas, const Offset(62, 78), 4.5);
    _dot(canvas, const Offset(258, 58), 3.5);

    // Back card, tilted the other way, in the card's accent colour.
    _rotated(canvas, const Offset(168, 122), 0.20, () {
      final rect = RRect.fromRectAndRadius(
        Rect.fromCenter(center: const Offset(168, 126), width: 150, height: 108),
        const Radius.circular(24),
      );
      canvas.drawRRect(rect.shift(const Offset(6, 7)), _fill(_ink));
      canvas.drawRRect(rect, _fill(_pinkAccent));
      canvas.drawRRect(rect, _stroke(7));
    });

    // Front card with a round app-icon cut-out.
    _rotated(canvas, const Offset(138, 128), -0.22, () {
      final card = RRect.fromRectAndRadius(
        Rect.fromCenter(center: const Offset(138, 128), width: 162, height: 112),
        const Radius.circular(26),
      );
      canvas.drawRRect(card, _fill(_paper));
      canvas.drawRRect(card, _stroke(7.5));

      final hole = Rect.fromCircle(center: const Offset(112, 112), radius: 23);
      canvas.drawOval(hole, _fill(_pinkAccent));
      canvas.drawOval(hole, _stroke(6.5));

      // Small label marks.
      canvas.drawLine(const Offset(148, 132), const Offset(192, 132), _stroke(6.5));
      canvas.drawLine(const Offset(148, 148), const Offset(176, 148), _stroke(6.5));
      _dot(canvas, const Offset(190, 160), 4.5);
    });

    // Sweeping pick arrow out of the lower-left corner.
    final arrow = Path()
      ..moveTo(44, 202)
      ..cubicTo(82, 212, 118, 182, 132, 138)
      ..cubicTo(140, 112, 160, 92, 188, 78);
    canvas.drawPath(arrow, _stroke(8));
    canvas.drawLine(const Offset(188, 78), const Offset(164, 76), _stroke(8));
    canvas.drawLine(const Offset(188, 78), const Offset(180, 101), _stroke(8));
    _dot(canvas, const Offset(44, 202), 6.5);

    // Striped ink capsule bottom-right.
    _rotated(canvas, const Offset(222, 176), -0.38, () {
      final capsule = Path()
        ..addRRect(
          RRect.fromRectAndRadius(
            Rect.fromCenter(center: const Offset(222, 176), width: 86, height: 40),
            const Radius.circular(20),
          ),
        );
      canvas.drawPath(capsule, _fill(_ink));
      canvas.save();
      canvas.clipPath(capsule);
      for (var i = 0; i < 4; i++) {
        final x = 190.0 + i * 23;
        canvas.drawLine(Offset(x, 150), Offset(x + 22, 204), _stroke(6, _paper));
      }
      canvas.restore();
      canvas.drawPath(capsule, _stroke(6.5));
    });

    // Loose orbit squiggles around the composition.
    _squiggle(canvas, const [
      Offset(34, 152),
      Offset(24, 166),
      Offset(38, 178),
      Offset(26, 190),
    ], 5);
    _squiggle(canvas, const [
      Offset(58, 58),
      Offset(76, 46),
      Offset(96, 52),
    ], 5);

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _PicksPainter oldDelegate) => false;
}

/// Slide two — an isometric box with a bold gear cut-out and burst ticks.
/// "Wise Steps".
class _VerifiedPainter extends CustomPainter {
  const _VerifiedPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    _fit(canvas, size);

    // Burst ticks over the top face.
    _ticks(canvas, const Offset(162, 44), -2.4, -0.75, 5, 12, 25, 5.5);
    _dot(canvas, const Offset(74, 62), 4.5);
    _dot(canvas, const Offset(258, 92), 4);

    const left = 84.0;
    const right = 204.0;
    const topFront = 98.0;
    const bottom = 200.0;
    const depthX = 34.0;
    const depthY = 36.0;

    // Top face.
    final top = Path()
      ..moveTo(left, topFront)
      ..lineTo(left + depthX, topFront - depthY)
      ..lineTo(right + depthX, topFront - depthY)
      ..lineTo(right, topFront)
      ..close();
    canvas.drawPath(top, _fill(_paper));
    canvas.drawPath(top, _stroke(7.5));

    // Right face in solid ink.
    final side = Path()
      ..moveTo(right, topFront)
      ..lineTo(right + depthX, topFront - depthY)
      ..lineTo(right + depthX, bottom - depthY)
      ..lineTo(right, bottom)
      ..close();
    canvas.drawPath(side, _fill(_ink));
    canvas.drawPath(side, _stroke(7.5));
    _dot(canvas, const Offset(right + 17, topFront + 12), 3.2, color: _paper);
    _dot(canvas, const Offset(right + 17, topFront + 32), 3.2, color: _paper);
    _dot(canvas, const Offset(right + 17, topFront + 52), 3.2, color: _paper);

    // Front face.
    final front = RRect.fromRectAndRadius(
      Rect.fromLTRB(left, topFront, right, bottom),
      const Radius.circular(4),
    );
    canvas.drawRRect(front, _fill(_paper));
    canvas.drawRRect(front, _stroke(7.5));

    // Sketch marks on the top face.
    canvas.drawLine(const Offset(left + 28, topFront - 15), const Offset(right - 12, topFront - 15), _stroke(4.5));
    canvas.drawLine(const Offset(left + 19, topFront - 25), const Offset(right - 36, topFront - 25), _stroke(4.5));

    // Big ink gear on the front face.
    const gearCenter = Offset(144, 150);
    for (var i = 0; i < 8; i++) {
      final angle = i * math.pi / 4;
      _rotated(canvas, gearCenter, angle, () {
        final tooth = RRect.fromRectAndRadius(
          Rect.fromCenter(center: const Offset(144, 108), width: 17, height: 26),
          const Radius.circular(5),
        );
        canvas.drawRRect(tooth, _fill(_ink));
      });
    }
    canvas.drawCircle(gearCenter, 34, _fill(_ink));
    canvas.drawCircle(gearCenter, 34, _stroke(6));
    canvas.drawCircle(gearCenter, 15, _fill(_paper));
    canvas.drawCircle(gearCenter, 15, _stroke(6));
    canvas.drawCircle(gearCenter, 5, _fill(_ink));

    // Small bolts in the corners of the front face.
    _dot(canvas, const Offset(left + 15, topFront + 16), 3.5);
    _dot(canvas, const Offset(right - 15, bottom - 15), 3.5);

    // Wavy bracket on the right and a little swirl on the left.
    _squiggle(canvas, const [
      Offset(260, 78),
      Offset(268, 98),
      Offset(258, 118),
      Offset(268, 138),
      Offset(258, 158),
    ], 5);
    _squiggle(canvas, const [
      Offset(52, 118),
      Offset(38, 130),
      Offset(50, 144),
      Offset(36, 158),
    ], 5);
    _dot(canvas, const Offset(48, 210), 5);
    _dot(canvas, const Offset(254, 210), 4);

    // A tiny accent spark on the paper front.
    final spark = _star(const Offset(96, 132), 12, 0.36);
    canvas.drawPath(spark, _fill(_limeAccent));
    canvas.drawPath(spark, _stroke(4.5));

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _VerifiedPainter oldDelegate) => false;
}

/// Slide three — a tilted safe card with a keyhole, a star and a pull tab.
/// "Stay Safe".
class _KeepPainter extends CustomPainter {
  const _KeepPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    _fit(canvas, size);

    _ticks(canvas, const Offset(84, 42), -2.8, -0.9, 4, 12, 24, 5.5);
    _dot(canvas, const Offset(236, 48), 4);
    _dot(canvas, const Offset(56, 196), 5);

    _rotated(canvas, const Offset(152, 138), -0.20, () {
      final card = RRect.fromRectAndRadius(
        Rect.fromCenter(center: const Offset(152, 138), width: 180, height: 114),
        const Radius.circular(24),
      );

      // Marker drop shadow.
      canvas.drawRRect(card.shift(const Offset(8, 9)), _fill(_ink));
      canvas.drawRRect(card, _fill(_paper));

      // Keep everything inside the card silhouette.
      canvas.save();
      canvas.clipRRect(card);

      // Dark lower band with a diagonal cut.
      final band = Path()
        ..moveTo(56, 152)
        ..lineTo(260, 122)
        ..lineTo(260, 230)
        ..lineTo(56, 230)
        ..close();
      canvas.drawPath(band, _fill(_ink));
      canvas.drawLine(const Offset(56, 152), const Offset(260, 122), _stroke(7));

      // White keyhole in the dark band.
      const key = Offset(128, 176);
      canvas.drawCircle(key, 13, _fill(_paper));
      final stem = Path()
        ..moveTo(122, 183)
        ..lineTo(118, 202)
        ..lineTo(138, 202)
        ..lineTo(134, 183)
        ..close();
      canvas.drawPath(stem, _fill(_paper));

      // White four-point star on the dark band.
      final star = _star(const Offset(196, 170), 19, 0.34);
      canvas.drawPath(star, _fill(_paper));

      // Top half details: chip, tape lines and a spark.
      final chip = RRect.fromRectAndRadius(
        const Rect.fromLTWH(186, 96, 30, 22),
        const Radius.circular(5),
      );
      canvas.drawRRect(chip, _stroke(5.5));
      canvas.drawLine(const Offset(88, 106), const Offset(140, 106), _stroke(5.5));
      canvas.drawLine(const Offset(88, 120), const Offset(122, 120), _stroke(5.5));
      canvas.drawPath(_star(const Offset(160, 112), 13, 0.36), _stroke(5));
      _dot(canvas, const Offset(234, 128), 3.5);
      _dot(canvas, const Offset(246, 114), 3.5);

      canvas.restore();
      canvas.drawRRect(card, _stroke(7.5));

      // Pull tab sticking out of the card edge.
      final tab = Path()
        ..moveTo(242, 116)
        ..lineTo(262, 112)
        ..lineTo(262, 148)
        ..lineTo(242, 150)
        ..close();
      canvas.drawPath(tab, _fill(_peachAccent));
      canvas.drawPath(tab, _stroke(6.5));
    });

    // Motion arcs beside the card.
    _squiggle(canvas, const [
      Offset(34, 96),
      Offset(22, 118),
      Offset(34, 142),
      Offset(22, 166),
    ], 5);
    _squiggle(canvas, const [
      Offset(232, 210),
      Offset(248, 204),
      Offset(264, 210),
    ], 5);

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _KeepPainter oldDelegate) => false;
}
