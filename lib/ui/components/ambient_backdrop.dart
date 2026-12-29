import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';

/// The app sits on a pure white page decorated with three quiet, layered
/// wave bands. The painter is static and isolated in its own layer so it is
/// rasterised once and never repaints while scrolling.
class AmbientBackdrop extends StatelessWidget {
  const AmbientBackdrop({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: AppColors.white,
      child: Stack(
        fit: StackFit.expand,
        children: [
          RepaintBoundary(
            child: CustomPaint(
              painter: const _WaveBackdropPainter(),
              child: const SizedBox.expand(),
            ),
          ),
          child,
        ],
      ),
    );
  }
}

class _WaveBackdropPainter extends CustomPainter {
  const _WaveBackdropPainter();

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final w = size.width;
    final h = size.height;

    final paint = Paint()..style = PaintingStyle.fill;

    // Top band: a soft horizontal swell peeking in from the top edge.
    paint.color = const Color(0xFFF7F8FA);
    final top = Path()
      ..moveTo(0, h * 0.16)
      ..cubicTo(w * 0.22, h * 0.105, w * 0.38, h * 0.20, w * 0.62, h * 0.17)
      ..cubicTo(w * 0.80, h * 0.145, w * 0.92, h * 0.09, w, h * 0.125)
      ..lineTo(w, 0)
      ..lineTo(0, 0)
      ..close();
    canvas.drawPath(top, paint);

    // Bottom bands: two overlapping swells anchored to the bottom edge.
    paint.color = const Color(0xFFF3F5F8);
    final bottomBack = Path()
      ..moveTo(0, h * 0.86)
      ..cubicTo(w * 0.24, h * 0.79, w * 0.44, h * 0.93, w * 0.68, h * 0.875)
      ..cubicTo(w * 0.84, h * 0.84, w * 0.94, h * 0.90, w, h * 0.865)
      ..lineTo(w, h)
      ..lineTo(0, h)
      ..close();
    canvas.drawPath(bottomBack, paint);

    paint.color = const Color(0xFFECF0F5);
    final bottomFront = Path()
      ..moveTo(0, h * 0.945)
      ..cubicTo(w * 0.20, h * 0.90, w * 0.42, h * 1.005, w * 0.66, h * 0.95)
      ..cubicTo(w * 0.82, h * 0.915, w * 0.94, h * 0.965, w, h * 0.94)
      ..lineTo(w, h)
      ..lineTo(0, h)
      ..close();
    canvas.drawPath(bottomFront, paint);

    // A hairline contour above the top swell keeps the edge crisp on white.
    paint
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..color = const Color(0xFFE8ECF2);
    canvas.drawPath(top, paint);
  }

  @override
  bool shouldRepaint(covariant _WaveBackdropPainter oldDelegate) => false;
}
